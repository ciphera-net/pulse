import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ARRIVAL_LIMIT_MS, arrivingByRise, canRise, dashboardArrived, riseToDashboard } from '@/lib/dashboard-rise'
import { pageWrapperClass } from '@/components/dashboard/DashboardShell'

// The rise (R55, lib/dashboard-rise.ts): a view transition across the move from the setup screen to the dashboard.
// jsdom has no view transitions, so the browser's part is a stand-in that runs the update and settles `finished`
// when it is done, as a browser does.

// The DOM's own type wants a whole ViewTransition; the stand-in has what the rise reads.
const doc = document as unknown as { startViewTransition?: unknown }
const PEEK = { top: 690, left: 184, width: 1072 }

function fakeTransitions() {
  const updates: Array<Promise<void>> = []
  doc.startViewTransition = (update: () => Promise<void> | void) => {
    const done = Promise.resolve().then(update)
    updates.push(done as Promise<void>)
    return { finished: done.then(() => undefined) }
  }
  return updates
}

function lessMotion(on: boolean) {
  window.matchMedia = ((q: string) => ({ matches: on && q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
}

beforeEach(() => {
  lessMotion(false)
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
})
afterEach(() => {
  delete doc.startViewTransition
  vi.useRealTimers()
})

describe('canRise', () => {
  it('needs view transitions', () => {
    expect(canRise()).toBe(false)
    fakeTransitions()
    expect(canRise()).toBe(true)
  })
  it('never for a person who asked for less motion', () => {
    fakeTransitions()
    lessMotion(true)
    expect(canRise()).toBe(false)
  })
})

describe('riseToDashboard', () => {
  it('is a plain move without view transitions, with less motion, or with no peek on screen', async () => {
    const go = vi.fn()
    await riseToDashboard(go, PEEK)
    fakeTransitions()
    lessMotion(true)
    await riseToDashboard(go, PEEK)
    lessMotion(false)
    await riseToDashboard(go, null)
    await riseToDashboard(go, { top: 0, left: 0, width: 0 })
    expect(go).toHaveBeenCalledTimes(4)
    expect(document.documentElement.hasAttribute('data-dashboard-rise')).toBe(false)
  })

  it('🔴 moves inside the transition and waits for the dashboard to draw before the browser takes its picture', async () => {
    fakeTransitions()
    const order: string[] = []
    const done = riseToDashboard(() => order.push('moved'), PEEK)
    await Promise.resolve()
    await Promise.resolve()
    // The peek's place is handed to the stylesheet, and the dashboard's frame is told it arrives by the rise.
    const root = document.documentElement
    expect(root.hasAttribute('data-dashboard-rise')).toBe(true)
    expect(root.style.getPropertyValue('--rise-x')).toBe('184px')
    expect(root.style.getPropertyValue('--rise-y')).toBe('690px')
    expect(Number(root.style.getPropertyValue('--rise-scale'))).toBeCloseTo(1072 / 1440, 5)
    expect(arrivingByRise()).toBe(true)
    expect(order).toEqual(['moved'])
    let finished = false
    void done.then(() => (finished = true))
    await Promise.resolve()
    expect(finished).toBe(false)
    dashboardArrived()
    await done
    // Everything it set is taken away again.
    expect(root.hasAttribute('data-dashboard-rise')).toBe(false)
    expect(root.style.getPropertyValue('--rise-x')).toBe('')
    expect(root.style.getPropertyValue('--rise-scale')).toBe('')
    expect(arrivingByRise()).toBe(false)
  })

  it('goes on after its time limit when the dashboard never says it has drawn', async () => {
    vi.useFakeTimers()
    fakeTransitions()
    const go = vi.fn()
    const done = riseToDashboard(go, PEEK)
    await vi.advanceTimersByTimeAsync(ARRIVAL_LIMIT_MS - 1)
    expect(arrivingByRise()).toBe(true)
    await vi.advanceTimersByTimeAsync(1)
    await done
    expect(go).toHaveBeenCalledTimes(1)
    expect(arrivingByRise()).toBe(false)
  })

  it('cleans up after a transition the browser skips', async () => {
    doc.startViewTransition = (update: () => void) => {
      update()
      return { finished: Promise.reject(new Error('skipped')) }
    }
    const go = vi.fn()
    await riseToDashboard(go, PEEK)
    expect(go).toHaveBeenCalledTimes(1)
    expect(document.documentElement.hasAttribute('data-dashboard-rise')).toBe(false)
    expect(arrivingByRise()).toBe(false)
  })

  it('a dashboard drawn with no rise waiting changes nothing', () => {
    expect(() => dashboardArrived()).not.toThrow()
    expect(arrivingByRise()).toBe(false)
  })
})

describe('the dashboard frame\'s entrance', () => {
  it('is left out once for a page that arrives by the rise, and kept otherwise', () => {
    expect(pageWrapperClass(true)).toBe('pt-4')
    expect(pageWrapperClass(false)).toBe('animate-in fade-in slide-in-from-bottom-4 pt-4')
  })
})
