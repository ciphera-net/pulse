// @vitest-environment node
//
// What the service worker may keep, read from the REAL next.config.ts.
//
// 🔴 next-pwa's `publicExcludes` entries are fast-glob patterns appended after
// its own `**/*`, so an entry without a leading `!` excludes nothing. The
// tracker's three entries were written without one and the tracker was
// precached all along (measured 27-09-2026). This test runs the plugin's own
// fast-glob over the plugin's own pattern list, so a bare entry fails it.
//
// The analytics-import worker (/workers/import.js) must never be served stale
// after a deploy (design §3.12b M2-n): not precached, not answered from the
// runtime cache — next-pwa's defaults answer every `*.js` StaleWhileRevalidate —
// and covered by the `no-cache, must-revalidate` header rule. Each has a
// control proving the check can fail.

import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

const captured: { options: Record<string, unknown> | null } = { options: null }

vi.mock('@ducanh2912/next-pwa', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('@ducanh2912/next-pwa')
  return {
    ...actual,
    default: (options: Record<string, unknown>) => {
      captured.options = options
      return (config: unknown) => config
    },
  }
})

// next.config.ts writes public/build-id.json when it is loaded.
vi.mock('fs', async () => {
  const actual = await vi.importActual<typeof import('fs')>('fs')
  return { ...actual, writeFileSync: vi.fn() }
})

type RuntimeRule = {
  urlPattern: RegExp | string | ((ctx: { url: URL; request: Request; sameOrigin: boolean }) => boolean)
  handler: string
  options?: { cacheName?: string }
}

async function load() {
  const config = (await import('../next.config')).default as unknown as {
    headers: () => Promise<{ source: string; headers: { key: string; value: string }[] }[]>
  }
  if (!captured.options) throw new Error('next.config.ts did not call the PWA plugin')
  return { config, pwa: captured.options }
}

const requireHere = createRequire(import.meta.url)
const pwaRequire = createRequire(requireHere.resolve('@ducanh2912/next-pwa'))
// The plugin's own glob library, resolved from the plugin.
const fastGlob = pwaRequire('fast-glob') as { sync: (patterns: string[], options: { cwd: string }) => string[] }
const defaultRuntimeCaching = (pwaRequire('@ducanh2912/next-pwa') as { runtimeCaching: RuntimeRule[] }).runtimeCaching

/** The plugin's precache selection (its createContext: `**\/*`, its own excludes, then ours). */
function precached(publicDir: string, publicExcludes: string[]): string[] {
  return fastGlob.sync(
    [
      '**/*',
      '!{workbox,fallback,swe-worker,worker}-*.js',
      '!{workbox,fallback,swe-worker,worker}-*.js.map',
      '!sw.js',
      '!sw.js.map',
      ...publicExcludes,
    ],
    { cwd: publicDir },
  )
}

async function fakePublic(): Promise<string> {
  const fs = await vi.importActual<typeof import('fs')>('fs')
  const dir = fs.mkdtempSync(join(tmpdir(), 'pwa-public-'))
  fs.mkdirSync(join(dir, 'workers'))
  for (const f of ['script.js', 'notice.js', 'notice.debug.js', 'workers/import.js', 'favicon.ico', 'manifest.json']) {
    fs.writeFileSync(join(dir, f), 'x')
  }
  return dir
}

/** The plugin's merge (resolveRuntimeCaching): ours first, then each default not sharing a cache name. */
function effectiveRuntimeCaching(custom: RuntimeRule[] | undefined, extend: boolean): RuntimeRule[] {
  if (!custom) return defaultRuntimeCaching
  if (!extend) return custom
  const names = new Set(custom.map((r) => r.options?.cacheName).filter(Boolean))
  return [...custom, ...defaultRuntimeCaching.filter((r) => !r.options?.cacheName || !names.has(r.options.cacheName))]
}

/** The first rule that answers `href` from the app's own origin (workbox: first match wins). */
function routeFor(rules: RuntimeRule[], href: string): RuntimeRule | null {
  const url = new URL(href)
  for (const r of rules) {
    const p = r.urlPattern
    if (p instanceof RegExp ? p.test(href) : typeof p === 'function' ? p({ url, request: new Request(href), sameOrigin: true }) : false) {
      return r
    }
  }
  return null
}

describe('the service worker precache', () => {
  it('leaves out the tracker files and the import worker', async () => {
    const { pwa } = await load()
    const selected = precached(await fakePublic(), pwa.publicExcludes as string[])
    expect(selected).not.toContain('script.js')
    // The maintenance notice is for customer sites too, and a name a notice blocker may kill.
    expect(selected).not.toContain('notice.js')
    expect(selected).not.toContain('notice.debug.js')
    expect(selected).not.toContain('workers/import.js')
    // Control: ordinary public files are still precached.
    expect(selected).toEqual(expect.arrayContaining(['favicon.ico', 'manifest.json']))
  })

  it('control: an entry without its leading ! excludes nothing', async () => {
    const selected = precached(await fakePublic(), ['script.js', 'workers/**'])
    expect(selected).toContain('script.js')
    expect(selected).toContain('workers/import.js')
  })
})

describe('the import worker is never served stale', () => {
  const WORKER = 'https://pulse.ciphera.net/workers/import.js'

  it('goes to the network, not the runtime cache', async () => {
    const { pwa } = await load()
    const workbox = pwa.workboxOptions as { runtimeCaching?: RuntimeRule[] } | undefined
    const rules = effectiveRuntimeCaching(workbox?.runtimeCaching, pwa.extendDefaultRuntimeCaching === true)
    expect(routeFor(rules, WORKER)?.handler).toBe('NetworkOnly')
    // Every default rule survives: the tracker's own cache behaviour is unchanged.
    for (const d of defaultRuntimeCaching) expect(rules).toContain(d)
  })

  it('control: with the defaults alone it would be answered from cache first', () => {
    expect(routeFor(defaultRuntimeCaching, WORKER)).toMatchObject({ handler: 'StaleWhileRevalidate' })
  })

  it('is covered by the no-cache, must-revalidate header rule', async () => {
    const { config } = await load()
    const rules = await config.headers()
    const matching = rules.filter((r) => new RegExp(`^${r.source}$`).test('/workers/import.js'))
    const cacheControl = matching.flatMap((r) => r.headers).find((h) => h.key === 'Cache-Control')
    expect(cacheControl?.value).toBe('no-cache, must-revalidate')
    // Control: a content-hashed chunk is not under that rule.
    const chunk = rules.filter((r) => new RegExp(`^${r.source}$`).test('/_next/static/chunks/app.js'))
    expect(chunk.flatMap((r) => r.headers).some((h) => h.key === 'Cache-Control')).toBe(false)
  })
})

// 27-11-2026: next-pwa reloads every open page on the browser's `online` event unless told not to. A Mac
// fires that event at wake, before the static host answers, and the reload left an open window showing
// only "Skip to content" with nothing retrying (audits/16-11-2026-blank-dashboard-and-performance-reports.md §7).
describe('the app does not reload itself when the network comes back', () => {
  it('turns off next-pwa reloadOnOnline', async () => {
    const { pwa } = await load()
    expect(pwa.reloadOnOnline).toBe(false)
  })

  it('control: the plugin reloads on reconnect unless told not to', async () => {
    const fs = await vi.importActual<typeof import('fs')>('fs')
    const source = fs.readFileSync(requireHere.resolve('@ducanh2912/next-pwa'), 'utf8')
    // The plugin's option destructuring, with its default: `reloadOnOnline: y = !0` (true).
    expect(source).toMatch(/reloadOnOnline:\s*[A-Za-z_$][\w$]*\s*=\s*!0/)
  })

  // The start-url rule stored a signed-in visitor's redirect from `/` as an EMPTY 200, so the
  // installed app opened offline on a blank page with no script in it (audit §7). pulse#1126 turned
  // off `cacheStartUrl`, which next-pwa 10.2.9 never reads, and the deployed worker kept the rule:
  // a test of the config value alone passed. So the control below proves which option the plugin
  // reads, and scripts/check-pwa-output.mjs checks the built sw.js itself.
  it('turns off the start-url rule', async () => {
    const { pwa } = await load()
    expect(pwa.dynamicStartUrl).toBe(false)
    expect(pwa.cacheStartUrl).toBe(false)
  })

  it('control: the plugin adds the start-url rule on dynamicStartUrl, which defaults to true', async () => {
    const fs = await vi.importActual<typeof import('fs')>('fs')
    const source = fs.readFileSync(requireHere.resolve('@ducanh2912/next-pwa'), 'utf8')
    expect(source).toMatch(/dynamicStartUrl:\s*[A-Za-z_$][\w$]*\s*=\s*!0/)
    // The gate: `options.dynamicStartUrl && rules.unshift({ urlPattern: basePath, … cacheName: "start-url" … })`.
    expect(source).toMatch(/options\.dynamicStartUrl\s*&&\s*[A-Za-z_$][\w$]*\.unshift\(\{[\s\S]{0,240}?cacheName:\s*"start-url"/)
  })
})

// End-to-end encrypted team names (design §6.5, review L3): the two GETs (the person's sealed key
// and a team's directory) live on the API's origin, which is not the app's, so the default
// `cross-origin` rule would keep them NetworkFirst in Cache Storage for an hour.
describe('the team-names routes never reach Cache Storage', () => {
  const APP = 'https://pulse.ciphera.net'
  const KEY = 'https://pulse-api.ciphera.net/api/v1/me/team-key'
  const DIRECTORY = 'https://pulse-api.ciphera.net/api/v1/organizations/7e7e7e7e-0000-4000-8000-000000000001/team-names'

  /** Workbox's router, faithfully: first match wins, and a RegExp matches a cross-origin URL only
   * when the match starts at index 0 of the full URL (workbox-routing's RegExpRoute). */
  function workboxRouteFor(rules: RuntimeRule[], href: string): RuntimeRule | null {
    const url = new URL(href)
    const sameOrigin = url.origin === APP
    for (const r of rules) {
      const p = r.urlPattern
      if (p instanceof RegExp) {
        const m = p.exec(href)
        if (m && (sameOrigin || m.index === 0)) return r
      } else if (typeof p === 'function') {
        if (p({ url, request: new Request(href), sameOrigin })) return r
      }
    }
    return null
  }

  async function rules() {
    const { pwa } = await load()
    const workbox = pwa.workboxOptions as { runtimeCaching?: RuntimeRule[] } | undefined
    return effectiveRuntimeCaching(workbox?.runtimeCaching, pwa.extendDefaultRuntimeCaching === true)
  }

  it('answers both GETs NetworkOnly, on the API origin', async () => {
    const all = await rules()
    for (const href of [KEY, DIRECTORY]) {
      expect(workboxRouteFor(all, href)).toMatchObject({ handler: 'NetworkOnly', options: { cacheName: 'team-names' } })
    }
  })

  it('leaves every other API route to the defaults', async () => {
    const all = await rules()
    for (const href of [
      'https://pulse-api.ciphera.net/api/v1/me',
      'https://pulse-api.ciphera.net/api/v1/organizations/7e7e7e7e-0000-4000-8000-000000000001/members',
      'https://pulse-api.ciphera.net/api/v1/me/team-key/extra',
    ]) {
      expect(workboxRouteFor(all, href)?.options?.cacheName).toBe('cross-origin')
    }
  })

  it('control: with the defaults alone both would be cached for an hour', () => {
    for (const href of [KEY, DIRECTORY]) {
      expect(workboxRouteFor(defaultRuntimeCaching, href)).toMatchObject({ handler: 'NetworkFirst', options: { cacheName: 'cross-origin' } })
    }
  })

  it('answers the team-emails directory NetworkOnly too (design §16.3), and nothing past it', async () => {
    const EMAIL_DIRECTORY = 'https://pulse-api.ciphera.net/api/v1/organizations/7e7e7e7e-0000-4000-8000-000000000001/team-emails'
    const all = await rules()
    expect(workboxRouteFor(all, EMAIL_DIRECTORY)).toMatchObject({ handler: 'NetworkOnly', options: { cacheName: 'team-names' } })
    expect(workboxRouteFor(all, `${EMAIL_DIRECTORY}/extra`)?.options?.cacheName).toBe('cross-origin')
    // Control: with the defaults alone it would sit in Cache Storage for an hour.
    expect(workboxRouteFor(defaultRuntimeCaching, EMAIL_DIRECTORY)).toMatchObject({ handler: 'NetworkFirst', options: { cacheName: 'cross-origin' } })
    // And the rule still holds once serialised into the worker.
    const { pwa } = await load()
    const custom = ((pwa.workboxOptions as { runtimeCaching: RuntimeRule[] }).runtimeCaching).find((r) => r.options?.cacheName === 'team-names')
    if (!custom || typeof custom.urlPattern !== 'function') throw new Error('no team-names rule')
    const rebuilt = new Function(`return (${String(custom.urlPattern)})`)() as (ctx: { url: URL }) => boolean
    expect(rebuilt({ url: new URL(EMAIL_DIRECTORY) })).toBe(true)
  })

  it('control: a path RegExp would silently match nothing on the API origin', () => {
    const regExpRule: RuntimeRule = { urlPattern: /\/api\/v1\/me\/team-key$/, handler: 'NetworkOnly', options: { cacheName: 'x' } }
    expect(workboxRouteFor([regExpRule], KEY)).toBeNull()
  })

  it('refers to nothing outside itself, so it survives being serialised into the worker', async () => {
    const { pwa } = await load()
    const custom = ((pwa.workboxOptions as { runtimeCaching: RuntimeRule[] }).runtimeCaching).find((r) => r.options?.cacheName === 'team-names')
    if (!custom || typeof custom.urlPattern !== 'function') throw new Error('no team-names rule')
    const rebuilt = new Function(`return (${String(custom.urlPattern)})`)() as (ctx: { url: URL }) => boolean
    expect(rebuilt({ url: new URL(DIRECTORY) })).toBe(true)
    expect(rebuilt({ url: new URL('https://pulse-api.ciphera.net/api/v1/me') })).toBe(false)
  })
})
