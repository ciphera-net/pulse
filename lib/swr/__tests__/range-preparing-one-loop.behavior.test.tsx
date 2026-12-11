import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, act } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { useDashboard } from '@/lib/swr/dashboard'
import type { DashboardData } from '@/lib/api/stats'

/**
 * A read the server is still preparing (lib/api/rangePreparing.ts) is asked again after each answer's Retry-After
 * (lib/swr/config.ts), through the REAL, installed `swr` package: one loop per read, and one request in flight at a
 * time, whatever else revalidates the read meanwhile.
 *
 * Every request here is answered range_preparing one second after it leaves, with Retry-After: 15. Two triggers meet
 * that answer: the loop's own scheduled ask, and a return to the tab (useDashboard revalidates on focus, at most once
 * per 30 s). Before the fix each ask dropped SWR's `dedupe`, and every revalidation that met the answer scheduled an
 * ask of its own: a return to the tab started a second loop beside the first, and an ask that came due while another
 * request was in flight sent a second request beside it.
 */

const preparing = () =>
  Object.assign(new Error('Service unavailable'), {
    status: 503,
    data: { error: 'This range is still being prepared. Try again in a moment.', code: 'range_preparing', retryAfter: 15 },
  })

let t0 = 0
let inFlight = 0
let maxInFlight = 0
/** When each request left, in seconds after the page mounted. */
let starts: number[] = []

const getDashboard = vi.fn(
  () =>
    new Promise<DashboardData>((_, reject) => {
      starts.push((Date.now() - t0) / 1000)
      inFlight++
      maxInFlight = Math.max(maxInFlight, inFlight)
      setTimeout(() => {
        inFlight--
        reject(preparing())
      }, 1000)
    }),
)
vi.mock('@/lib/api/stats', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/stats')>()),
  getDashboard: () => getDashboard(),
}))

function Probe() {
  // A new site's last 12 months: a dated, non-live read, which revalidates on focus.
  const { error } = useDashboard('site-1', '2025-12-12', '2026-12-11', 'day', undefined, '12m')
  return <div data-testid="probe">{error ? 'preparing' : 'loading'}</div>
}

// A fresh cache per render, so one test's read never serves another's.
const isolated = (children: React.ReactNode) => <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>

/** Moves the clock to `seconds` after the mount, letting every timer and answer due before then run. */
async function at(seconds: number) {
  const ms = t0 + seconds * 1000 - Date.now()
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

/** A return to the tab: SWR revalidates every mounted read that asks for it (its `initFocus`). */
function returnToTab() {
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
}

describe('a read the server is preparing is asked by one loop (real swr)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-11T09:00:00Z'))
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    getDashboard.mockClear()
    starts = []
    inFlight = 0
    maxInFlight = 0
    t0 = Date.now()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('asks again Retry-After after each answer, while the server says the range is being prepared', async () => {
    render(isolated(<Probe />))
    await at(70)
    // Asked at mount, then 15 s after each answer (each answer comes 1 s after its request).
    expect(starts).toEqual([0, 16, 32, 48, 64])
    expect(maxInFlight).toBe(1)
  })

  it('a return to the tab while nothing is in flight starts no second loop: the read is asked after its latest answer', async () => {
    render(isolated(<Probe />))
    // Answers at 1, 17 and 33 s; the loop's next ask is due at 48 s.
    await at(40)
    returnToTab()
    await at(100)
    // The return asks at 40 s and is answered at 41 s: the read is asked again 15 s later, at 56 s, and the ask the
    // loop had scheduled for 48 s is not made. Two triggers, one loop.
    expect(starts).toEqual([0, 16, 32, 40, 56, 72, 88])
    expect(maxInFlight).toBe(1)
  })

  it('an ask that comes due while another request is in flight joins it, and the two go on as one', async () => {
    render(isolated(<Probe />))
    // The loop's next ask is due at 48 s. Half a second before it, the reader comes back to the tab: that request is
    // in flight until 48.5 s.
    await at(47.5)
    returnToTab()
    await at(100)
    // The 48 s ask sends nothing of its own: it takes the answer of the request in flight. That answer schedules the
    // one next ask, at 63.5 s.
    expect(starts).toEqual([0, 16, 32, 47.5, 63.5, 79.5, 95.5])
    expect(maxInFlight).toBe(1)
  })
})
