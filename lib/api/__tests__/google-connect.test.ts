import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ apiRequest: vi.fn() }))
vi.mock('../client', async (original) => ({ ...(await original<typeof import('../client')>()), default: h.apiRequest }))

import { ApiError } from '../client'
import { finishGoogleConnection, googleTicket } from '../google-connect'

beforeEach(() => {
  h.apiRequest.mockReset()
})

describe('googleTicket', () => {
  it.each([
    ['#google=abc-_123', 'abc-_123'],
    ['#google=', null],
    ['', null],
    ['#section', null],
    ['#x#google=abc', null],
  ])('%s reads as %s', (hash, ticket) => {
    expect(googleTicket(hash)).toBe(ticket)
  })
})

describe('finishGoogleConnection', () => {
  it.each([
    ['gsc', '/sites/site-1/integrations/gsc/connect'],
    ['ga4', '/sites/site-1/data-imports/ga4/connect'],
  ] as const)('brings the %s ticket to its own route, once, and answers the code', async (service, path) => {
    h.apiRequest.mockResolvedValue({ result: 'no_property' })
    await expect(finishGoogleConnection('site-1', service, 'the-ticket')).resolves.toBe('no_property')
    expect(h.apiRequest).toHaveBeenCalledTimes(1)
    const [endpoint, init] = h.apiRequest.mock.calls[0]
    expect(endpoint).toBe(path)
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body)).toEqual({ ticket: 'the-ticket' })
    // Its own limit, longer than the client's 30 seconds: the server may need 45.
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })

  it.each([
    ['a refusal of the permission', new ApiError('no', 403), 'forbidden'],
    ['another refusal', new ApiError('no', 503), 'error'],
    ['no answer', new TypeError('Failed to fetch'), 'error'],
  ])('says %s as a code of its own', async (_what, error, code) => {
    h.apiRequest.mockRejectedValue(error)
    await expect(finishGoogleConnection('site-1', 'ga4', 't')).resolves.toBe(code)
    expect(h.apiRequest).toHaveBeenCalledTimes(1)
  })

  it('never answers an empty code', async () => {
    h.apiRequest.mockResolvedValue({})
    await expect(finishGoogleConnection('site-1', 'gsc', 't')).resolves.toBe('error')
  })
})
