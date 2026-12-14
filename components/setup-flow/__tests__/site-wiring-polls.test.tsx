import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import { SWRConfig } from 'swr'
import type { ReactNode } from 'react'
import type { InstallStatusResponse, Site } from '@/lib/api/sites'
import type { InstallCheckState } from '@/lib/api/install-check'
import type { DataWindow } from '@/lib/view/view'

// The setup screen's two reads while its "Looks again in N s" countdown runs (10-12-2026). The countdown sets state
// once a second, so the screen renders once a second. SWR restarts a read's polling timer whenever its
// `refreshInterval` changes, and both reads the screen watches passed one written inline, a new function on every
// render: the install status's 4-second wait and a running look's 2-second wait started over every second and never
// ended. The screen read the status once and then waited for a first visit it never saw. This drives the REAL swr,
// the REAL useFlowSite and its countdown, against mocked endpoints, on fake timers, one second (one render) at a time,
// as a browser renders each tick.
const server = vi.hoisted(() => ({
  status: 'never_installed',
  statusReads: 0,
  check: { status: 'none' } as InstallCheckState,
  checkReads: 0,
  checkStarts: 0,
  // What a started look answers: pulse-backend answers `running` and finishes in the background.
  startsAs: { status: 'done', passed: false } as InstallCheckState,
  // Past the site's limit (R294): a start is refused with this many seconds to wait, or null.
  limitFor: null as number | null,
  // The dashboard's data window (R295): none until the first visit is stored.
  window: null as DataWindow | null,
  windowReads: 0,
}))

const search = new URLSearchParams()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => search,
  usePathname: () => '/sites/s1',
}))
vi.mock('@/lib/auth/permissions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth/permissions')>()),
  useCan: (p: string) => p === 'sites.edit',
}))
vi.mock('@/lib/swr/sites', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/swr/sites')>()),
  useSitesCache: () => ({ addSite: vi.fn() }),
}))
vi.mock('@/lib/welcomeAnalytics', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/welcomeAnalytics')>()),
  noteInstallStatus: vi.fn(),
  trackWelcomePlatformPicked: vi.fn(),
}))
vi.mock('@/lib/api/sites', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/sites')>()),
  getInstallStatus: async (): Promise<InstallStatusResponse> => {
    server.statusReads += 1
    return { install_status: server.status as InstallStatusResponse['install_status'], first_event_at: null, last_event_at: null }
  },
  detectFramework: async () => ({ framework: null }),
  setSiteFramework: async () => ({ detected_framework: null }),
  verifySite: async () => undefined,
}))
vi.mock('@/lib/api/install-check', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/install-check')>()
  return {
    ...actual,
    getInstallCheck: async () => {
      server.checkReads += 1
      return server.check
    },
    startInstallCheck: async () => {
      server.checkStarts += 1
      if (server.limitFor !== null) throw new actual.InstallCheckLimitError(server.limitFor)
      server.check = server.startsAs
      return server.check
    },
  }
})
vi.mock('@/lib/api/dataWindow', () => ({
  getDataWindow: async () => {
    server.windowReads += 1
    return { surfaces: { dashboard: server.window } }
  },
}))
vi.mock('@/lib/api/page-preview', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/page-preview')>()),
  getPagePreview: async () => ({
    screenshot: 'data:image/webp;base64,AAAA',
    width: 1280,
    height: 620,
    strategy: 'desktop',
    checked_at: '2026-12-10T12:00:00Z',
  }),
}))

import { useFlowSite } from '../site-wiring'

const SITE = { id: 'poll-site', domain: 'example.com', name: 'example.com', site_key: null, detected_framework: null } as unknown as Site

function Screen() {
  const { flow, lookFailed } = useFlowSite(SITE, { defaultRoute: 'self', onSiteChanged: () => {} })
  return (
    <>
      <p data-testid="state">{flow.live ? 'live' : 'waiting'}</p>
      <p data-testid="next">{flow.nextLook ?? ''}</p>
      <p data-testid="check">{flow.check?.status ?? ''}</p>
      <p data-testid="limit">{flow.limit ?? ''}</p>
      <p data-testid="failed">{lookFailed ? 'failed' : ''}</p>
    </>
  )
}

const isolated = (children: ReactNode) => <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>

async function wait(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

// One second at a time: each step is one countdown tick and the render it causes.
async function seconds(n: number) {
  for (let s = 0; s < n; s += 1) await wait(1000)
}

const shown = (id: string) => document.querySelector(`[data-testid="${id}"]`)?.textContent

beforeEach(() => {
  vi.useFakeTimers()
  server.status = 'never_installed'
  server.statusReads = 0
  server.check = { status: 'none' }
  server.checkReads = 0
  server.checkStarts = 0
  server.startsAs = { status: 'done', passed: false }
  server.limitFor = null
  server.window = null
  server.windowReads = 0
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('the setup screen keeps reading while its countdown runs', () => {
  it('reads the install status every 4 s while the countdown renders the screen every second', async () => {
    const { unmount } = render(isolated(<Screen />))
    await wait(0)
    expect(server.statusReads).toBe(1)
    expect(shown('next')).toBe('60')

    await seconds(25)
    // The countdown ran the whole time...
    expect(shown('next')).toBe('35')
    // ...and the status was read again at 4, 8, 12, 16, 20 and 24 s.
    expect(server.statusReads).toBe(7)
    unmount()
  })

  // R295: the status turns `active` at the first visit's stamp, which the server writes before the visit is stored.
  it('says the first visit is in once the dashboard\'s window shows it, not at the stamp', async () => {
    const { unmount } = render(isolated(<Screen />))
    await wait(0)
    await seconds(10)
    expect(shown('state')).toBe('waiting')

    // The stamp lands at 10 s and the next status read, at 12 s, sees it. The visit is not stored yet.
    server.status = 'active'
    await seconds(2)
    expect(shown('state')).toBe('waiting')
    // The window is asked for again every 3 s meanwhile (its own read refreshes every five minutes).
    const asked = server.windowReads
    await seconds(6)
    expect(server.windowReads - asked).toBe(2)
    expect(shown('state')).toBe('waiting')

    // The visit is stored: the next answer shows it, and the screen says so.
    server.window = { from: '2026-12-12', through: '2026-12-12', from_reason: 'first_data' }
    await seconds(3)
    expect(shown('state')).toBe('live')
    // Nothing is watched any more: no countdown, and the window is not asked for again.
    expect(shown('next')).toBe('')
    const after = server.windowReads
    await seconds(30)
    expect(server.windowReads).toBe(after)
    unmount()
  })

  it('says the first visit is in at the status read for a site with imported history, as before', async () => {
    server.window = { from: '2025-01-01', through: '2026-12-12', from_reason: 'from_import' }
    const { unmount } = render(isolated(<Screen />))
    await wait(0)
    await seconds(10)
    expect(shown('state')).toBe('waiting')
    server.status = 'active'
    await seconds(2)
    expect(shown('state')).toBe('live')
    unmount()
  })

  // R294: a site starts at most 30 checks an hour; past it the start is refused with the time to wait.
  it('reads a look past the limit as a wait: no failure, the latest look kept, no look until the limit ends', async () => {
    server.check = { status: 'done', passed: false, finished_at: '2026-12-12T12:00:00Z' }
    server.limitFor = 600
    const { unmount } = render(isolated(<Screen />))
    await wait(0)
    // The look on arrival was refused for the limit.
    expect(server.checkStarts).toBe(1)
    expect(shown('failed')).toBe('')
    expect(shown('limit')).toBe('600')
    expect(shown('check')).toBe('done')
    expect(shown('next')).toBe('')

    await seconds(120)
    expect(server.checkStarts).toBe(1)
    expect(shown('limit')).toBe('480')

    // The limit ends: the line goes, and the looks by themselves go on.
    server.limitFor = null
    await seconds(480)
    expect(shown('limit')).toBe('')
    await seconds(60)
    expect(server.checkStarts).toBeGreaterThan(1)
    expect(shown('failed')).toBe('')
    unmount()
  })

  it('follows a running look every 2 s while the countdown runs, to its result', async () => {
    server.startsAs = { status: 'running', started_at: '2026-12-10T12:00:00Z' }
    const { unmount } = render(isolated(<Screen />))
    await wait(0)
    // One read on arrival, though the check's read and its poll are two hooks on one key.
    expect(server.checkReads).toBe(1)
    expect(server.checkStarts).toBe(1)
    expect(shown('check')).toBe('running')

    const before = server.checkReads
    await seconds(6)
    // Read at 2, 4 and 6 s, while the countdown kept counting underneath.
    expect(server.checkReads - before).toBe(3)

    server.check = {
      status: 'done',
      passed: true,
      steps: [
        { key: 'page', state: 'pass' },
        { key: 'tag', state: 'pass' },
        { key: 'script', state: 'pass' },
        { key: 'visit', state: 'pass' },
      ],
    } as InstallCheckState
    await seconds(2)
    expect(shown('check')).toBe('done')

    // A finished look is not read again.
    const after = server.checkReads
    await seconds(10)
    expect(server.checkReads).toBe(after)
    unmount()
  })

  it('follows a look that was already running when the screen opened', async () => {
    server.check = { status: 'running', started_at: '2026-12-10T12:00:00Z' }
    const { unmount } = render(isolated(<Screen />))
    await wait(0)
    expect(shown('check')).toBe('running')
    // The running look is the screen's look: it starts no second one.
    expect(server.checkStarts).toBe(0)

    const before = server.checkReads
    await seconds(4)
    expect(server.checkReads - before).toBe(2)
    unmount()
  })
})
