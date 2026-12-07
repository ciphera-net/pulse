// Emailing the signed-in person a link back to a site's setup: POST /sites/:id/setup-link, its 202 and its 429 read
// into one answer, and everything else left to the caller as the error it is.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const apiRequest = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  default: apiRequest,
}))

import { ApiError } from '@/lib/api/client'
import { sendSetupLink } from '../setup-link'

const SITE = '0a000000-0000-4000-8000-000000000001'

beforeEach(() => apiRequest.mockReset())

describe('sendSetupLink', () => {
  it('posts to the site with no body, and reads the 202 as sent', async () => {
    apiRequest.mockResolvedValueOnce({ sent: true })
    await expect(sendSetupLink(SITE)).resolves.toEqual({ sent: true })
    expect(apiRequest).toHaveBeenCalledTimes(1)
    expect(apiRequest).toHaveBeenCalledWith(`/sites/${SITE}/setup-link`, { method: 'POST' })
  })

  it('answers the 429 with the seconds to wait, never as a thrown error', async () => {
    apiRequest.mockRejectedValueOnce(new ApiError('Too many requests', 429, { error: 'rate_limited', retry_after_seconds: 1441 }))
    await expect(sendSetupLink(SITE)).resolves.toEqual({ sent: false, retryAfterSeconds: 1441 })
  })

  it('takes the seconds from the Retry-After header when the body has none, and the body\'s when both do', async () => {
    apiRequest.mockRejectedValueOnce(new ApiError('Too many requests', 429, { error: 'rate_limited', retryAfter: 90 }))
    await expect(sendSetupLink(SITE)).resolves.toEqual({ sent: false, retryAfterSeconds: 90 })
    apiRequest.mockRejectedValueOnce(new ApiError('Too many requests', 429, { error: 'rate_limited', retry_after_seconds: 300, retryAfter: 90 }))
    await expect(sendSetupLink(SITE)).resolves.toEqual({ sent: false, retryAfterSeconds: 300 })
  })

  it('rejects a 429 that says nothing usable of how long to wait', async () => {
    for (const data of [undefined, {}, { error: 'rate_limited' }, { retry_after_seconds: 0 }, { retry_after_seconds: -5 }, { retry_after_seconds: '60' }, { retryAfter: NaN }]) {
      apiRequest.mockRejectedValueOnce(new ApiError('Too many requests', 429, data as Record<string, unknown> | undefined))
      await expect(sendSetupLink(SITE), JSON.stringify(data)).rejects.toThrow(/a shape this app does not know/)
    }
  })

  it('rejects with every other error as it is: a fault, a refusal, a busy server', async () => {
    for (const err of [new Error('offline'), new ApiError('Access denied', 403, { error: 'Access denied' }), new ApiError('busy', 503, { error: 'busy' })]) {
      apiRequest.mockRejectedValueOnce(err)
      await expect(sendSetupLink(SITE)).rejects.toBe(err)
    }
  })

  it('rejects an answer it cannot read as sent', async () => {
    for (const raw of [undefined, null, 'sent', [], {}, { sent: false }, { sent: 'true' }]) {
      apiRequest.mockResolvedValueOnce(raw)
      await expect(sendSetupLink(SITE), JSON.stringify(raw)).rejects.toThrow(/a shape this app does not know/)
    }
  })
})
