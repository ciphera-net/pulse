import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

/**
 * These tests exist for one reason: the Google fallback this route used to carry
 * was invisible in production for ~3 weeks *because it worked*. Prod never set
 * `FAVICON_UPSTREAM_URL`, so every customer domain was resolved via
 * `google.com/s2/favicons` and nothing failed, nothing alerted, nothing rendered
 * wrong. The only durable guard against that returning is a test that asserts on
 * the URL the route actually dials.
 *
 * `UPSTREAM` is read at module load, so every case re-imports the module under a
 * fresh `process.env`. `vi.resetModules()` between cases is load-bearing — without
 * it the second import returns the first one's cached binding and every test
 * passes against whatever env the first one happened to set.
 */

const REAL_ENV = process.env.FAVICON_UPSTREAM_URL

/** Import the route fresh, with `FAVICON_UPSTREAM_URL` set to `upstream` (or unset). */
async function loadRoute(upstream: string | undefined, fallback?: string) {
  vi.resetModules()
  if (upstream === undefined) delete process.env.FAVICON_UPSTREAM_URL
  else process.env.FAVICON_UPSTREAM_URL = upstream
  if (fallback === undefined) delete process.env.FAVICON_FALLBACK_UPSTREAM_URL
  else process.env.FAVICON_FALLBACK_UPSTREAM_URL = fallback
  const mod = await import('../route')
  return mod.GET
}

const MC = 'https://icons.ciphera.net/icon'
const INCLUSTER = 'http://sigil.apps.svc.cluster.local/icon'

function req(qs: string) {
  const { NextRequest } = require('next/server')
  return new NextRequest(`https://pulse.ciphera.net/api/favicon${qs}`)
}

/** A 1x1 PNG is enough — the route only checks `content-type` and passes bytes through. */
function pngResponse() {
  return new Response(new Uint8Array([137, 80, 78, 71]), {
    status: 200,
    headers: { 'content-type': 'image/png' },
  })
}

describe('GET /api/favicon', () => {
  let fetchSpy: ReturnType<typeof vi.fn>

  beforeEach(() => {
    fetchSpy = vi.fn().mockResolvedValue(pngResponse())
    vi.stubGlobal('fetch', fetchSpy)
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    if (REAL_ENV === undefined) delete process.env.FAVICON_UPSTREAM_URL
    else process.env.FAVICON_UPSTREAM_URL = REAL_ENV
  })

  it('503s with no-store when FAVICON_UPSTREAM_URL is unset, and dials nothing', async () => {
    const GET = await loadRoute(undefined)
    const res = await GET(req('?domain=github.com&sz=32'))

    expect(res.status).toBe(503)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    // The point of the whole change: an unconfigured route must not reach a
    // third party. A 200 here would mean a default had been reintroduced.
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(console.error).toHaveBeenCalled()
  })

  it('config failure outranks a bad request — an unconfigured route never 400s', async () => {
    // 503 must win over the 400 an invalid domain would otherwise get, so a
    // misconfiguration is visible regardless of what the caller sent.
    const GET = await loadRoute(undefined)
    const res = await GET(req('?domain=not a domain&sz=999'))
    expect(res.status).toBe(503)
  })

  it('dials the configured upstream, and never google', async () => {
    const GET = await loadRoute('http://sigil.apps.svc.cluster.local/icon')
    const res = await GET(req('?domain=github.com&sz=32'))

    expect(res.status).toBe(200)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const dialled = String(fetchSpy.mock.calls[0][0])
    expect(dialled).toBe('http://sigil.apps.svc.cluster.local/icon?domain=github.com&sz=32')
    expect(dialled).not.toContain('google')
  })

  it('still rejects malformed input once configured, with a refusal no cache may keep', async () => {
    const GET = await loadRoute('http://sigil.apps.svc.cluster.local/icon')
    for (const qs of ['?domain=github.com&sz=999', '?domain=127.0.0.1&sz=32', '', '?sz=32']) {
      const res = await GET(req(qs))
      expect(res.status, qs).toBe(400)
      expect(res.headers.get('Cache-Control'), qs).toBe('no-store')
    }
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  // ── one reading per address ───────────────────────────────────────────────
  // A cache keys an answer by the address as the cache reads it; the route makes the answer from the address as
  // the route reads it. Every case below is an address the two could read differently (./query.ts). Each has to be
  // refused BEFORE anything is resolved, or the icon of the first domain can be stored under the second one.

  it('refuses an address that could be read two ways, and resolves nothing for it', async () => {
    const GET = await loadRoute('http://sigil.apps.svc.cluster.local/icon')
    for (const qs of [
      '?%64omain=evil.example.org&domain=github.com&sz=32', // a percent-escaped NAME: `domain` to the URL API
      '?domain=evil.example.org&domain=github.com&sz=32', // the same name twice
      '?domain=github.com&sz=32&sz=64',
      '?domain=github.com&sz=32&fallback=email&fallback=email',
      '?Domain=evil.example.org&domain=github.com&sz=32', // a name in another case
      '?domain=github.com&sz=32&x=1', // a name the route does not know
      '?domain=github.com&sz=32&x=.png',
      '?domain=github.com&sz=32&', // an empty pair
      '?domain=github.com&sz=32&fallback', // a name with no value
      '?domain=git%68ub.com&sz=32', // a percent-escaped VALUE
      '?domain=github.com+&sz=32',
      '?domain=%20github.com&sz=32', // was trimmed and accepted before 14-11-2026
      '?domain=github.com&sz=%33%32',
    ]) {
      const res = await GET(req(qs))
      expect(res.status, qs).toBe(400)
      expect(res.headers.get('Cache-Control'), qs).toBe('no-store')
    }
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('answers every address the callers write, in either order, and resolves the lowercased domain', async () => {
    const GET = await loadRoute('http://sigil.apps.svc.cluster.local/icon')
    fetchSpy.mockImplementation(async () => pngResponse())
    const cases: [string, string][] = [
      ['?domain=github.com&sz=32', 'domain=github.com&sz=32'], // the app (lib/utils/favicon.ts, icons.tsx)
      ['?domain=github.com&sz=128', 'domain=github.com&sz=128'],
      ['?sz=64&domain=github.com', 'domain=github.com&sz=64'], // order is free: each name is still read once
      ['?domain=GitHub.com&sz=32', 'domain=github.com&sz=32'],
      ['?domain=github.com', 'domain=github.com&sz=32'], // no size: 32
      ['?domain=github.com&sz=32&fallback=email', 'domain=github.com&sz=32'], // the summary email
    ]
    for (const [qs, dialled] of cases) {
      fetchSpy.mockClear()
      const res = await GET(req(qs))
      expect(res.status, qs).toBe(200)
      expect(String(fetchSpy.mock.calls[0][0]), qs).toBe(`http://sigil.apps.svc.cluster.local/icon?${dialled}`)
    }
  })

  /**
   * 🔴 This case replaces a single `127.0.0.1` probe that passed for an
   * unrelated reason for as long as it existed. Next <= 16.1.6 rewrote that one
   * value to `localhost` inside `nextUrl`, and `localhost` was refused for
   * having no dot — so the assertion never exercised the domain pattern at all,
   * and every other IPv4 literal was accepted. Next 16.4.1 preserves the value,
   * which is what exposed it (measured 02-11-2026).
   *
   * 🔑 Hence the shape of this test. One address cannot stand in for a class:
   * the loopback case is the ONLY one upstream ever normalised, so it is the one
   * address whose rejection proves least. And the positive controls are
   * load-bearing in the other direction — a validator that refuses everything
   * would satisfy a rejection-only test while breaking every customer icon.
   */
  it('refuses an IP literal in place of a hostname, and still accepts real domains', async () => {
    const GET = await loadRoute('http://sigil.apps.svc.cluster.local/icon')

    // 🔴 A FRESH Response per call, not the shared one. `beforeEach` uses
    // `mockResolvedValue(pngResponse())`, which hands back the SAME object every
    // time, and a Response body can only be read once — the route calls
    // `upstream.arrayBuffer()`, so the second success in a loop gets a consumed
    // body, `resolveVia` returns null, and the route answers 404. Every other
    // success case in this file calls GET exactly once, which is why no test had
    // ever exposed it.
    fetchSpy.mockImplementation(async () => pngResponse())

    // Every one of these is a valid set of dotted DNS labels, which is why a
    // dotted-label pattern alone lets them through. Private, loopback,
    // link-local, carrier-grade NAT and unspecified are all represented.
    for (const literal of [
      '127.0.0.1',
      '10.0.0.1',
      '192.168.1.1',
      '172.17.0.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '1.2.3.4',
      '255.255.255.255',
    ]) {
      const res = await GET(req(`?domain=${literal}&sz=32`))
      expect(res.status, `${literal} must be refused`).toBe(400)
    }
    expect(fetchSpy).not.toHaveBeenCalled()

    // Positive controls: a punycode TLD and a digit-leading label must survive.
    // `example.xn--p1ai` is the case a `[a-z]{2,63}` TLD rule would break.
    for (const real of ['github.com', 'sub.example.co.uk', 'example.xn--p1ai', '3m.com']) {
      const res = await GET(req(`?domain=${real}&sz=32`))
      expect(res.status, `${real} must be accepted`).toBe(200)
    }
    expect(fetchSpy).toHaveBeenCalledTimes(4)
  })

  it('404s (not 503) when a configured upstream fails — the two states stay distinguishable', async () => {
    // A 503 means "we are misconfigured"; a 404 means "no icon for that domain".
    // Collapsing them is what let the original gap hide.
    fetchSpy.mockRejectedValueOnce(new Error('connect ECONNREFUSED'))
    const GET = await loadRoute('http://sigil.apps.svc.cluster.local/icon')
    const res = await GET(req('?domain=github.com&sz=32'))
    expect(res.status).toBe(404)
  })

  // ── fallback resolver ─────────────────────────────────────────────────────
  // Production runs primary = Sigil on Magic Containers, fallback = the same
  // binary in-cluster. These lock the property that made the cutover safe.

  it('does NOT touch the fallback when the primary succeeds', async () => {
    const GET = await loadRoute(MC, INCLUSTER)
    const res = await GET(req('?domain=github.com&sz=32'))

    expect(res.status).toBe(200)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(String(fetchSpy.mock.calls[0][0])).toContain('icons.ciphera.net')
  })

  it('falls back to the in-cluster resolver when the primary 404s', async () => {
    // This is the stripe.com case: the primary answers, but with no icon.
    fetchSpy
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(pngResponse())

    const GET = await loadRoute(MC, INCLUSTER)
    const res = await GET(req('?domain=stripe.com&sz=32'))

    expect(res.status).toBe(200)
    expect(fetchSpy).toHaveBeenCalledTimes(2)
    expect(String(fetchSpy.mock.calls[0][0])).toContain('icons.ciphera.net')
    expect(String(fetchSpy.mock.calls[1][0])).toContain('sigil.apps.svc.cluster.local')
  })

  it('falls back when the primary throws — an MC outage is a slower icon, not a missing one', async () => {
    fetchSpy
      .mockRejectedValueOnce(new Error('connect ETIMEDOUT'))
      .mockResolvedValueOnce(pngResponse())

    const GET = await loadRoute(MC, INCLUSTER)
    expect((await GET(req('?domain=github.com&sz=32'))).status).toBe(200)
    expect(fetchSpy).toHaveBeenCalledTimes(2)
  })

  it('404s when BOTH resolvers fail, and does not retry beyond the two', async () => {
    fetchSpy.mockResolvedValue(new Response(null, { status: 404 }))

    const GET = await loadRoute(MC, INCLUSTER)
    const res = await GET(req('?domain=nope.example&sz=32'))

    expect(res.status).toBe(404)
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=300')
    expect(fetchSpy).toHaveBeenCalledTimes(2)
  })

  // ── fallback=email: the weekly summary email's favicons ──────────────────
  // An email cannot fall back to a monogram on error, so a miss asked for with fallback=email redirects to the
  // neutral glyph the email uses. Without the parameter the 404 stays; any other value is refused.

  it('redirects a miss to the fixed email glyph when fallback=email', async () => {
    fetchSpy.mockResolvedValue(new Response(null, { status: 404 }))
    const GET = await loadRoute(MC, INCLUSTER)
    const res = await GET(req('?domain=nope.example&sz=32&fallback=email'))
    expect(res.status).toBe(302)
    expect(res.headers.get('Location')).toBe('https://cdn.ciphera.net/email/summary-source-32x32.png')
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=300')
    expect(fetchSpy).toHaveBeenCalledTimes(2)
  })

  it('keeps the 404 without fallback=email', async () => {
    fetchSpy.mockResolvedValue(new Response(null, { status: 404 }))
    const GET = await loadRoute(MC, INCLUSTER)
    const res = await GET(req('?domain=nope.example&sz=32'))
    expect(res.status).toBe(404)
    expect(res.headers.get('Location')).toBeNull()
  })

  it('refuses any other fallback value: never a redirect, and never a target taken from the request', async () => {
    fetchSpy.mockResolvedValue(new Response(null, { status: 404 }))
    const GET = await loadRoute(MC, INCLUSTER)
    for (const qs of [
      '?domain=nope.example&sz=32&fallback=https://evil.example/x.png',
      '?domain=nope.example&sz=32&fallback=EMAIL',
      '?domain=nope.example&sz=32&fallback=',
      '?domain=nope.example&sz=32&fallback=evil.example',
    ]) {
      const res = await GET(req(qs))
      expect(res.status, qs).toBe(400)
      expect(res.headers.get('Location'), qs).toBeNull()
      expect(res.headers.get('Cache-Control'), qs).toBe('no-store')
    }
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('serves a found icon unchanged with fallback=email, and still 400s bad input', async () => {
    const GET = await loadRoute(MC)
    const found = await GET(req('?domain=github.com&sz=32&fallback=email'))
    expect(found.status).toBe(200)
    expect(found.headers.get('Content-Type')).toBe('image/png')
    const bad = await GET(req('?domain=10.0.0.1&sz=32&fallback=email'))
    expect(bad.status).toBe(400)
  })

  it('works with no fallback configured — the fallback is optional, the primary is not', async () => {
    fetchSpy.mockResolvedValue(new Response(null, { status: 404 }))

    const GET = await loadRoute(MC, undefined)
    expect((await GET(req('?domain=nope.example&sz=32'))).status).toBe(404)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  it('never dials google, on either leg', async () => {
    fetchSpy.mockResolvedValue(new Response(null, { status: 404 }))
    const GET = await loadRoute(MC, INCLUSTER)
    await GET(req('?domain=github.com&sz=32'))
    for (const call of fetchSpy.mock.calls) {
      expect(String(call[0])).not.toContain('google')
    }
  })
})

// * The Community Edition (community/lib/favicon-edition.ts): an icon service is optional there. Without one every
// * site is its monogram (a quiet 404, no error, no request out) and an email gets the glyph from the server's own
// * copies; with one, it is asked as in Cloud.
describe('GET /api/favicon in the Community Edition', () => {
  let fetchSpy: ReturnType<typeof vi.fn>
  let errorSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    fetchSpy = vi.fn().mockResolvedValue(pngResponse())
    vi.stubGlobal('fetch', fetchSpy)
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.doMock('@/lib/favicon-edition', () => import('../../../../community/lib/favicon-edition'))
  })

  afterEach(() => {
    vi.doUnmock('@/lib/favicon-edition')
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    if (REAL_ENV === undefined) delete process.env.FAVICON_UPSTREAM_URL
    else process.env.FAVICON_UPSTREAM_URL = REAL_ENV
  })

  it('without an icon service: a quiet 404 for the dashboard and the glyph for an email, asking no one', async () => {
    const GET = await loadRoute(undefined)
    const dash = await GET(req('?domain=github.com&sz=32'))
    expect(dash.status).toBe(404)
    const mail = await GET(req('?domain=github.com&sz=32&fallback=email'))
    expect(mail.status).toBe(302)
    expect(mail.headers.get('location')).toBe('/assets/email/summary-source-32x32.png')
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(errorSpy).not.toHaveBeenCalled()
    const bad = await GET(req('?domain=not a domain&sz=999'))
    expect(bad.status).toBe(400)
  })

  it("asks an operator's own icon service when one is set", async () => {
    const GET = await loadRoute('http://sigil.local/icon')
    const res = await GET(req('?domain=github.com&sz=32'))
    expect(res.status).toBe(200)
    expect(fetchSpy.mock.calls[0][0]).toBe('http://sigil.local/icon?domain=github.com&sz=32')
  })
})
