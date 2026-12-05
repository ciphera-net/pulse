import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { JSDOM } from 'jsdom'

/**
 * Behavioural contract of the privacy signals since script v1.13.0 (05-12-2026): one rule on every site, which no
 * setting changes.
 *
 * - A browser sending Do Not Track is never counted. It sends nothing at all: no pageview, no event, and no request
 *   for the site's settings.
 * - A browser sending Global Privacy Control is counted like any other: the script does not read the signal, sends
 *   the pageview straight away and asks for no settings first.
 *
 * Until 1.13.0 both were the site's settings (respect_dnt / respect_gpc, v1.9.0 to v1.12.0), which a browser sending
 * either asked the server for before anything else. The tag's old data-ignore-dnt / data-ignore-gpc switches (and
 * ignoreDnt / ignoreGpc in window.pulseConfig) are ignored. Automation still sends nothing, and a site owner's own
 * opt-out flag still stops their own browser.
 * Audit: Pulse/docs/audits/05-12-2026-dnt-gpc-switches.md
 *
 * These run the REAL script in a fresh jsdom window per test and record every request it actually makes.
 */

const ROOT = join(__dirname, '..')
const SCRIPT = readFileSync(join(ROOT, 'tracker/script.js'), 'utf8')
const BUILT = readFileSync(join(ROOT, 'public/script.js'), 'utf8')

let dom: JSDOM
let win: any
let doc: Document
let sent: any[] = []
/** The settings each pageview's answer carries (`c`). */
let answerSettings: Record<string, unknown>

type Signals = { dnt?: string; gpc?: boolean; webdriver?: boolean }

// * What the server answers since 05-12-2026, for every site: the two keys are kept for older copies of the script.
const defaults = {
  scroll: true, outbound: true, downloads: true, interactions: false,
  clicks: true, copy: true, forms: true, respect_dnt: true, respect_gpc: false,
}

function newWindow(signals: Signals, url = 'http://smoke-test.invalid/') {
  dom = new JSDOM('<!doctype html><html><head></head><body><h1>Home</h1></body></html>', {
    url,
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
  win.fetch = vi.fn(async (u: string, init: any) => {
    sent.push({ url: u, init, body: init?.body ? JSON.parse(init.body) : null })
    const c = answerSettings
    return { json: async () => ({ status: 'queued', id: 'evt-1', c }) }
  })
  win.Blob = class CapturedBlob {
    parts: any[]
    constructor(parts: any[]) {
      this.parts = parts
    }
  }
  Object.defineProperty(win.navigator, 'sendBeacon', { configurable: true, value: vi.fn(() => true) })
  Object.defineProperty(win.navigator, 'doNotTrack', { configurable: true, value: signals.dnt ?? null })
  Object.defineProperty(win.navigator, 'globalPrivacyControl', { configurable: true, value: signals.gpc ?? undefined })
  Object.defineProperty(win.navigator, 'webdriver', { configurable: true, value: signals.webdriver ?? false })
}

function installScript(attrs: Record<string, string> = {}, pulseConfig?: Record<string, unknown>) {
  if (pulseConfig) win.pulseConfig = pulseConfig
  const tag = doc.createElement('script')
  tag.setAttribute('data-domain', 'smoke-test.invalid')
  tag.setAttribute('data-api', 'http://api.invalid')
  for (const [k, v] of Object.entries(attrs)) tag.setAttribute(k, v)
  doc.head.appendChild(tag)
  win.eval(SCRIPT)
}

async function flush(ms = 0) {
  await vi.advanceTimersByTimeAsync(ms)
}

const pageviews = () => sent.filter((r) => r.url.endsWith('/api/v1/events') && r.body && !r.body.name)
const settingsRequests = () => sent.filter((r) => r.url.includes('/api/v1/script-settings/'))

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-05T15:00:00Z'))
  sent = []
  answerSettings = defaults
})

afterEach(() => {
  vi.useRealTimers()
  try {
    dom.window.close()
  } catch {}
})

describe('Do Not Track: never counted, nothing sent (v1.13.0)', () => {
  it('a browser sending Do Not Track sends nothing at all, not even a settings request', async () => {
    newWindow({ dnt: '1' })
    installScript()
    await flush(60_000)
    expect(sent).toHaveLength(0)
  })

  it('a browser sending both signals sends nothing at all', async () => {
    newWindow({ dnt: '1', gpc: true })
    installScript()
    await flush(60_000)
    expect(sent).toHaveLength(0)
  })

  it('custom events from a Do Not Track browser go nowhere', async () => {
    newWindow({ dnt: '1' })
    installScript()
    await flush()
    win.pulse?.track?.('signup')
    await flush(1_000)
    expect(sent).toHaveLength(0)
  })

  it('doNotTrack "0" or "unspecified" is not the signal', async () => {
    for (const dnt of ['0', 'unspecified']) {
      sent = []
      newWindow({ dnt })
      installScript()
      await flush()
      expect(pageviews(), dnt).toHaveLength(1)
      dom.window.close()
    }
  })

  it('the tag’s old data-ignore-dnt and pulseConfig ignoreDnt do not count it', async () => {
    newWindow({ dnt: '1' })
    installScript({ 'data-ignore-dnt': '' }, { ignoreDnt: true })
    await flush(60_000)
    expect(sent).toHaveLength(0)
  })
})

describe('Global Privacy Control: counted like any other browser (v1.13.0)', () => {
  it('one pageview at once, and no settings request', async () => {
    newWindow({ gpc: true })
    installScript()
    await flush()
    expect(pageviews()).toHaveLength(1)
    expect(pageviews()[0].url).toBe('http://api.invalid/api/v1/events')
    expect(settingsRequests()).toHaveLength(0)
  })

  it('its pageview carries the same fields as one from a browser sending no signal', async () => {
    newWindow({})
    installScript()
    await flush()
    const plain = Object.keys(pageviews()[0].body).sort()
    dom.window.close()
    sent = []
    newWindow({ gpc: true })
    installScript()
    await flush()
    expect(Object.keys(pageviews()[0].body).sort()).toEqual(plain)
  })

  it('an answer that still says to respect GPC changes nothing: a later navigation is sent too', async () => {
    // * An older server answered respect_gpc true for most sites. The script reads neither key any more.
    answerSettings = { ...defaults, respect_gpc: true }
    newWindow({ gpc: true })
    installScript()
    await flush()
    win.history.pushState({}, '', '/pricing')
    await flush(1_000)
    expect(pageviews().map((r) => r.body.url)).toEqual(['http://smoke-test.invalid/', 'http://smoke-test.invalid/pricing'])
    expect(settingsRequests()).toHaveLength(0)
  })

  it('the tag’s old data-ignore-gpc switch changes nothing', async () => {
    newWindow({ gpc: true })
    installScript({ 'data-ignore-gpc': 'true' }, { ignoreGpc: false })
    await flush()
    expect(pageviews()).toHaveLength(1)
  })
})

describe('a browser sending no signal', () => {
  it('is counted, and never asks for the settings', async () => {
    newWindow({})
    installScript()
    await flush()
    expect(pageviews()).toHaveLength(1)
    expect(settingsRequests()).toHaveLength(0)
  })
})

describe('the served script', () => {
  it('reads Do Not Track only, and never asks for the settings', () => {
    // * The source's comments may name what earlier versions did, so only its code lines are checked (every comment
    // * in it sits on its own line, `// *` or ` *`); the built file has no comments at all.
    const sourceCode = SCRIPT.split('\n')
      .filter((l) => !/^\s*(\/\/|\/\*|\*)/.test(l))
      .join('\n')
    for (const s of [sourceCode, BUILT]) {
      expect(s).toContain('doNotTrack')
      expect(s).not.toContain('globalPrivacyControl')
      expect(s).not.toContain('script-settings')
      expect(s).not.toContain('respect_dnt')
      expect(s).not.toContain('respect_gpc')
    }
  })
})

describe('the exits that stay', () => {
  it('automation (navigator.webdriver) sends nothing at all, whatever signal it sends', async () => {
    newWindow({ webdriver: true, gpc: true })
    installScript()
    await flush(60_000)
    expect(sent).toHaveLength(0)
  })

  it('a GPC browser still honours the owner’s own opt-out flag', async () => {
    newWindow({ gpc: true })
    win.localStorage.setItem('pulse_ignore', 'true')
    installScript()
    await flush(60_000)
    expect(sent).toHaveLength(0)
  })
})
