/**
 * A range the server is still preparing (lib/api/rangePreparing.ts): a new site's longer range in its first minutes
 * answers 503 with `Retry-After: 15` and `{"code": "range_preparing"}`. The client keeps the wait it names, and every
 * dashboard read asks again after it for as long as the server says so (lib/swr/config.ts), never capped like an error,
 * one ask per read at a time (lib/swr/__tests__/range-preparing-one-loop.behavior.test.tsx drives it through SWR).
 * Fetch is stubbed: no request leaves the test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }))
vi.mock('@ciphera-net/facet', () => ({
  authMessageFromStatus: (status: number) => `Error ${status}`,
  AUTH_ERROR_MESSAGES: { NETWORK: 'Network error, please try again.' },
  toast,
}))

const client = await import('../client')
const { isRangePreparing, rangePreparingRetryMs, RANGE_PREPARING_RETRY_SECONDS } = await import('../rangePreparing')
const { dashboardSWRConfig } = await import('@/lib/swr/config')

const PREPARING_BODY = { error: 'This range is still being prepared. Try again in a moment.', code: 'range_preparing' }
const preparing = (retryAfter?: number) =>
  new client.ApiError('Service unavailable', 503, { ...PREPARING_BODY, ...(retryAfter === undefined ? {} : { retryAfter }) })

let realFetch: typeof fetch
let n = 0
/** Each test reads its own address, so the client's 2 s dedupe never hands one test another's answer. */
const endpoint = () => `/sites/00000000-0000-4000-8000-0000000000${10 + (n++ % 80)}/dashboard?period=12m&t=${n}`

beforeEach(() => {
  client.markTeamResolved()
  realFetch = global.fetch
  toast.error.mockReset()
})
afterEach(() => {
  global.fetch = realFetch
  vi.useRealTimers()
})

describe('isRangePreparing', () => {
  it('is the 503 with the code range_preparing, and nothing else', () => {
    expect(isRangePreparing(preparing())).toBe(true)
    expect(isRangePreparing({ status: 503, data: { code: 'range_preparing' } })).toBe(true)
    // The other 503s (ClickHouse busy, imported history) and the old 422 are not it.
    expect(isRangePreparing({ status: 503, data: { error: 'Analytics are temporarily unavailable. Try again in a moment.' } })).toBe(false)
    expect(isRangePreparing({ status: 422, data: { code: 'range_preparing' } })).toBe(false)
    expect(isRangePreparing(new Error('boom'))).toBe(false)
    expect(isRangePreparing(undefined)).toBe(false)
    expect(isRangePreparing(null)).toBe(false)
  })
})

describe('rangePreparingRetryMs', () => {
  it("waits the answer's Retry-After, and 15 s when it names none or nonsense", () => {
    expect(rangePreparingRetryMs(preparing(20))).toBe(20_000)
    expect(rangePreparingRetryMs(preparing())).toBe(15_000)
    expect(RANGE_PREPARING_RETRY_SECONDS).toBe(15)
    for (const bad of [Number.NaN, 0, -5, Number.POSITIVE_INFINITY]) expect(rangePreparingRetryMs(preparing(bad))).toBe(15_000)
    expect(rangePreparingRetryMs({ status: 503, data: { code: 'range_preparing', retryAfter: '20' } })).toBe(15_000)
  })
})

describe('the API client', () => {
  it("keeps a 503's Retry-After and its code beside the error", async () => {
    global.fetch = vi.fn(async () =>
      new Response(JSON.stringify(PREPARING_BODY), { status: 503, headers: { 'Content-Type': 'application/json', 'Retry-After': '20' } }),
    ) as unknown as typeof fetch
    const failure = await client.default(endpoint()).catch((err: unknown) => err)
    expect(failure).toBeInstanceOf(client.ApiError)
    expect((failure as InstanceType<typeof client.ApiError>).status).toBe(503)
    expect((failure as InstanceType<typeof client.ApiError>).data).toEqual({ ...PREPARING_BODY, retryAfter: 20 })
    expect(isRangePreparing(failure)).toBe(true)
    expect(rangePreparingRetryMs(failure)).toBe(20_000)
  })

  it('names no wait where the header cannot be read (an API on another origin that does not expose it)', async () => {
    global.fetch = vi.fn(async () => new Response(JSON.stringify(PREPARING_BODY), { status: 503 })) as unknown as typeof fetch
    const failure = await client.default(endpoint()).catch((err: unknown) => err)
    expect((failure as InstanceType<typeof client.ApiError>).data).toEqual(PREPARING_BODY)
    expect(rangePreparingRetryMs(failure)).toBe(15_000)
  })
})

describe('the dashboard reads ask again while the range is prepared', () => {
  // What SWR hands onErrorRetry: the read's key, its config (which carries its cache), and the options of the ask that
  // failed, `dedupe: true` included ("when retrying, deduplication is always enabled").
  const retry = (error: unknown, retryCount: number, key = 'key', config: unknown = {}) => {
    const revalidate = vi.fn()
    dashboardSWRConfig.onErrorRetry(error, key, config, revalidate, { retryCount, dedupe: true })
    return revalidate
  }

  it("asks again after Retry-After, for as long as the server says so, with no toast", () => {
    vi.useFakeTimers()
    const revalidate = retry(preparing(20), 1)
    vi.advanceTimersByTime(19_999)
    expect(revalidate).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    // These asks are no tries: a real failure after a long wait still has its three.
    expect(revalidate).toHaveBeenCalledWith({ retryCount: 0, dedupe: true })
    // Past the three tries an error gets, a range still being prepared is still asked again, 15 s apart by default.
    const later = retry(preparing(), 12)
    vi.advanceTimersByTime(15_000)
    expect(later).toHaveBeenCalledWith({ retryCount: 0, dedupe: true })
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('keeps SWR\'s dedupe on every ask, so an ask that comes due beside a request in flight joins it', () => {
    vi.useFakeTimers()
    // Even where the options it was handed carry none (an older SWR, a direct call).
    const revalidate = vi.fn()
    dashboardSWRConfig.onErrorRetry(preparing(), 'bare', {}, revalidate, { retryCount: 2 })
    vi.advanceTimersByTime(15_000)
    expect(revalidate).toHaveBeenCalledWith({ retryCount: 0, dedupe: true })
    const failed = retry({ status: 500 }, 1, 'other')
    vi.advanceTimersByTime(10_000)
    expect(failed).toHaveBeenCalledWith({ retryCount: 1, dedupe: true })
  })

  it('asks a read once for its latest answer: an older answer\'s ask is dropped, never made beside it', () => {
    vi.useFakeTimers()
    const cache = new Map()
    // The read's own loop scheduled an ask; five seconds later another revalidation (a return to the tab) met the
    // same answer.
    const first = retry(preparing(), 1, 'read-a', { cache })
    vi.advanceTimersByTime(5_000)
    const second = retry(preparing(), 1, 'read-a', { cache })
    vi.advanceTimersByTime(10_000)
    expect(first).not.toHaveBeenCalled()
    vi.advanceTimersByTime(5_000)
    expect(second).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(60_000)
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('keeps reads apart: another key, or the same key in another cache, has an ask of its own', () => {
    vi.useFakeTimers()
    const cache = new Map()
    const a = retry(preparing(), 1, 'read-a', { cache })
    const b = retry(preparing(), 1, 'read-b', { cache })
    const elsewhere = retry(preparing(), 1, 'read-a', { cache: new Map() })
    vi.advanceTimersByTime(15_000)
    for (const ask of [a, b, elsewhere]) expect(ask).toHaveBeenCalledTimes(1)
  })

  it('leaves any other failure to the rules it had: three tries, none for a rate limit or a refused session', () => {
    vi.useFakeTimers()
    const failed = retry({ status: 500 }, 3)
    vi.advanceTimersByTime(120_000)
    expect(failed).not.toHaveBeenCalled()
    const busy = retry({ status: 503, data: { error: 'Analytics are temporarily unavailable. Try again in a moment.' } }, 1)
    vi.advanceTimersByTime(10_000)
    expect(busy).toHaveBeenCalledTimes(1)
    const refused = retry({ status: 401 }, 0)
    vi.advanceTimersByTime(120_000)
    expect(refused).not.toHaveBeenCalled()
  })
})
