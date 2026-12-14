/**
 * The Community Edition's reads (community/lib/edition.ts, READ_TRIES_MS): one try of two minutes. On a small server a
 * long range's first read takes about half a minute (measured 11-12-2026); Cloud's rule (stalled-read-retry.test.ts)
 * cancelled it at 10 s and cut the second try at 30 s. A write keeps its one try of 30 s.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@ciphera-net/facet', () => ({
  authMessageFromStatus: (status: number) => `Error ${status}`,
  AUTH_ERROR_MESSAGES: { NETWORK: 'Network error, please try again.' },
}))
vi.mock('@/lib/edition', async () => await import('@/community/lib/edition'))

// vitest.setup.ts imports the client for every file, so it already holds Cloud's edition: a fresh registry makes this
// import evaluate it again, with the mock above.
vi.resetModules()
const client = await import('../client')
const apiRequest = client.default

/** A connection that answers only when its signal aborts it (as stalled-read-retry.test.ts explains). */
function stalled(init?: RequestInit): Promise<Response> {
  return new Promise((_, reject) => {
    init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' })))
  })
}
/** An answer that arrives after ms. */
function answeredAfter(ms: number, body: unknown, init?: RequestInit): Promise<Response> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => resolve(new Response(JSON.stringify(body), { status: 200 })), ms)
    init?.signal?.addEventListener('abort', () => {
      clearTimeout(t)
      reject(Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' }))
    })
  })
}

let realFetch: typeof fetch
let n = 0
const endpoint = () => `/sites/00000000-0000-4000-8000-00000000001${n++ % 10}/dashboard?period=12m&t=${n}`

beforeEach(() => {
  client.markTeamResolved()
  realFetch = global.fetch
  vi.useFakeTimers()
})
afterEach(() => {
  global.fetch = realFetch
  vi.useRealTimers()
})

describe('a Community Edition read', () => {
  it('answered after 40 s is the result, sent once', async () => {
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => answeredAfter(40_000, { ok: 1 }, init))
    global.fetch = fetchMock as unknown as typeof fetch
    const result = apiRequest<{ ok: number }>(endpoint())
    await vi.advanceTimersByTimeAsync(40_000)
    await expect(result).resolves.toEqual({ ok: 1 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('ends in the network error only after two minutes with no answer, without a second try', async () => {
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => stalled(init))
    global.fetch = fetchMock as unknown as typeof fetch
    const result = apiRequest(endpoint())
    const settled = result.then(() => 'resolved', (e: { status?: number; message?: string }) => e)
    await vi.advanceTimersByTimeAsync(119_999)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(await settled).toMatchObject({ status: 0, message: 'Network error, please try again.' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('keeps 30 s for a write', async () => {
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => stalled(init))
    global.fetch = fetchMock as unknown as typeof fetch
    const result = apiRequest(endpoint(), { method: 'POST', body: '{}' })
    const settled = result.then(() => 'resolved', (e: { status?: number; message?: string }) => e)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(await settled).toMatchObject({ status: 0, message: 'Network error, please try again.' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
