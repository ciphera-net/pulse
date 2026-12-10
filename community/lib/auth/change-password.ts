/**
 * The Community Edition's replacement for lib/auth/change-password.ts: the plain change,
 * PUT /auth/user/password with the current and the new password. The server checks the new one against the same rules
 * as the sign-up (at least 12 characters) and ends every session on success.
 *
 * A wrong current password (401 `wrong_password`) becomes the InvalidCredentialsError Cloud's message mapping already
 * handles (components/settings/pages/account/errors.ts); any other refusal arrives in the server's own words.
 */

import { ApiError, authFetch } from '@/lib/api/client'
import { InvalidCredentialsError } from '@/community/lib/auth/tessera/errors'

export async function changePassword(current: string, next: string): Promise<void> {
  try {
    await authFetch('/auth/user/password', {
      method: 'PUT',
      body: JSON.stringify({ current_password: current, new_password: next }),
      skipAuthRetry: true,
    })
  } catch (err) {
    if (err instanceof ApiError && (err.status === 401 || err.data?.code === 'wrong_password')) throw new InvalidCredentialsError()
    throw err
  }
}
