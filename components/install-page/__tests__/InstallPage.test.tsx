import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { SWRConfig } from 'swr'
import type { ReactNode } from 'react'
import type { InstallPage as InstallPageData, InstallPageResult, InstallPageCheckResult } from '@/lib/api/install-link'
import type { InstallCheckState } from '@/lib/api/install-check'

// The install page behind a private link (R96 to R99): what it draws from its reads, when it looks, and what it says.
// The real swr and the setup flow's own parts; only the page's three calls to the server are stood in.
let search = new URLSearchParams()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: (to: string) => (search = new URLSearchParams(to.split('?')[1] ?? '')), push: vi.fn() }),
  useSearchParams: () => search,
  usePathname: () => '/install/tok',
}))
vi.mock('@/components/sites/SiteFavicon', () => ({ SiteFavicon: () => <span data-testid="favicon" /> }))
vi.mock('@ciphera-net/facet', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@ciphera-net/facet')>()),
  toast: { success: vi.fn(), error: vi.fn() },
}))

const api = vi.hoisted(() => ({
  read: vi.fn<() => Promise<InstallPageResult>>(),
  picture: vi.fn<() => Promise<string | null>>(),
  start: vi.fn<() => Promise<InstallPageCheckResult>>(),
}))
vi.mock('@/lib/api/install-link', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/install-link')>()),
  readInstallPage: () => api.read(),
  readInstallPagePicture: () => api.picture(),
  startInstallPageCheck: () => api.start(),
}))

import { InstallPage, READ_EVERY_MS, WORDS, newestCheck, readCadence, wantsArrivalLook } from '../InstallPage'

const NOW = Date.parse('2026-12-06T15:00:00Z')
const looked = (agoMs: number): InstallCheckState => ({
  status: 'done',
  started_at: new Date(NOW - agoMs - 5_000).toISOString(),
  finished_at: new Date(NOW - agoMs).toISOString(),
  passed: false,
  steps: [
    { key: 'page', state: 'pass', status: 200, ms: 310 },
    { key: 'tag', state: 'fail', cause: 'missing' },
    { key: 'script', state: 'skipped' },
    { key: 'visit', state: 'skipped' },
  ],
} as InstallCheckState)
const page = (over: Partial<InstallPageData> = {}): InstallPageData => ({
  site: { host: 'example.com', key: '0123456789abcdef' },
  platform: 'nextjs',
  installed: false,
  seen_on: [],
  check: looked(30_000),
  expires_at: '2027-01-05T15:00:00Z',
  ...over,
})
const running: InstallCheckState = { status: 'running', started_at: new Date(NOW).toISOString() }

const fresh = (children: ReactNode) => <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>
async function draw() {
  const r = render(fresh(<InstallPage token="tok" />))
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0)
  })
  return r
}
const text = () => document.body.textContent ?? ''

beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
  search = new URLSearchParams()
  api.read.mockReset()
  api.picture.mockReset().mockResolvedValue(null)
  api.start.mockReset().mockResolvedValue({ status: 'running', check: running })
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('a link that cannot open the page', () => {
  it.each([
    ['gone', WORDS.gone],
    ['not_found', WORDS.notFound],
    ['paused', WORDS.unavailable],
  ] as const)('%s: says what is true and what to do, and nothing else', async (status, words) => {
    api.read.mockResolvedValue({ status } as InstallPageResult)
    await draw()
    expect(document.querySelector('[data-install-end] h1')?.textContent).toBe(words.title)
    expect(text()).toContain(words.line)
    expect(document.querySelector('[data-install-sheet]')).toBeNull()
    expect(api.start).not.toHaveBeenCalled()
  })
  it('a read that fails: the page is not available right now', async () => {
    api.read.mockRejectedValue(new Error('network'))
    await draw()
    expect(document.querySelector('[data-install-end] h1')?.textContent).toBe(WORDS.unavailable.title)
  })
})

describe('the page', () => {
  it('names the site, says what the page has, and offers the two ways in', async () => {
    api.read.mockResolvedValue({ status: 'ok', page: page() })
    await draw()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Add Pulse to example.com')
    expect(text()).toContain(WORDS.line('example.com'))
    expect(document.title).toBe('Add Pulse to example.com')
    expect(text()).toContain('Pulse is watching example.com')
    expect(text()).toContain('AI assistant')
    expect(text()).not.toContain('Someone else')
    expect(document.querySelector('[data-install-sheet="self"]')).toBeTruthy()
  })
  it('says what to do when the script is not on the page yet, never that Pulse looks by itself', async () => {
    api.read.mockResolvedValue({ status: 'ok', page: page() })
    await draw()
    expect(text()).toContain('The script is not on the page yet. Press Look now after you add it.')
    expect(text()).not.toContain('Pulse looks again by itself')
  })
  it('shows the first visit, with nothing to open and no check', async () => {
    api.read.mockResolvedValue({ status: 'ok', page: page({ installed: true }) })
    await draw()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(WORDS.installedTitle('example.com'))
    expect(text()).toContain(WORDS.installedLine)
    expect(document.querySelector('[data-watch]')).toBeNull()
    expect(document.querySelector('a[href*="/sites"]')).toBeNull()
  })
  it('draws the site on the device: its picture, or its icon and address while there is none', async () => {
    api.read.mockResolvedValue({ status: 'ok', page: page() })
    api.picture.mockResolvedValue('data:image/webp;base64,U0lURQ==')
    const { unmount } = await draw()
    expect((screen.getByAltText('The home page of example.com') as HTMLImageElement).getAttribute('src')).toBe('data:image/webp;base64,U0lURQ==')
    unmount()
    api.picture.mockResolvedValue(null)
    await draw()
    expect(document.querySelector('[data-device-site]')?.textContent).toBe('example.com')
  })
  it('reads itself again every few seconds until the first visit, then stops', async () => {
    api.read.mockResolvedValue({ status: 'ok', page: page() })
    await draw()
    const first = api.read.mock.calls.length
    await act(async () => {
      await vi.advanceTimersByTimeAsync(READ_EVERY_MS)
    })
    expect(api.read.mock.calls.length).toBe(first + 1)
    api.read.mockResolvedValue({ status: 'ok', page: page({ installed: true }) })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(READ_EVERY_MS)
    })
    const atVisit = api.read.mock.calls.length
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10 * READ_EVERY_MS)
    })
    expect(api.read.mock.calls.length).toBe(atVisit)
  })
})

describe('the looks', () => {
  it('takes one look when it opens if none ran in the last minutes', async () => {
    api.read.mockResolvedValue({ status: 'ok', page: page({ check: null }) })
    await draw()
    expect(api.start).toHaveBeenCalledTimes(1)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5 * 60_000)
    })
    expect(api.start).toHaveBeenCalledTimes(1)
  })
  it.each([
    ['a look that finished 30 s ago', page({ check: looked(30_000) })],
    ['a look that runs', page({ check: running })],
    ['the first visit in', page({ installed: true, check: null })],
  ])('takes none when it opens with %s', async (_, p) => {
    api.read.mockResolvedValue({ status: 'ok', page: p })
    await draw()
    expect(api.start).not.toHaveBeenCalled()
  })
  it('"Look now" starts one; a look the limits refuse says so; one that cannot start says that', async () => {
    api.read.mockResolvedValue({ status: 'ok', page: page() })
    await draw()
    api.start.mockResolvedValueOnce({ status: 'limited' })
    await act(async () => {
      fireEvent.click(document.querySelector('[data-look-now]') as HTMLElement)
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(api.start).toHaveBeenCalledTimes(1)
    expect(text()).toContain(WORDS.limited)
    api.start.mockResolvedValueOnce({ status: 'unavailable' })
    await act(async () => {
      fireEvent.click(document.querySelector('[data-look-now]') as HTMLElement)
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(text()).toContain("The last look couldn't start. Look now to try again.")
    expect(text()).not.toContain(WORDS.limited)
  })
  it('keeps the ruled words as ruled (R98, R102)', () => {
    expect(WORDS.line('example.com')).toBe(
      'This page has the script for example.com and the steps to add it. It shows when Pulse sees the script on the site.',
    )
    expect(WORDS.limited).toBe('Pulse has looked as often as it can for now. Look now works again later.')
  })
})

describe('the pure parts', () => {
  it('newestCheck: the read, unless the page started a newer one', () => {
    const old = looked(60_000)
    expect(newestCheck(old, null)).toBe(old)
    expect(newestCheck(null, running)).toBe(running)
    expect(newestCheck({ status: 'none' }, running)).toBe(running)
    expect(newestCheck(old, running)).toBe(running)
    const caughtUp = { ...running, status: 'done' as const, finished_at: new Date(NOW + 9_000).toISOString() }
    expect(newestCheck(caughtUp, running)).toBe(caughtUp)
  })
  it('readCadence: a timer from the start (SWR asks before the first answer), none once the answer is final', () => {
    expect(readCadence(undefined)).toBe(READ_EVERY_MS)
    expect(readCadence({ status: 'ok', page: page() })).toBe(READ_EVERY_MS)
    expect(readCadence({ status: 'ok', page: page({ installed: true }) })).toBe(0)
    for (const status of ['gone', 'not_found', 'paused'] as const) expect(readCadence({ status } as InstallPageResult), status).toBe(0)
  })
  it('wantsArrivalLook: none running, none in the last two minutes, no first visit', () => {
    expect(wantsArrivalLook(page({ check: null }), NOW)).toBe(true)
    expect(wantsArrivalLook(page({ check: { status: 'none' } }), NOW)).toBe(true)
    expect(wantsArrivalLook(page({ check: looked(3 * 60_000) }), NOW)).toBe(true)
    expect(wantsArrivalLook(page({ check: looked(60_000) }), NOW)).toBe(false)
    expect(wantsArrivalLook(page({ check: running }), NOW)).toBe(false)
    expect(wantsArrivalLook(page({ installed: true, check: null }), NOW)).toBe(false)
  })
})
