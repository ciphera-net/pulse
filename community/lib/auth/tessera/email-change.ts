/**
 * The Community Edition's replacement for lib/auth/tessera/email-change.ts: a person changes their own address, with
 * their password (since 10-12-2026).
 *
 * Cloud proves the password with OPAQUE, re-seals the vault under the new address and mails a link to it. A Community
 * Edition server sends no email: the password is checked plainly for an `eml` token
 * (community/lib/auth/tessera/opaque-reauth.ts), then POST /auth/user/email/request changes the address at once and
 * answers `{"status":"changed","email":"<new>"}`. The server's own refusals (an invalid or taken address, the same
 * address) arrive as its words. An answer that does not say the address changed is an error, never a guess: the page
 * then says it could not confirm the change.
 */

import apiRequest from '@/lib/api/client'
import { performSessionOpaqueReauth } from '@/community/lib/auth/tessera/opaque-reauth'

export interface EmailChangeRequestOptions {
  /** The address to move to, as typed. */
  newEmail: string
  /** The current password, the fresh proof the change demands. */
  password: string
}

/** What the request did (the type is lib/auth/tessera/email-change.ts's): here the address always changes at once. */
export type EmailChangeOutcome = { kind: 'link_sent' } | { kind: 'changed'; email: string }

export async function performEmailChangeRequest(opts: EmailChangeRequestOptions): Promise<EmailChangeOutcome> {
  const reauthToken = await performSessionOpaqueReauth({ password: opts.password, purpose: 'eml' })
  const answer = await apiRequest<{ status?: unknown; email?: unknown } | undefined>('/auth/user/email/request', {
    method: 'POST',
    body: JSON.stringify({ new_email: opts.newEmail.trim(), reauth_token: reauthToken }),
  })
  if (answer?.status !== 'changed' || typeof answer.email !== 'string' || answer.email === '') {
    throw new Error('The server did not confirm the change.')
  }
  return { kind: 'changed', email: answer.email }
}
