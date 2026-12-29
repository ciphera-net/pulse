import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, act, fireEvent, screen } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { RANGE_PREPARING_WAIT_MS } from '@/lib/api/rangePreparing'
import { dashboardSWRConfig } from '../config'
import { useSiteSWR } from '../site-read'

// A long range the server has not ready yet (lib/swr/range-wait.ts), through the real `swr`: a page sees a read on its
// way and never a failure, asked again when the answer says, until there is data or ten minutes have passed.

const preparing = (retryAfter = 2) =>
  Object.assign(new Error('Service unavailable'), { status: 503, data: { error: 'This range is still being prepared. Try again in a moment.', code: 'range_preparing', retryAfter } })
const failure = (status: number) => Object.assign(new Error('no'), { status, data: { error: 'Something else.' } })

let site = 0
function show(ask: () => Promise<unknown>, options?: { saysTheWait?: boolean }) {
  const id = `wait-${++site}`
  function Probe() {
    const { data, error, isLoading } = useSiteSWR(id, 'member', (key) => ['probe', key], ask, dashboardSWRConfig, options)
    const why = (error as { data?: { error?: string } } | undefined)?.data?.error
    return <p>{[isLoading && 'loading', data !== undefined && `data ${String(data)}`, error && `failed: ${why}`].filter(Boolean).join(', ') || 'nothing'}</p>
  }
  return render(<SWRConfig value={{ provider: () => new Map() }}><Probe /></SWRConfig>).container
}
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

describe('a range the server is still preparing', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('reads as loading, is asked again when the answer says, and then fills in', async () => {
    let ready = false
    const ask = vi.fn(async () => { if (!ready) throw preparing(2); return 7 })
    const page = show(ask)
    expect(page.textContent).toBe('loading')
    await pass(0)
    expect(page.textContent).toBe('loading')
    expect(ask).toHaveBeenCalledTimes(1)
    await pass(1900)
    expect(ask).toHaveBeenCalledTimes(1)
    await pass(200)
    expect(ask).toHaveBeenCalledTimes(2)
    ready = true
    await pass(2000)
    expect(page.textContent).toBe('data 7')
    expect(ask).toHaveBeenCalledTimes(3)
    // Nothing is left asking.
    await pass(60_000)
    expect(ask).toHaveBeenCalledTimes(3)
  })

  it('is a failure with its own reason after ten minutes, and is not asked again by itself', async () => {
    const ask = vi.fn(async () => { throw preparing(15) })
    const page = show(ask)
    await pass(RANGE_PREPARING_WAIT_MS - 1000)
    expect(page.textContent).toBe('loading')
    await pass(16_000)
    expect(page.textContent).toBe('failed: This range is still being prepared. Try again in a moment.')
    const asked = ask.mock.calls.length
    await pass(RANGE_PREPARING_WAIT_MS)
    expect(ask).toHaveBeenCalledTimes(asked)
    expect(page.textContent).toContain('failed')
  })

  it('counts the ten minutes from the last other answer', async () => {
    let answer: () => unknown = () => { throw preparing(15) }
    const ask = vi.fn(async () => answer())
    const page = show(ask)
    await pass(RANGE_PREPARING_WAIT_MS - 20_000)
    // A failure of another kind shows as one, and is asked again as ever (5 s later).
    answer = () => { throw failure(500) }
    await pass(15_000)
    expect(page.textContent).toBe('failed: Something else.')
    answer = () => { throw preparing(15) }
    await pass(RANGE_PREPARING_WAIT_MS / 2)
    expect(page.textContent).toBe('loading')
  })

  it('keeps the figures on the page when a later answer says so', async () => {
    let answer: () => unknown = () => 7
    const ask = vi.fn(async () => answer())
    const id = `wait-${++site}`
    function Probe() {
      const { data, error, isLoading, mutate } = useSiteSWR(id, 'member', (key) => ['probe', key], ask, dashboardSWRConfig)
      return <button type="button" onClick={() => { void mutate() }}>{`${String(data)} ${error ? 'failed' : ''} ${isLoading ? 'loading' : ''}`.trim()}</button>
    }
    const { container } = render(<SWRConfig value={{ provider: () => new Map() }}><Probe /></SWRConfig>)
    await pass(0)
    expect(container.textContent).toBe('7')
    answer = () => { throw preparing(2) }
    // Read again by hand, as a page's own "Refresh" does.
    fireEvent.click(screen.getByRole('button'))
    await pass(0)
    expect(ask).toHaveBeenCalledTimes(2)
    expect(container.textContent).toBe('7')
    answer = () => 8
    await pass(2100)
    expect(container.textContent).toBe('8')
  })

  it('leaves the answer as it is for a page that says what it waits for', async () => {
    const ask = vi.fn(async () => { throw preparing(15) })
    const page = show(ask, { saysTheWait: true })
    await pass(0)
    expect(page.textContent).toBe('failed: This range is still being prepared. Try again in a moment.')
    // It stops by its own clock (lib/swr/dashboard-range-wait.ts); this one never turns its answer into another.
    await pass(RANGE_PREPARING_WAIT_MS + 60_000)
    expect(ask.mock.calls.length).toBeGreaterThan(40)
  })
})
