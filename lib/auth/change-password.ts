/**
 * Changes the signed-in person's password (Account, Sign-in and security). One call, so each edition is one file:
 * Cloud runs the OPAQUE change ceremony (it proves the old password and re-registers under the new one) and writes the
 * result in one request; the Community Edition replaces this file (community/lib/auth/change-password.ts) with its
 * plain change. Every session ends on success, in both.
 */

import { authFetch } from '@/lib/api/client'
import { performOpaqueChangePassword } from '@/lib/auth/tessera/opaque-change-password'

export async function changePassword(current: string, next: string): Promise<void> {
  const { payload } = await performOpaqueChangePassword({ oldPassword: current, newPassword: next })
  await authFetch('/auth/user/password/opaque', { method: 'PUT', body: JSON.stringify(payload), skipAuthRetry: true })
}
