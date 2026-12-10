/**
 * The Community Edition's replacement for lib/auth/tessera/email-change.ts: stage 1 of the two-stage email change
 * (plan D16), in Ciphera ID's shape.
 *
 * Cloud proves the password with OPAQUE and re-seals the vault under the new address. The Community Edition has no
 * vault: the password is checked plainly for an `eml` token (community/lib/auth/tessera/opaque-reauth.ts), then
 * POST /auth/user/email/request asks the server to send the link to the new address and warn the current one.
 * Nothing changes until the link is opened. The server's own refusals (an invalid or taken address, the same address)
 * arrive as its words.
 */

import apiRequest from '@/lib/api/client'
import { performSessionOpaqueReauth } from '@/community/lib/auth/tessera/opaque-reauth'

export interface EmailChangeRequestOptions {
  /** The address to move to, as typed. */
  newEmail: string
  /** The current password, the fresh proof stage 1 demands. */
  password: string
}

export async function performEmailChangeRequest(opts: EmailChangeRequestOptions): Promise<void> {
  const reauthToken = await performSessionOpaqueReauth({ password: opts.password, purpose: 'eml' })
  await apiRequest('/auth/user/email/request', {
    method: 'POST',
    body: JSON.stringify({ new_email: opts.newEmail.trim(), reauth_token: reauthToken }),
  })
}
