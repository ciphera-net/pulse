// A page that loaded without its files recovers by itself (lib/boot-recovery.ts; audit
// 16-11-2026-blank-dashboard-and-performance-reports.md §7). The inline script is run here with
// `location`, `fetch` and `navigator` passed in as fakes (they shadow the globals inside it), and the
// real jsdom window's events and fake timers drive it.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  BOOT_CHECK_AFTER_LOAD_MS,
  BOOT_CHECK_LATEST_MS,
  BOOT_MESSAGE_FONT,
  BOOT_PROBE_FIRST_WAIT_MS,
  BOOT_PROBE_MAX_TRIES,
  BOOT_RELOAD_KEY,
  BOOT_RELOAD_LIMIT,
  BOOT_RELOAD_WINDOW_MS,
  bootMessageHtml,
  bootMessageLight,
  bootMessagePalette,
  bootMessageWords,
  bootRecoveryScript,
  drawBootMessage,
  hostOf,
  isStaticFile,
  probeUrl,
  recentReloads,
  stylesMissing,
} from '../boot-recovery'

const CHUNK = 'https://ciphera-app-static.b-cdn.net/pulse/_next/static/chunks/app-123.js'
const SHEET = 'https://ciphera-app-static.b-cdn.net/pulse/_next/static/css/abc.css'
const STATIC_CHUNK = 'https://static.ciphera.net/pulse/_next/static/chunks/app-456.js'

type Fakes = { reload: ReturnType<typeof vi.fn>; fetch: ReturnType<typeof vi.fn>; navigator: { onLine: boolean } }

function run(opts: { online?: boolean; fetchOk?: boolean[] } = {}): Fakes {
  const answers = [...(opts.fetchOk ?? [true])]
  const fakes: Fakes = {
    reload: vi.fn(),
    fetch: vi.fn(() => ((answers.length > 1 ? answers.shift() : answers[0]) ? Promise.resolve({}) : Promise.reject(new TypeError('Failed to fetch')))),
    navigator: { onLine: opts.online ?? true },
  }
  const location = { reload: fakes.reload, origin: 'https://pulse.ciphera.net' }
  new Function('location', 'fetch', 'navigator', bootRecoveryScript())(location, fakes.fetch, fakes.navigator)
  return fakes
}

function addFile(tag: 'script' | 'link', url: string): HTMLElement {
  const el = document.createElement(tag)
  if (tag === 'script') (el as HTMLScriptElement).src = url
  else {
    ;(el as HTMLLinkElement).rel = 'stylesheet'
    ;(el as HTMLLinkElement).href = url
  }
  document.head.appendChild(el)
  return el
}

function fail(el: HTMLElement) {
  el.dispatchEvent(new Event('error'))
}

function load() {
  window.dispatchEvent(new Event('load'))
}

/** Every pending timer and every settled promise, a few rounds over. */
async function settle(ms: number) {
  for (let i = 0; i < 8; i++) {
    await vi.advanceTimersByTimeAsync(ms / 8)
  }
}

let listeners: { type: string; fn: EventListenerOrEventListenerObject; capture?: boolean }[] = []
const realAdd = window.addEventListener.bind(window)

beforeEach(() => {
  vi.useFakeTimers()
  document.head.innerHTML = ''
  document.body.innerHTML = ''
  document.body.removeAttribute('style')
  document.documentElement.className = 'dark'
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
  sessionStorage.clear()
  listeners = []
  // Keep track of what each run adds to the shared window, so runs cannot hear each other.
  vi.spyOn(window, 'addEventListener').mockImplementation((type: string, fn: EventListenerOrEventListenerObject, o?: boolean | AddEventListenerOptions) => {
    listeners.push({ type, fn, capture: typeof o === 'boolean' ? o : o?.capture })
    realAdd(type, fn, o)
  })
})

afterEach(() => {
  for (const l of listeners) window.removeEventListener(l.type, l.fn, l.capture)
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('the helpers', () => {
  it('knows the page’s own build files on any host', () => {
    expect(isStaticFile(CHUNK)).toBe(true)
    expect(isStaticFile('https://pulse.ciphera.net/_next/static/css/a.css')).toBe(true)
    expect(isStaticFile('https://js.ciphera.net/script.js')).toBe(false)
    expect(isStaticFile('https://pulse.ciphera.net/sites')).toBe(false)
  })

  it('calls the styles missing only when the body has no background', () => {
    expect(stylesMissing('')).toBe(true)
    expect(stylesMissing('rgba(0, 0, 0, 0)')).toBe(true)
    expect(stylesMissing('transparent')).toBe(true)
    expect(stylesMissing('rgb(10, 10, 10)')).toBe(false)
    expect(stylesMissing('rgb(255, 255, 255)')).toBe(false)
    expect(stylesMissing('rgba(10, 10, 10, 0.5)')).toBe(false)
    expect(stylesMissing('rgba(0, 0, 0, 0.0)')).toBe(true)
  })

  it('counts only readable reload times inside the window', () => {
    const now = 1_000_000_000
    expect(recentReloads(JSON.stringify([now - 1000, now - BOOT_RELOAD_WINDOW_MS - 1, 'x', now + 5]), now, BOOT_RELOAD_WINDOW_MS)).toEqual([now - 1000])
    expect(recentReloads('not json', now, BOOT_RELOAD_WINDOW_MS)).toEqual([])
    expect(recentReloads('{"a":1}', now, BOOT_RELOAD_WINDOW_MS)).toEqual([])
    expect(recentReloads(null, now, BOOT_RELOAD_WINDOW_MS)).toEqual([])
  })

  it('makes a request no cache holds', () => {
    expect(probeUrl(CHUNK, 7)).toBe(`${CHUNK}?boot-probe=7`)
    expect(probeUrl(`${CHUNK}?v=1`, 7)).toBe(`${CHUNK}?v=1&boot-probe=7`)
  })

  it('reads the host a file came from', () => {
    expect(hostOf(STATIC_CHUNK)).toBe('static.ciphera.net')
    expect(hostOf('https://pulse.ciphera.net:8443/manifest.json')).toBe('pulse.ciphera.net:8443')
    expect(hostOf('/_next/static/a.js')).toBe('')
    expect(hostOf('')).toBe('')
  })

  it('words the two states, and names the host only once it has stopped', () => {
    const [title, before, host, after] = bootMessageWords('trying', 'static.ciphera.net')
    expect(title).toBe("Pulse couldn't load")
    expect(before + host + after).toBe("Your browser couldn't reach the files Pulse runs on. It keeps trying, and the page opens by itself once they load.")
    expect(host).toBe('')
    const stopped = bootMessageWords('stopped', 'static.ciphera.net')
    expect(stopped[0]).toBe("Pulse still can't load")
    expect(stopped.slice(1).join('')).toBe("Your browser can't reach static.ciphera.net, where Pulse's files are. Check your connection, or allow that address in your ad blocker or company network, then reload.")
    expect(stopped[2]).toBe('static.ciphera.net')
  })

  it('reads the theme as the theme boot script left it', () => {
    expect(bootMessageLight('font-a font-b light', false)).toBe(true)
    expect(bootMessageLight('dark', true)).toBe(false)
    expect(bootMessageLight('theme-system', true)).toBe(true)
    expect(bootMessageLight('theme-system', false)).toBe(false)
    expect(bootMessageLight('lightbox', true)).toBe(false)
    expect(bootMessageLight('', true)).toBe(false)
  })
})

describe('the recovery', () => {
  it('a page that loaded well is left alone', async () => {
    document.body.style.backgroundColor = 'rgb(10, 10, 10)'
    addFile('link', SHEET)
    addFile('script', CHUNK)
    const f = run()
    load()
    await settle(BOOT_CHECK_LATEST_MS + 60_000)
    expect(f.fetch).not.toHaveBeenCalled()
    expect(f.reload).not.toHaveBeenCalled()
  })

  it('a script that failed: waits for the file to answer, then reloads once', async () => {
    document.body.style.backgroundColor = 'rgb(10, 10, 10)'
    const f = run()
    fail(addFile('script', CHUNK))
    load()
    await settle(BOOT_CHECK_AFTER_LOAD_MS + BOOT_PROBE_FIRST_WAIT_MS + 100)
    expect(f.fetch).toHaveBeenCalledTimes(1)
    expect(String(f.fetch.mock.calls[0][0])).toMatch(/app-123\.js\?boot-probe=\d+$/)
    expect(f.fetch.mock.calls[0][1]).toEqual({ mode: 'no-cors', cache: 'no-store' })
    expect(f.reload).toHaveBeenCalledTimes(1)
    expect(JSON.parse(sessionStorage.getItem(BOOT_RELOAD_KEY) || '[]')).toHaveLength(1)
  })

  it('styles that did not apply count as a failure too (no error event seen)', async () => {
    addFile('link', SHEET)
    const f = run()
    load()
    await settle(BOOT_CHECK_AFTER_LOAD_MS + BOOT_PROBE_FIRST_WAIT_MS + 100)
    expect(String(f.fetch.mock.calls[0]?.[0])).toMatch(/abc\.css\?boot-probe=/)
    expect(f.reload).toHaveBeenCalledTimes(1)
  })

  it('keeps trying while the host does not answer, and reloads only when it does', async () => {
    document.body.style.backgroundColor = 'rgb(10, 10, 10)'
    const f = run({ fetchOk: [false, false, false, true] })
    fail(addFile('link', SHEET))
    load()
    await settle(BOOT_CHECK_AFTER_LOAD_MS + 2_000 + 4_000 + 8_000 + 16_000 + 1_000)
    expect(f.fetch).toHaveBeenCalledTimes(4)
    expect(f.reload).toHaveBeenCalledTimes(1)
  })

  it('offline: waits for the browser to come back online before asking', async () => {
    document.body.style.backgroundColor = 'rgb(10, 10, 10)'
    const f = run({ online: false })
    fail(addFile('script', CHUNK))
    load()
    await settle(60_000)
    expect(f.fetch).not.toHaveBeenCalled()
    f.navigator.onLine = true
    window.dispatchEvent(new Event('online'))
    await settle(1_000)
    expect(f.fetch).toHaveBeenCalledTimes(1)
    expect(f.reload).toHaveBeenCalledTimes(1)
  })

  it(`stops after ${BOOT_RELOAD_LIMIT} reloads in the window`, async () => {
    const now = Date.now()
    sessionStorage.setItem(BOOT_RELOAD_KEY, JSON.stringify(Array.from({ length: BOOT_RELOAD_LIMIT }, (_, i) => now - i * 1000)))
    const f = run()
    fail(addFile('script', CHUNK))
    load()
    await settle(60_000)
    expect(f.fetch).not.toHaveBeenCalled()
    expect(f.reload).not.toHaveBeenCalled()
  })

  it('control: reloads from before the window do not count', async () => {
    sessionStorage.setItem(BOOT_RELOAD_KEY, JSON.stringify([Date.now() - BOOT_RELOAD_WINDOW_MS - 1, Date.now() - BOOT_RELOAD_WINDOW_MS - 2, Date.now() - BOOT_RELOAD_WINDOW_MS - 3]))
    const f = run()
    fail(addFile('script', CHUNK))
    load()
    await settle(BOOT_CHECK_AFTER_LOAD_MS + BOOT_PROBE_FIRST_WAIT_MS + 100)
    expect(f.reload).toHaveBeenCalledTimes(1)
  })

  it('never reloads without sessionStorage, so it cannot loop', async () => {
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new Error('denied')
    })
    const f = run()
    fail(addFile('script', CHUNK))
    load()
    await settle(60_000)
    expect(f.reload).not.toHaveBeenCalled()
  })

  it('a failure after the page settled (a later navigation) is left to the app', async () => {
    document.body.style.backgroundColor = 'rgb(10, 10, 10)'
    const f = run()
    load()
    await settle(BOOT_CHECK_AFTER_LOAD_MS + 100)
    fail(addFile('script', CHUNK))
    await settle(BOOT_CHECK_LATEST_MS + 60_000)
    expect(f.fetch).not.toHaveBeenCalled()
    expect(f.reload).not.toHaveBeenCalled()
  })

  it('without a load event, still checks once the latest time has passed', async () => {
    const f = run()
    fail(addFile('script', CHUNK))
    await settle(BOOT_CHECK_LATEST_MS + BOOT_PROBE_FIRST_WAIT_MS + 1_000)
    expect(f.reload).toHaveBeenCalledTimes(1)
  })

  it('a load event after the latest time does not start a second recovery', async () => {
    const f = run({ fetchOk: [false, true] })
    fail(addFile('script', CHUNK))
    await settle(BOOT_CHECK_LATEST_MS + 500)
    load()
    await settle(BOOT_CHECK_AFTER_LOAD_MS + 2_000 + 4_000 + 1_000)
    expect(f.fetch).toHaveBeenCalledTimes(2)
    expect(f.reload).toHaveBeenCalledTimes(1)
  })

  it('ignores files that are not the page’s own build files', async () => {
    document.body.style.backgroundColor = 'rgb(10, 10, 10)'
    const f = run()
    fail(addFile('script', 'https://js.ciphera.net/script.js'))
    load()
    await settle(60_000)
    expect(f.reload).not.toHaveBeenCalled()
  })
})

describe('the message (option A, 01-12-2026)', () => {
  const message = () => document.getElementById('pulse-boot-message')
  /** A page whose script failed, its body coloured as if the styles loaded (the probe is what decides). */
  function broken(url = STATIC_CHUNK) {
    document.body.innerHTML = '<a href="#main">Skip to content</a><div id="app"></div>'
    document.body.style.backgroundColor = 'rgb(10, 10, 10)'
    fail(addFile('script', url))
  }
  const ALL_TRIES_MS = BOOT_CHECK_AFTER_LOAD_MS + 2_000 + 4_000 + 8_000 + 16_000 + 30_000 * (BOOT_PROBE_MAX_TRIES - 3) + 60_000

  it('a page that loaded well shows none', async () => {
    document.body.style.backgroundColor = 'rgb(10, 10, 10)'
    addFile('script', STATIC_CHUNK)
    run()
    load()
    await settle(BOOT_CHECK_LATEST_MS + 60_000)
    expect(message()).toBeNull()
  })

  it('says nothing while the first retry is on its way, and "trying" once it fails', async () => {
    const f = run({ fetchOk: [false] })
    broken()
    load()
    await settle(BOOT_CHECK_AFTER_LOAD_MS + BOOT_PROBE_FIRST_WAIT_MS / 2)
    expect(f.fetch).not.toHaveBeenCalled()
    expect(message()).toBeNull()
    await settle(BOOT_PROBE_FIRST_WAIT_MS)
    expect(f.fetch).toHaveBeenCalledTimes(1)
    expect(message()?.getAttribute('data-state')).toBe('trying')
    const plate = message()!.querySelector('[role="alert"]')!
    expect(plate.textContent).toContain("Pulse couldn't load")
    expect(plate.textContent).toContain('It keeps trying, and the page opens by itself once they load.')
    expect(plate.textContent).not.toContain('static.ciphera.net')
  })

  it('control: a first retry that answers reloads, and no message is ever drawn', async () => {
    const f = run({ fetchOk: [true] })
    broken()
    load()
    await settle(BOOT_CHECK_AFTER_LOAD_MS + BOOT_PROBE_FIRST_WAIT_MS + 100)
    expect(f.reload).toHaveBeenCalledTimes(1)
    expect(message()).toBeNull()
  })

  it('turns to "stopped" in place once the tries run out, naming the host of the file that failed', async () => {
    const f = run({ fetchOk: [false] })
    broken()
    load()
    await settle(ALL_TRIES_MS)
    expect(f.fetch).toHaveBeenCalledTimes(BOOT_PROBE_MAX_TRIES)
    expect(document.querySelectorAll('#pulse-boot-message')).toHaveLength(1)
    expect(message()?.getAttribute('data-state')).toBe('stopped')
    const plate = message()!.querySelector('[role="alert"]')!
    expect(plate.textContent).toContain("Pulse still can't load")
    expect(plate.textContent).toContain("Your browser can't reach static.ciphera.net, where Pulse's files are.")
    expect(f.reload).not.toHaveBeenCalled()
  })

  it(`"stopped" at once after ${BOOT_RELOAD_LIMIT} reloads in the window, with no probe`, async () => {
    const now = Date.now()
    sessionStorage.setItem(BOOT_RELOAD_KEY, JSON.stringify(Array.from({ length: BOOT_RELOAD_LIMIT }, (_, i) => now - i * 1000)))
    const f = run()
    broken()
    load()
    await settle(BOOT_CHECK_AFTER_LOAD_MS + 100)
    expect(message()?.getAttribute('data-state')).toBe('stopped')
    expect(f.fetch).not.toHaveBeenCalled()
  })

  it('"stopped" without sessionStorage: it cannot reload by itself, so the person is told to', async () => {
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new Error('denied')
    })
    const f = run()
    broken()
    load()
    await settle(BOOT_CHECK_AFTER_LOAD_MS + 100)
    expect(message()?.getAttribute('data-state')).toBe('stopped')
    expect(f.reload).not.toHaveBeenCalled()
  })

  it('offline: "trying" while it waits for the network', async () => {
    const f = run({ online: false })
    broken()
    load()
    await settle(BOOT_CHECK_AFTER_LOAD_MS + BOOT_PROBE_FIRST_WAIT_MS + 100)
    expect(f.fetch).not.toHaveBeenCalled()
    expect(message()?.getAttribute('data-state')).toBe('trying')
  })

  it('offers Reload alone where the edition has no status page (the Community Edition)', () => {
    const el = drawBootMessage('trying', bootMessageWords('trying', 'example.org'), false, false, '/f.woff2', '/l.png', '', () => {}, bootMessageHtml, bootMessagePalette)
    const plate = el.querySelector('[role="alert"]')!
    expect(plate.querySelector('a')).toBeNull()
    expect(plate.querySelector('button')!.textContent).toBe('Reload')
    expect(el.innerHTML).not.toContain('Status page')
  })

  it('the plate is the alert, with Reload and the status page; the frame around it is hidden from screen readers', async () => {
    const f = run({ fetchOk: [false] })
    broken()
    load()
    await settle(BOOT_CHECK_AFTER_LOAD_MS + BOOT_PROBE_FIRST_WAIT_MS + 100)
    const root = message()!
    const plate = root.querySelector('[role="alert"]')!
    expect(plate.closest('[aria-hidden="true"]')).toBeNull()
    expect(root.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThanOrEqual(3)
    const status = plate.querySelector('a')!
    expect(status.textContent).toBe('Status page')
    expect(status.getAttribute('href')).toBe('https://status.ciphera.net')
    expect(status.getAttribute('target')).toBe('_blank')
    const reload = plate.querySelector('button')!
    expect(reload.textContent).toBe('Reload')
    reload.click()
    expect(f.reload).toHaveBeenCalledTimes(1)
  })

  it('makes what sits under it inert, the bare skip link included', async () => {
    run({ fetchOk: [false] })
    broken()
    load()
    await settle(BOOT_CHECK_AFTER_LOAD_MS + BOOT_PROBE_FIRST_WAIT_MS + 100)
    const skip = document.querySelector('a[href="#main"]')!
    expect(skip.hasAttribute('inert')).toBe(true)
    expect(document.getElementById('app')!.hasAttribute('inert')).toBe(true)
    expect(message()!.hasAttribute('inert')).toBe(false)
  })

  it('carries its own Geist from cdn.ciphera.net, with the system font behind it', async () => {
    run({ fetchOk: [false] })
    broken()
    load()
    await settle(BOOT_CHECK_AFTER_LOAD_MS + BOOT_PROBE_FIRST_WAIT_MS + 100)
    const face = message()!.querySelector('style')!.textContent!
    expect(face).toContain(`src:url(${BOOT_MESSAGE_FONT}) format("woff2")`)
    expect(face).toContain('font-weight:100 900')
    expect(BOOT_MESSAGE_FONT.startsWith('https://cdn.ciphera.net/')).toBe(true)
    expect(message()!.style.fontFamily.startsWith('PulseBootGeist, Geist, system-ui')).toBe(true)
  })

  it('hides the logo if it cannot load either, keeping its place', async () => {
    run({ fetchOk: [false] })
    broken()
    load()
    await settle(BOOT_CHECK_AFTER_LOAD_MS + BOOT_PROBE_FIRST_WAIT_MS + 100)
    const logo = message()!.querySelector('img')!
    expect(logo.getAttribute('src')).toBe('https://cdn.ciphera.net/pulse/pulse_icon_no_margins.png')
    logo.dispatchEvent(new Event('error'))
    expect(logo.style.visibility).toBe('hidden')
  })

  it('follows the theme: dark by default, light from the light class or a light device under theme-system', async () => {
    const cases: [string, boolean, string, string][] = [
      ['dark', false, 'dark', 'rgb(10, 10, 10)'],
      ['light', false, 'light', 'rgb(244, 244, 244)'],
      ['theme-system', true, 'light', 'rgb(244, 244, 244)'],
      ['theme-system', false, 'dark', 'rgb(10, 10, 10)'],
    ]
    for (const [cls, deviceLight, theme, ground] of cases) {
      document.documentElement.className = cls
      Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: () => ({ matches: deviceLight }) })
      const f = run({ fetchOk: [false] })
      broken()
      load()
      await settle(BOOT_CHECK_AFTER_LOAD_MS + BOOT_PROBE_FIRST_WAIT_MS + 100)
      expect(message()?.getAttribute('data-theme'), cls).toBe(theme)
      expect(message()!.style.backgroundColor, cls).toBe(ground)
      for (const l of listeners) window.removeEventListener(l.type, l.fn, l.capture)
      listeners = []
      expect(f.fetch).toHaveBeenCalled()
      message()!.remove()
    }
    delete (window as { matchMedia?: unknown }).matchMedia
  })

  it('draws the desktop frame (rail, header with the sidebar toggle) and the phone bar under 768 px', async () => {
    run({ fetchOk: [false] })
    broken()
    load()
    await settle(BOOT_CHECK_AFTER_LOAD_MS + BOOT_PROBE_FIRST_WAIT_MS + 100)
    expect(message()!.querySelector('svg')).not.toBeNull()
    expect(message()!.querySelector('img')!.style.width).toBe('36px')
    for (const l of listeners) window.removeEventListener(l.type, l.fn, l.capture)
    listeners = []
    message()!.remove()

    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
    run({ fetchOk: [false] })
    broken()
    load()
    await settle(BOOT_CHECK_AFTER_LOAD_MS + BOOT_PROBE_FIRST_WAIT_MS + 100)
    expect(message()!.style.flexDirection).toBe('column')
    expect(message()!.querySelector('svg')).toBeNull()
    expect(message()!.querySelector('img')!.style.width).toBe('28px')
  })
})

describe('the root layout', () => {
  it('renders the recovery inline in <head>', async () => {
    const fs = await vi.importActual<typeof import('fs')>('fs')
    const path = await vi.importActual<typeof import('path')>('path')
    const source = fs.readFileSync(path.resolve(process.cwd(), 'app/layout.tsx'), 'utf8')
    const head = source.slice(source.indexOf('<head>'), source.indexOf('</head>'))
    expect(head).toContain('__html: bootRecoveryScript()')
  })
})
