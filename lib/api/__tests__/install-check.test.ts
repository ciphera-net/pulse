// Starting a site's install check: POST /sites/:id/install-check. A check already running answers 409 with that check,
// and past the site's limit (R294: 30 checks an hour, counted on the server) the start answers 429
// `{"error": ..., "code": "install_check_limit", "retry_after": N}`, read as a wait of N seconds. Every other answer is
// the caller's error, as before.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const apiRequest = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  default: apiRequest,
}))

import { ApiError } from '@/lib/api/client'
import { InstallCheckLimitError, startInstallCheck } from '../install-check'

const SITE = '0a000000-0000-4000-8000-000000000001'
const limit = (data: Record<string, unknown>) =>
  new ApiError('Too many requests', 429, { error: 'Too many install checks for this site', code: 'install_check_limit', ...data })

beforeEach(() => apiRequest.mockReset())

describe('startInstallCheck', () => {
  it('posts to the site and answers with the check it started', async () => {
    apiRequest.mockResolvedValueOnce({ status: 'running', started_at: '2026-12-12T12:00:00Z' })
    await expect(startInstallCheck(SITE)).resolves.toEqual({ status: 'running', started_at: '2026-12-12T12:00:00Z' })
    expect(apiRequest).toHaveBeenCalledWith(`/sites/${SITE}/install-check`, { method: 'POST' })
  })

  it('answers a 409 with the check already running', async () => {
    apiRequest.mockRejectedValueOnce(new ApiError('Conflict', 409, { status: 'running', started_at: '2026-12-12T12:00:00Z' }))
    await expect(startInstallCheck(SITE)).resolves.toEqual({ status: 'running', started_at: '2026-12-12T12:00:00Z' })
  })

  it('reads the limit as a wait of the body\'s seconds', async () => {
    apiRequest.mockRejectedValueOnce(limit({ retry_after: 1441 }))
    const err = await startInstallCheck(SITE).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(InstallCheckLimitError)
    expect((err as InstallCheckLimitError).retryAfterSeconds).toBe(1441)
  })

  it('takes the seconds from the Retry-After header when the body has none, and the body\'s when both do', async () => {
    apiRequest.mockRejectedValueOnce(limit({ retryAfter: 90 }))
    await expect(startInstallCheck(SITE)).rejects.toMatchObject({ name: 'InstallCheckLimitError', retryAfterSeconds: 90 })
    apiRequest.mockRejectedValueOnce(limit({ retry_after: 300, retryAfter: 90 }))
    await expect(startInstallCheck(SITE)).rejects.toMatchObject({ name: 'InstallCheckLimitError', retryAfterSeconds: 300 })
  })

  it('keeps a 429 without the limit\'s code as the error it is', async () => {
    const other = new ApiError('Too many requests', 429, { error: 'rate_limited', retry_after: 60 })
    apiRequest.mockRejectedValueOnce(other)
    await expect(startInstallCheck(SITE)).rejects.toBe(other)
  })

  it('keeps a limit that says nothing usable of how long to wait as the error it is', async () => {
    for (const data of [{}, { retry_after: 0 }, { retry_after: -5 }, { retry_after: '60' }, { retryAfter: Number.NaN }]) {
      const err = limit(data)
      apiRequest.mockRejectedValueOnce(err)
      await expect(startInstallCheck(SITE), JSON.stringify(data)).rejects.toBe(err)
    }
  })

  it('keeps every other failure as the error it is', async () => {
    const down = new ApiError('Server error', 500, { error: 'boom' })
    apiRequest.mockRejectedValueOnce(down)
    await expect(startInstallCheck(SITE)).rejects.toBe(down)
  })
})
