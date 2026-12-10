// @vitest-environment jsdom
//
// Pay now (beta billing-pay-now): POST /api/billing/pay-now carries the open amount the page shows, as the Billing read
// sent it, and nothing else; a refusal reaches the page as an ApiError with the answer's code. fetch is stubbed: no
// request leaves the test.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { setAccessToken, setRefreshHandler, ApiError } from '@/lib/api/client'
import { payNow } from '@/lib/api/billing'

function fakeResponse({ status = 200, body = {} as unknown }: { status?: number; body?: unknown } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    json: async () => body,
  } as unknown as Response
}

const call = (fetchMock: ReturnType<typeof vi.fn>, i = 0) => fetchMock.mock.calls[i] as unknown as [string, RequestInit]

beforeEach(() => {
  setAccessToken('tok-abc')
  setRefreshHandler(null)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  setAccessToken(null)
})

describe('payNow', () => {
  it('POSTs exactly the open amount it is given, with the session, and returns the answer', async () => {
    const fetchMock = vi.fn(async () => fakeResponse({ body: { state: 'paid' } }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(payNow({ amount_cents: 1500, currency: 'EUR' })).resolves.toEqual({ state: 'paid' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = call(fetchMock)
    expect(url).toMatch(/\/api\/billing\/pay-now$/)
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toEqual({ amount_cents: 1500, currency: 'EUR' })
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer tok-abc')
  })

  it('sends only the two fields, whatever else the object carries', async () => {
    const fetchMock = vi.fn(async () => fakeResponse({ body: { state: 'processing' } }))
    vi.stubGlobal('fetch', fetchMock)
    await payNow({ amount_cents: 2783, currency: 'EUR', extra: 'x' } as unknown as Parameters<typeof payNow>[0])
    expect(JSON.parse(call(fetchMock)[1].body as string)).toEqual({ amount_cents: 2783, currency: 'EUR' })
  })

  it('a 409 throws an ApiError carrying its code and the current open amount', async () => {
    const body = { error: 'The open amount has changed, so nothing was charged.', code: 'amount_changed', open_amount: { amount_cents: 1900, currency: 'EUR' } }
    vi.stubGlobal('fetch', vi.fn(async () => fakeResponse({ status: 409, body })))
    const err = await payNow({ amount_cents: 1500, currency: 'EUR' }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(409)
    expect((err as ApiError).data).toEqual(body)
  })

  it('a write is sent once: a network failure is not retried', async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    })
    vi.stubGlobal('fetch', fetchMock)
    const err = await payNow({ amount_cents: 1500, currency: 'EUR' }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(0)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
