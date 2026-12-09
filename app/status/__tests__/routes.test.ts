// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fixture } from '@/components/uptime/status/__tests__/fixture'

const read = vi.fn()
vi.mock('@/lib/env', () => ({ env: { NEXT_PUBLIC_APP_URL: 'https://pulse.ciphera.net/', NEXT_PUBLIC_API_URL: 'https://api.test.invalid' } }))
vi.mock('@/lib/status-page/publicRead', async (orig) => ({ ...(await orig<typeof import('@/lib/status-page/publicRead')>()), readPublicStatusPage: (name: string) => read(name) }))

import { GET as badge } from '../[name]/badge.svg/route'
import { GET as feed } from '../[name]/feed.xml/route'

const ctx = (name: string) => ({ params: Promise.resolve({ name }) })

// The status page's badge and feed routes. MUST FAIL ON: a badge that is not an image with its own script-free policy
// and five minutes of cache; the look asked ignored, or a look outside the three taken; a feed that is not RSS or links
// elsewhere; an unknown page answered with anything but a 404 nobody keeps; a name that cannot be a domain sent to the
// server at all; the page rendered from a kept render (an unpublished page stayed on show).
describe("the status page's routes", () => {
  beforeEach(() => {
    read.mockReset()
    read.mockImplementation(async (name: string) => (name === 'haldencycles.example' ? fixture() : null))
  })

  it('serves the badge in the look asked, else the page own look', async () => {
    const res = await badge(new Request('https://pulse.ciphera.net/status/haldencycles.example/badge.svg?look=days'), ctx('haldencycles.example'))
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/svg+xml; charset=utf-8')
    expect(res.headers.get('cache-control')).toBe('public, max-age=300')
    expect(res.headers.get('content-security-policy')).toBe("default-src 'none'; style-src 'unsafe-inline'")
    const days = await res.text()
    expect(days.match(/height="12"/g)).toHaveLength(30)
    const own = await (await badge(new Request('https://pulse.ciphera.net/status/haldencycles.example/badge.svg?look=big'), ctx('haldencycles.example'))).text()
    expect(own).toContain('>Uptime<')
    expect(own.match(/height="12"/g)).toBeNull()
  })

  it('serves the feed as RSS linking to the page', async () => {
    const res = await feed(new Request('https://pulse.ciphera.net/status/haldencycles.example/feed.xml'), ctx('HaldenCycles.example'))
    expect(read).toHaveBeenCalledWith('haldencycles.example')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('application/rss+xml; charset=utf-8')
    const xml = await res.text()
    expect(xml).toContain('<link>https://pulse.ciphera.net/status/haldencycles.example</link>')
    expect(xml).toContain('<title>Checkout is down</title>')
  })

  it('renders the page on every request, never from a kept render', async () => {
    const page = await import('../[name]/page')
    expect(page.dynamic).toBe('force-dynamic')
    expect('revalidate' in page).toBe(false)
  })

  it('answers 404, kept by nobody, for no page and for a name that cannot be a domain', async () => {
    for (const route of [badge, feed]) {
      const none = await route(new Request('https://pulse.ciphera.net/status/unknown.example/x'), ctx('unknown.example'))
      expect(none.status).toBe(404)
      expect(none.headers.get('cache-control')).toBe('no-store')
      read.mockClear()
      for (const bad of ['..', 'a b.com', '%E0%A4%A', 'localhost']) {
        expect((await route(new Request('https://pulse.ciphera.net/x'), ctx(bad))).status, bad).toBe(404)
      }
      expect(read).not.toHaveBeenCalled()
    }
  })
})
