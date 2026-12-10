import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { JSDOM } from 'jsdom'

/**
 * The site key (script v1.12.0): an event carries the site's key when the tag has one.
 *
 * `data-site-key` on the tag, or `site-key` in window.pulseConfig, is sent as `site` in every event: the
 * pageview, a custom event, the script's own outbound-link event. A tag without a key sends
 * exactly what it sent before: the field is left out of the JSON, not sent empty. The engagement
 * report names an event id and never carries the key. Since v1.13.0 a browser that sends Global
 * Privacy Control is counted like any other, its pageview with the key, and one that sends Do Not
 * Track sends nothing at all.
 *
 * The key is the site's second name. The server reads it only when the domain alone names no site
 * that admits the page; it names a site, never a visitor, and it is no secret.
 *
 * The REAL script in a fresh jsdom window per test; every request it makes is recorded.
 */

const SCRIPT = readFileSync(join(__dirname, '..', 'tracker/script.js'), 'utf8')
const KEY = '90a89df27dc1d0fd'

let dom: JSDOM
let win: any
let doc: Document
let events: any[] = []
let beacons: any[] = []
let asked: string[] = []
let nextId = 1

function newWindow() {
  dom = new JSDOM('<!doctype html><html><head></head><body><h1>Home</h1></body></html>', {
    url: 'http://smoke-test.invalid/',
    pretendToBeVisual: true,
    runScripts: 'outside-only',
  })
  win = dom.window
  doc = win.document
  win.setTimeout = globalThis.setTimeout
  win.clearTimeout = globalThis.clearTimeout
  win.setInterval = globalThis.setInterval
  win.clearInterval = globalThis.clearInterval
  win.Date = globalThis.Date
  win.fetch = vi.fn(async (url: string, init: any) => {
    asked.push(url)
    const body = init?.body ? JSON.parse(init.body) : null
    if (url.endsWith('/api/v1/events')) {
      events.push(body)
      return { json: async () => ({ status: 'queued', id: `evt-${nextId++}`, c: {} }) }
    }
    if (url.endsWith('/api/v1/engagement')) beacons.push(body)
    return { json: async () => ({}) }
  })
}

/** Installs the tag. `null` for an attribute leaves it off the tag. */
function installScript(attrs: Record<string, string | null> = {}) {
  const tag = doc.createElement('script')
  const all: Record<string, string | null> = {
    'data-domain': 'smoke-test.invalid',
    'data-api': 'http://api.invalid',
    ...attrs,
  }
  for (const [k, v] of Object.entries(all)) if (v !== null) tag.setAttribute(k, v)
  tag.setAttribute('src', 'https://js.ciphera.net/script.js')
  doc.head.appendChild(tag)
  win.eval(SCRIPT)
}

async function flush(ms = 0) {
  await vi.advanceTimersByTimeAsync(ms)
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-03T15:00:00Z'))
  events = []
  beacons = []
  asked = []
  nextId = 1
  newWindow()
})

afterEach(async () => {
  await flush(0)
  vi.useRealTimers()
  win = null
  doc = null as any
})

describe('a tag that carries the site key', () => {
  it('sends it with the pageview, beside the domain', async () => {
    installScript({ 'data-site-key': KEY })
    await flush(0)

    expect(events).toHaveLength(1)
    expect(events[0].site).toBe(KEY)
    expect(events[0].domain).toBe('smoke-test.invalid')
  })

  it('sends it with a custom event and with the outbound-link event the script records itself', async () => {
    installScript({ 'data-site-key': KEY })
    await flush(0)

    win.pulse.track('signup_click', { plan: 'free' })
    doc.body.insertAdjacentHTML('beforeend', '<a href="https://elsewhere.example/">out</a>')
    const link = doc.querySelector('a') as HTMLAnchorElement
    link.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }))
    await flush(0)

    const named = (name: string) => events.filter((e) => e.name === name)
    expect(named('signup_click')).toHaveLength(1)
    expect(named('signup_click')[0].site).toBe(KEY)
    expect(named('outbound_link')).toHaveLength(1)
    expect(named('outbound_link')[0].site).toBe(KEY)
  })

  it('reads the key from window.pulseConfig when the tag has no attributes (a tag manager)', async () => {
    win.pulseConfig = { domain: 'smoke-test.invalid', api: 'http://api.invalid', 'site-key': KEY }
    const tag = doc.createElement('script')
    tag.setAttribute('src', 'https://js.ciphera.net/script.js')
    doc.head.appendChild(tag)
    win.eval(SCRIPT)
    await flush(0)

    expect(events).toHaveLength(1)
    expect(events[0].site).toBe(KEY)
  })

  it('sends the key from the tag when the tag has no domain, with the page host as the domain', async () => {
    installScript({ 'data-domain': null, 'data-site-key': KEY })
    await flush(0)

    expect(events).toHaveLength(1)
    expect(events[0].site).toBe(KEY)
    expect(events[0].domain).toBe('smoke-test.invalid')
  })

  it('never puts the key into the engagement report', async () => {
    installScript({ 'data-site-key': KEY })
    await flush(0)
    win.dispatchEvent(new win.Event('scroll'))
    await flush(4000)

    expect(beacons.length).toBeGreaterThan(0)
    for (const b of beacons) {
      expect(JSON.stringify(b)).not.toContain(KEY)
      expect('site' in b).toBe(false)
    }
  })
})

describe('a tag without a key', () => {
  it('sends exactly what it sent before: no site field at all', async () => {
    installScript()
    await flush(0)
    win.pulse.track('signup_click')
    await flush(0)

    expect(events).toHaveLength(2)
    for (const e of events) expect('site' in e).toBe(false)
    // * The pageview's fields, as before 1.12.0. A field added here is a change to what every visit sends.
    expect(Object.keys(events[0]).sort()).toEqual(
      ['client_os_hint', 'domain', 'hs', 'idempotency_key', 'language', 'referrer', 'screen', 'timezone', 'title', 'url'].sort(),
    )
  })

  it("sends an empty or null pulseConfig['site-key'] as it stands, which the server reads as no key", async () => {
    for (const value of ['', null]) {
      events = []
      newWindow()
      win.pulseConfig = { domain: 'smoke-test.invalid', api: 'http://api.invalid', 'site-key': value }
      const tag = doc.createElement('script')
      tag.setAttribute('src', 'https://js.ciphera.net/script.js')
      doc.head.appendChild(tag)
      win.eval(SCRIPT)
      await flush(0)

      expect(events).toHaveLength(1)
      expect(events[0].site).toBe(value)
    }
  })
})

describe('a browser that sends a privacy signal (v1.13.0)', () => {
  it('Global Privacy Control: its pageview carries the key at once, and it asks for no settings', async () => {
    Object.defineProperty(win.navigator, 'globalPrivacyControl', { configurable: true, value: true })
    installScript({ 'data-site-key': KEY })
    await flush(0)

    expect(asked.filter((u) => u.includes('/api/v1/script-settings/'))).toEqual([])
    expect(events).toHaveLength(1)
    expect(events[0].site).toBe(KEY)
  })

  it('Do Not Track: nothing is sent, key or no key', async () => {
    Object.defineProperty(win.navigator, 'doNotTrack', { configurable: true, value: '1' })
    installScript({ 'data-site-key': KEY })
    await flush(0)

    expect(asked).toEqual([])
  })
})
