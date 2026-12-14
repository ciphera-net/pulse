import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { join } from 'node:path'
import { NOTICE_LEAD_MS, drawNotice, noticeWhen } from '../tracker/noticeDraw'

/**
 * The maintenance notice (the Uptime module's phase 5; R4, R22, R39, R43): the one more file, beside the tracker, that
 * runs on other people's websites. It fails silently by design (a site's page is never disturbed), so what it may and
 * may not do is pinned here.
 *
 * MUST FAIL ON: the notice drawn outside the 24 hours before the work and the work itself; a visitor-supplied word
 * parsed as markup; more than 120 characters; anything written to the visitor's device; the notice not in its own
 * shadow root; a look outside the three; the read asked with cookies, or of another path, or for the www. name; a
 * notice drawn twice, or drawn from a failed or empty answer; the built file over its ceiling.
 */

const HOUR = 3_600_000

describe("the notice's drawing", () => {
  let host: HTMLDivElement
  beforeEach(() => {
    host = document.createElement('div')
    document.body.appendChild(host)
  })
  afterEach(() => host.remove())

  it('draws from 24 hours before the work until it ends, and only then', () => {
    const start = Date.now() + 10 * HOUR
    const data = { startMs: start, endMs: start + HOUR, text: 'Back soon.' }
    expect(drawNotice(host, { ...data, now: start - NOTICE_LEAD_MS - 1 })).toBeNull()
    expect(drawNotice(host, { ...data, now: start + HOUR })).toBeNull()
    const root = drawNotice(host, { ...data, now: start - HOUR })
    expect(root).toBe(host.shadowRoot)
    expect(root?.querySelector('[data-pulse-notice="top"]')?.textContent).toContain('Planned maintenance')
    expect(drawNotice(host, { ...data, now: start + 1 })?.querySelector('[data-pulse-notice]')?.textContent).toContain('Maintenance in progress')
    // The dashboard's preview draws whatever the time.
    expect(drawNotice(host, { ...data, now: start - 3 * NOTICE_LEAD_MS }, { preview: true })).not.toBeNull()
  })

  it('takes the text as text, at most 120 characters, in one of the three looks', () => {
    const start = Date.now() + HOUR
    const evil = '<img src=x onerror="window.__pwned=1">' + 'a'.repeat(200)
    const root = drawNotice(host, { startMs: start, endMs: start + HOUR, text: evil }, { look: 'banner' })!
    expect(root.querySelector('img')).toBeNull()
    const x = root.querySelector('.x')!
    expect(x.textContent).toBe(evil.slice(0, 120))
    expect(root.querySelector('[data-pulse-notice]')?.getAttribute('data-pulse-notice')).toBe('top')
    for (const look of ['bottom', 'corner']) {
      expect(drawNotice(host, { startMs: start, endMs: start + HOUR, text: '' }, { look })?.querySelector(`[data-pulse-notice="${look}"]`)).toBeTruthy()
    }
  })

  it('hides itself on this page alone when closed, storing nothing', () => {
    const before = { local: localStorage.length, session: sessionStorage.length, cookie: document.cookie }
    const start = Date.now() + HOUR
    const root = drawNotice(host, { startMs: start, endMs: start + HOUR, text: 'Back soon.' })!
    ;(root.querySelector('button[aria-label="Hide this notice"]') as HTMLButtonElement).click()
    expect(root.querySelector('[data-pulse-notice]')).toBeNull()
    expect({ local: localStorage.length, session: sessionStorage.length, cookie: document.cookie }).toEqual(before)
  })

  it("says the day and the times in the visitor's own time", () => {
    const start = new Date()
    start.setDate(start.getDate() + 1)
    start.setHours(2, 0, 0, 0)
    const s = start.getTime()
    expect(noticeWhen(s, s + HOUR, s - 6 * HOUR)).toBe('Tomorrow, 02:00 to 03:00')
    expect(noticeWhen(s, s + HOUR, s - HOUR)).toBe('Today, 02:00 to 03:00')
    expect(noticeWhen(s, s + HOUR, s + 1)).toBe('Until 03:00')
  })
})

describe('notice.js on a site', () => {
  const run = async (attrs: Record<string, string>, answer: () => Promise<Response>) => {
    const tag = document.createElement('script')
    tag.src = 'https://js.ciphera.net/notice.js'
    for (const [k, v] of Object.entries(attrs)) tag.setAttribute(k, v)
    document.head.appendChild(tag)
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(answer)
    vi.resetModules()
    await import('../tracker/notice')
    await new Promise((r) => setTimeout(r, 0))
    await new Promise((r) => setTimeout(r, 0))
    tag.remove()
    return fetch
  }
  const notice = (over: Record<string, unknown> = {}) => {
    const start = Date.now() + 2 * HOUR
    return new Response(JSON.stringify({ notice: { starts_at: new Date(start).toISOString(), ends_at: new Date(start + HOUR).toISOString(), text: 'Back soon.', look: 'corner', ...over } }), { status: 200 })
  }
  afterEach(() => {
    vi.restoreAllMocks()
    document.getElementById('pulse-notice')?.remove()
  })

  it('asks for its site without cookies and draws the notice once', async () => {
    const fetch = await run({ 'data-domain': 'www.Example.com' }, async () => notice())
    expect(fetch).toHaveBeenCalledWith('https://pulse-api.ciphera.net/api/v1/uptime-notice/example.com', { credentials: 'omit', mode: 'cors' })
    const host = document.getElementById('pulse-notice')!
    expect(host.parentElement).toBe(document.body)
    expect(host.shadowRoot?.querySelector('[data-pulse-notice="corner"]')?.textContent).toContain('Back soon.')
    // A second copy of the tag draws no second notice.
    await run({ 'data-domain': 'example.com' }, async () => notice())
    expect(document.querySelectorAll('#pulse-notice')).toHaveLength(1)
  })

  it("puts the top bar first in the page, and asks a self-hosted Pulse when the tag names one", async () => {
    const fetch = await run({ 'data-domain': 'example.com', 'data-api': 'https://analytics.example.org/' }, async () => notice({ look: 'top' }))
    expect(fetch.mock.calls[0][0]).toBe('https://analytics.example.org/api/v1/uptime-notice/example.com')
    expect(document.body.firstChild).toBe(document.getElementById('pulse-notice'))
  })

  it('draws nothing with nothing due, a failed read or a notice outside its hours', async () => {
    await run({ 'data-domain': 'example.com' }, async () => new Response('{"notice":null}', { status: 200 }))
    await run({ 'data-domain': 'example.com' }, async () => new Response('{}', { status: 503 }))
    await run({ 'data-domain': 'example.com' }, async () => { throw new TypeError('offline') })
    await run({ 'data-domain': 'example.com' }, async () => notice({ starts_at: new Date(Date.now() + 3 * NOTICE_LEAD_MS).toISOString() }))
    expect(document.getElementById('pulse-notice')).toBeNull()
  })
})

describe('the built notice.js', () => {
  it('is built, and stays under its ceiling', () => {
    const built = readFileSync(join(__dirname, '..', 'public', 'notice.js'))
    expect(gzipSync(built, { level: 9 }).length).toBeLessThanOrEqual(3072)
    expect(built.toString()).toContain('/api/v1/uptime-notice/')
    expect(built.toString()).not.toMatch(/localStorage|sessionStorage|document\.cookie/)
  })
})

// The notice's one link (R4, round 8): "Status page", to the site's published status page, as the server answers it.
// MUST FAIL ON: a link drawn for an address that is not https (a script, a page-relative address, plain http); the link
// missing from a look; the preview's link going anywhere.
describe("the notice's link", () => {
  let host: HTMLDivElement
  beforeEach(() => {
    host = document.createElement('div')
    document.body.appendChild(host)
  })
  afterEach(() => host.remove())
  const start = Date.now() + HOUR
  const draw = (statusUrl: unknown, look = 'top', preview = false) =>
    drawNotice(host, { startMs: start, endMs: start + HOUR, text: 'Back soon.', statusUrl: statusUrl as string | null }, { look, preview })?.querySelector('a.l') as HTMLAnchorElement | null

  it('draws "Status page" to an https address, in every look', () => {
    for (const look of ['top', 'bottom', 'corner']) {
      const a = draw('https://status.haldencycles.example', look)
      expect(a?.textContent, look).toBe('Status page')
      expect(a?.getAttribute('href'), look).toBe('https://status.haldencycles.example')
    }
  })

  it('draws no link for any other address, or none', () => {
    for (const bad of ['javascript:alert(1)', 'http://status.haldencycles.example', '/status/x', '//evil.example', 'https://', '', null, undefined, 42]) {
      expect(draw(bad), String(bad)).toBeNull()
    }
  })

  it('goes nowhere in the preview', () => {
    expect(draw('preview', 'corner', true)?.getAttribute('href')).toBe('#')
  })
})
