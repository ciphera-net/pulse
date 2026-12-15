/**
 * A refusal is final (ask 35, owner's ruling 15-12-2026): a 4xx means the request itself cannot succeed, so a
 * dashboard read that meets one is asked once (lib/swr/config.ts onErrorRetry): one request, one toast, where a
 * refused range used to be asked three times and raise "Failed to load dashboard analytics" three times. 408 and 425
 * are the 4xx a retry can pass; a rate limit (429) keeps its own toast; a temporary failure keeps its three tries.
 * No request is made: onErrorRetry is called as SWR calls it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }))
vi.mock('@ciphera-net/facet', () => ({ toast }))

const { dashboardSWRConfig, isFinalRefusal } = await import('@/lib/swr/config')

const BUSY = 'Analytics are temporarily unavailable. Try again in a moment.'

/** What SWR hands onErrorRetry: the read's key, its config, a revalidator and the options of the ask that failed. */
const retry = (error: unknown, retryCount = 0) => {
  const revalidate = vi.fn()
  dashboardSWRConfig.onErrorRetry(error, 'key', {}, revalidate, { retryCount, dedupe: true })
  return revalidate
}

beforeEach(() => {
  vi.useFakeTimers()
  toast.error.mockReset()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('isFinalRefusal', () => {
  it('is every 4xx a retry cannot change', () => {
    for (const status of [400, 401, 403, 404, 409, 410, 413, 422, 429, 451, 499]) expect(isFinalRefusal(status)).toBe(true)
  })

  it('is not 408 or 425, which a retry can pass, nor any status outside 4xx', () => {
    for (const status of [408, 425, 0, 200, 304, 399, 500, 502, 503, 504]) expect(isFinalRefusal(status)).toBe(false)
  })

  it('is not a status it cannot read', () => {
    for (const status of [undefined, null, '422', Number.NaN]) expect(isFinalRefusal(status)).toBe(false)
  })
})

describe('a dashboard read that meets a refusal is asked once', () => {
  it('asks no more after a refused range, a missing site or a refused session, and raises no toast of its own', () => {
    for (const status of [422, 404, 401, 403, 400]) {
      const revalidate = retry({ status, data: { error: 'refused' } })
      vi.advanceTimersByTime(120_000)
      expect(revalidate).not.toHaveBeenCalled()
    }
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('asks again after a 408 or a 425, which a retry can pass', () => {
    for (const status of [408, 425]) {
      const revalidate = retry({ status })
      vi.advanceTimersByTime(4_999)
      expect(revalidate).not.toHaveBeenCalled()
      vi.advanceTimersByTime(1)
      expect(revalidate).toHaveBeenCalledWith({ retryCount: 0, dedupe: true })
    }
  })

  it('keeps three tries for a temporary failure, 5, 10 and 20 s apart, and stops after them', () => {
    const first = retry({ status: 503, data: { error: BUSY } }, 0)
    vi.advanceTimersByTime(4_999)
    expect(first).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(first).toHaveBeenCalledTimes(1)
    const second = retry({ status: 500 }, 1)
    vi.advanceTimersByTime(10_000)
    expect(second).toHaveBeenCalledTimes(1)
    const third = retry({ status: 502 }, 2)
    vi.advanceTimersByTime(20_000)
    expect(third).toHaveBeenCalledTimes(1)
    const fourth = retry({ status: 500 }, 3)
    vi.advanceTimersByTime(120_000)
    expect(fourth).not.toHaveBeenCalled()
  })

  it('treats a failure with no status (the network) as temporary', () => {
    const revalidate = retry(new TypeError('Failed to fetch'))
    vi.advanceTimersByTime(5_000)
    expect(revalidate).toHaveBeenCalledTimes(1)
  })

  it('answers a rate limit with its own toast and no retry', () => {
    const revalidate = retry({ status: 429, data: { retryAfter: 30 } })
    vi.advanceTimersByTime(120_000)
    expect(revalidate).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith('Too many requests. Please try again in 30 seconds.', { id: 'rate-limit' })
  })
})
