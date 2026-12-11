import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import { SWRConfig } from 'swr'
import type { ReactNode } from 'react'
import type { InstallStatusResponse, Site } from '@/lib/api/sites'
import type { InstallCheckState } from '@/lib/api/install-check'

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
vi.mock('@/lib/api/install-check', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/install-check')>()),
  getInstallCheck: async () => {
    server.checkReads += 1
    return server.check
  },
  startInstallCheck: async () => {
    server.checkStarts += 1
    server.check = server.startsAs
    return server.check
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
  const { flow } = useFlowSite(SITE, { defaultRoute: 'self', onSiteChanged: () => {} })
  return (
    <>
      <p data-testid="state">{flow.live ? 'live' : 'waiting'}</p>
      <p data-testid="next">{flow.nextLook ?? ''}</p>
      <p data-testid="check">{flow.check?.status ?? ''}</p>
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

  it('moves on at the first status read that sees the first visit', async () => {
    const { unmount } = render(isolated(<Screen />))
    await wait(0)
    await seconds(10)
    expect(shown('state')).toBe('waiting')

    // The first visit lands at 10 s; the next read is at 12 s.
    server.status = 'active'
    await seconds(2)
    expect(shown('state')).toBe('live')
    // Nothing is watched any more: no countdown.
    expect(shown('next')).toBe('')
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
