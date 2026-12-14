// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The Community Edition's email change (community/lib/auth/tessera/email-change.ts): the server sends no email, so it
 * changes the address at once after the password check and answers `{"status":"changed","email":"<new>"}` (since
 * 10-12-2026). An answer that does not say so is an error the page words honestly, and a taken address says so.
 */
const h = vi.hoisted(() => ({ apiRequest: vi.fn(), reauth: vi.fn() }))

vi.mock('@/lib/api/client', () => {
  class ApiError extends Error {
    status: number
    data?: Record<string, unknown>
    constructor(message: string, status: number, data?: Record<string, unknown>) {
      super(message)
      this.status = status
      this.data = data
    }
  }
  return { ApiError, default: h.apiRequest, authFetch: vi.fn() }
})
vi.mock('@/community/lib/auth/tessera/opaque-reauth', () => ({ performSessionOpaqueReauth: h.reauth }))
vi.mock('@/lib/auth/tessera/errors', async () => await import('@/community/lib/auth/tessera/errors'))
vi.mock('@/components/settings/pages/account/account-words', async () => await import('@/community/components/settings/pages/account/account-words'))

import { performEmailChangeRequest } from '@/community/lib/auth/tessera/email-change'
import { emailChangeErrorMessage } from '@/components/settings/pages/account/errors'
import { ApiError } from '@/lib/api/client'

beforeEach(() => {
  h.apiRequest.mockReset()
  h.reauth.mockReset().mockResolvedValue('token-1')
})

describe('performEmailChangeRequest in the Community Edition', () => {
  it('checks the password, sends the new address with the token, and answers the address the server holds', async () => {
    h.apiRequest.mockResolvedValue({ status: 'changed', email: 'new@example.com' })
    await expect(performEmailChangeRequest({ newEmail: '  New@Example.com ', password: 'pw' })).resolves.toEqual({
      kind: 'changed',
      email: 'new@example.com',
    })
    expect(h.reauth).toHaveBeenCalledWith({ password: 'pw', purpose: 'eml' })
    expect(h.apiRequest).toHaveBeenCalledWith('/auth/user/email/request', {
      method: 'POST',
      body: JSON.stringify({ new_email: 'New@Example.com', reauth_token: 'token-1' }),
    })
  })

  it.each([undefined, {}, { message: 'Check your new inbox.' }, { status: 'changed' }, { status: 'changed', email: '' }])(
    'never guesses: an answer that does not say the address changed (%j) is an error the page words honestly',
    async (answer) => {
      h.apiRequest.mockResolvedValue(answer)
      const failure = await performEmailChangeRequest({ newEmail: 'new@example.com', password: 'pw' }).catch((err: unknown) => err)
      expect(emailChangeErrorMessage(failure)).toBe(
        "The server didn't confirm the change. Reload the page to see which address your account uses.",
      )
    },
  )

  it('says a taken address in its own words', () => {
    expect(emailChangeErrorMessage(new ApiError('Conflict', 409, { error: 'That address is already in use on another account.' }))).toBe(
      'That address is already in use on another account. Nothing changed.',
    )
  })
})
