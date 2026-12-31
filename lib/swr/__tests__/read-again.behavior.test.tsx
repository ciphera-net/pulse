import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, waitFor, act } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { dashboardSWRConfig } from '../config'
import { useSiteSWR } from '../site-read'
import { STALE_AFTER } from '../read-again'

// A report left open is asked again when somebody comes back to it (lib/swr/read-again.ts). `swr` is the real one: the
// timer that skips a hidden page and stops at an error is what the rule is for.

let hidden = false
let online = true
const back = (type: 'visibilitychange' | 'focus' | 'pageshow' = 'visibilitychange') =>
  (type === 'visibilitychange' ? document : window).dispatchEvent(new Event(type))
/** Away for `ms`, then back, with everything a browser says in that moment. */
const away = async (ms: number, says: Array<'visibilitychange' | 'focus' | 'pageshow'> = ['visibilitychange', 'focus', 'pageshow']) => {
  hidden = true
  act(() => { back() })
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
  hidden = false
  act(() => { for (const type of says) back(type) })
  await act(async () => { await vi.advanceTimersByTimeAsync(100) })
}

let site = 0
const isolated = (children: React.ReactNode) => <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>

function probe(ask: () => Promise<unknown>, config: object = {}, options?: { once?: boolean }) {
  const id = `site-${++site}`
  return function Probe({ range = 'a' }: { range?: string | null }) {
    const { data, error } = useSiteSWR(id, 'member', (key) => (range ? ['probe', key, range] : null), ask, { ...dashboardSWRConfig, ...config }, options)
    return <p>{String(data ?? '-')} {error ? 'failed' : ''}</p>
  }
}
const failure = (status?: number) => Object.assign(new Error('no'), { status })

describe('a report left open', () => {
  beforeEach(() => {
    hidden = false
    online = true
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => (hidden ? 'hidden' : 'visible'))
    vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('is read again after a night, once, and keeps its figures until the new ones are there', async () => {
    let n = 0
    const later: Array<() => void> = []
    const ask = vi.fn(() => (++n === 1 ? Promise.resolve('evening') : new Promise((r) => { later.push(() => r('morning')) })))
    const Probe = probe(ask)
    // Three cards of one page that show the same read.
    const { container } = render(isolated(<><Probe /><Probe /><Probe /></>))
    await waitFor(() => expect(container.textContent).toContain('evening'))
    await away(9 * 3_600_000)
    expect(ask).toHaveBeenCalledTimes(2)
    expect(container.textContent).toBe('evening evening evening ')
    await act(async () => { later[0]() })
    await waitFor(() => expect(container.textContent).toBe('morning morning morning '))
  })

  it.each(['visibilitychange', 'focus', 'pageshow'] as const)('knows a return by %s alone', async (type) => {
    const ask = vi.fn(async () => 'x')
    const Probe = probe(ask)
    render(isolated(<Probe />))
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(1))
    await away(STALE_AFTER, [type])
    expect(ask).toHaveBeenCalledTimes(2)
  })

  it('is left alone while its answer is young, and while the page is hidden or offline', async () => {
    const ask = vi.fn(async () => 'x')
    const Probe = probe(ask)
    render(isolated(<Probe />))
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(1))
    await away(STALE_AFTER - 10_000)
    expect(ask).toHaveBeenCalledTimes(1)
    hidden = true
    await act(async () => { await vi.advanceTimersByTimeAsync(3_600_000); back(); back('focus'); await vi.advanceTimersByTimeAsync(100) })
    expect(ask).toHaveBeenCalledTimes(1)
    online = false
    await away(1_000)
    expect(ask).toHaveBeenCalledTimes(1)
    online = true
    await away(1_000)
    expect(ask).toHaveBeenCalledTimes(2)
  })

  it('counts five minutes from its last answer, whoever asked for it', async () => {
    const ask = vi.fn(async () => 'x')
    const Probe = probe(ask, { refreshInterval: 60_000 })
    render(isolated(<Probe />))
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(1))
    await act(async () => { await vi.advanceTimersByTimeAsync(4 * 60_000 + 500) })
    const visible = ask.mock.calls.length
    expect(visible).toBeGreaterThanOrEqual(5)
    await away(STALE_AFTER - 70_000)
    expect(ask).toHaveBeenCalledTimes(visible)
    await away(STALE_AFTER)
    expect(ask).toHaveBeenCalledTimes(visible + 1)
  })

  it('asks at once for a read that had failed for good, whose timer SWR has stopped', async () => {
    let down = true
    const ask = vi.fn(async () => { if (down) throw failure(503); return 'back' })
    const Probe = probe(ask, { refreshInterval: 60_000 })
    const { container } = render(isolated(<Probe />))
    await act(async () => { await vi.advanceTimersByTimeAsync(40_000) }) // the first try and two more
    expect(ask).toHaveBeenCalledTimes(3)
    await act(async () => { await vi.advanceTimersByTimeAsync(30 * 60_000) })
    expect(ask).toHaveBeenCalledTimes(3)
    down = false
    await away(1_000)
    expect(ask).toHaveBeenCalledTimes(4)
    await waitFor(() => expect(container.textContent).toBe('back '))
  })

  it('does not press for what the server refuses, nor beside a range it still prepares', async () => {
    for (const error of [failure(403), failure(422), failure(429), Object.assign(failure(503), { data: { code: 'range_preparing' } })]) {
      const ask = vi.fn(async () => { throw error })
      const Probe = probe(ask, { onErrorRetry: () => undefined })
      const { unmount } = render(isolated(<Probe />))
      await waitFor(() => expect(ask).toHaveBeenCalledTimes(1))
      await away(STALE_AFTER - 10_000)
      expect(ask).toHaveBeenCalledTimes(1)
      await away(STALE_AFTER)
      expect(ask).toHaveBeenCalledTimes(2)
      unmount()
    }
  })

  it('asks for what the page shows now, not for the days it has left', async () => {
    const asked: string[] = []
    const id = `site-${++site}`
    function Probe({ range }: { range: string | null }) {
      useSiteSWR(id, 'member', (key) => (range ? ['probe', key, range] : null), async () => { asked.push(range as string); return range }, dashboardSWRConfig)
      return null
    }
    const { rerender } = render(isolated(<Probe range="yesterday" />))
    await waitFor(() => expect(asked).toEqual(['yesterday']))
    hidden = true
    await act(async () => { await vi.advanceTimersByTimeAsync(9 * 3_600_000) })
    hidden = false
    // The return and the new day in one moment, as useSiteDay makes them.
    act(() => { back() })
    rerender(isolated(<Probe range="today" />))
    await act(async () => { await vi.advanceTimersByTimeAsync(100) })
    expect(asked).toEqual(['yesterday', 'today'])
    rerender(isolated(<Probe range={null} />))
    await away(9 * 3_600_000)
    expect(asked).toEqual(['yesterday', 'today'])
  })

  it('leaves a read alone that is asked once, and one with a focus rule of its own', async () => {
    const once = vi.fn(async () => 'x')
    const Once = probe(once, {}, { once: true })
    const own = vi.fn(async () => 'x')
    const Own = probe(own, { revalidateOnFocus: true, focusThrottleInterval: 30_000 })
    render(isolated(<><Once /><Own /></>))
    await waitFor(() => expect(own).toHaveBeenCalledTimes(1))
    await away(9 * 3_600_000)
    expect(once).toHaveBeenCalledTimes(1)
    expect(own).toHaveBeenCalledTimes(2)
  })
})
