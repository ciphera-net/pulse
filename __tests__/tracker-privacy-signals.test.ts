import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { JSDOM } from 'jsdom'

/**
 * Behavioural contract of the privacy signals since script v1.13.0 (05-12-2026).
 *
 * A browser sending Do Not Track or Global Privacy Control is counted like any other: the script reads neither
 * signal, sends the pageview straight away and never asks for the site's settings first. Every site counts these
 * browsers; the two switches that left them out (respect_dnt / respect_gpc, v1.9.0 to v1.12.0) are gone, and the
 * server's settings answer says to count them for older copies of the script. Automation still sends nothing, and a
 * site owner's own opt-out flag still stops their own browser.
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

const defaults = {
  scroll: true, outbound: true, downloads: true, interactions: false,
  clicks: true, copy: true, forms: true, respect_dnt: false, respect_gpc: false,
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

describe('a browser sending a privacy signal is counted like any other (v1.13.0)', () => {
  const cases: [string, Signals][] = [
    ['no signal', {}],
    ['Do Not Track', { dnt: '1' }],
    ['Global Privacy Control', { gpc: true }],
    ['both', { dnt: '1', gpc: true }],
  ]
  for (const [name, signals] of cases) {
    it(`${name}: one pageview at once, and no settings request`, async () => {
      newWindow(signals)
      installScript()
      await flush()
      expect(pageviews()).toHaveLength(1)
      expect(pageviews()[0].url).toBe('http://api.invalid/api/v1/events')
      expect(settingsRequests()).toHaveLength(0)
    })
  }

  it('the pageview of a browser sending both carries the same fields as one sending neither', async () => {
    newWindow({})
    installScript()
    await flush()
    const plain = Object.keys(pageviews()[0].body).sort()
    dom.window.close()
    sent = []
    newWindow({ dnt: '1', gpc: true })
    installScript()
    await flush()
    expect(Object.keys(pageviews()[0].body).sort()).toEqual(plain)
  })

  it('an answer from a server that still says to respect the signals changes nothing', async () => {
    // * An older server answered respect_dnt / respect_gpc true for most sites. The script reads neither key, so a
    // * later navigation in the same page is still sent.
    answerSettings = { ...defaults, respect_dnt: true, respect_gpc: true }
    newWindow({ dnt: '1', gpc: true })
    installScript()
    await flush()
    win.history.pushState({}, '', '/pricing')
    await flush(1_000)
    expect(pageviews().map((r) => r.body.url)).toEqual(['http://smoke-test.invalid/', 'http://smoke-test.invalid/pricing'])
    expect(settingsRequests()).toHaveLength(0)
  })

  it('the tag’s old data-ignore-dnt / data-ignore-gpc and pulseConfig switches change nothing', async () => {
    newWindow({ dnt: '1', gpc: true })
    installScript({ 'data-ignore-dnt': '', 'data-ignore-gpc': 'true' }, { ignoreGpc: false, ignoreDnt: false })
    await flush()
    expect(pageviews()).toHaveLength(1)
    expect(settingsRequests()).toHaveLength(0)
  })

  it('the served script reads neither signal and never asks for the settings', () => {
    // * The source's comments may name what earlier versions did, so only its code lines are checked (every comment
    // * in it sits on its own line, `// *` or ` *`); the built file has no comments at all.
    const sourceCode = SCRIPT.split('\n')
      .filter((l) => !/^\s*(\/\/|\/\*|\*)/.test(l))
      .join('\n')
    for (const s of [sourceCode, BUILT]) {
      expect(s).not.toContain('navigator.doNotTrack')
      expect(s).not.toContain('globalPrivacyControl')
      expect(s).not.toContain('script-settings')
      expect(s).not.toContain('respect_dnt')
      expect(s).not.toContain('respect_gpc')
    }
  })
})

describe('the exits that stay', () => {
  it('automation (navigator.webdriver) sends nothing at all, whatever signal it sends', async () => {
    newWindow({ webdriver: true, gpc: true, dnt: '1' })
    installScript()
    await flush(60_000)
    expect(sent).toHaveLength(0)
  })

  it('a browser sending a signal still honours the owner’s own opt-out flag', async () => {
    newWindow({ gpc: true, dnt: '1' })
    win.localStorage.setItem('pulse_ignore', 'true')
    installScript()
    await flush(60_000)
    expect(sent).toHaveLength(0)
  })
})
