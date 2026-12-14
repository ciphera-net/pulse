/**
 * The Community Edition's replacement for lib/auth/tessera/opaque-reauth.ts: the password asked again before a change
 * that would outlive a stolen session.
 *
 * Cloud proves a fresh password with an OPAQUE ceremony. The Community Edition sends it to POST /auth/reauth, which
 * answers a single-use token bound to the person, the session, the purpose and five minutes; the change then spends it
 * as `reauth_token`, as in Cloud. A wrong password throws InvalidCredentialsError (community/lib/auth/tessera/errors.ts).
 *
 * Purposes: `del` deleting the account, `eml` an email change, `pkr` removing a passkey, `pky` adding one and `apw` the
 * server's admin setting a new password for another account (Team, since 10-12-2026), the server's own names. Cloud's
 * `enr` (the recovery phrase) and `tmk` (the sealed team names) have no counterpart here and refuse plainly.
 */

import apiRequest, { ApiError } from '@/lib/api/client'
// A community file importing another community file names it by its own path, which the type-checker and webpack
// resolve alike (the type-checker knows nothing of editions).
import { InvalidCredentialsError } from '@/community/lib/auth/tessera/errors'

export interface OpaqueReauthOptions {
  /** Unused here (Cloud's OPAQUE lookup); kept so Cloud's callers build unchanged. */
  email?: string
  password: string
  /** Unused here (Cloud's lookup key); kept so Cloud's callers build unchanged. */
  blindIndex?: string
  purpose: 'apw' | 'del' | 'eml' | 'enr' | 'pkr' | 'pky' | 'tmk'
}

const SERVER_PURPOSE: Partial<Record<OpaqueReauthOptions['purpose'], string>> = {
  apw: 'apw',
  del: 'del',
  eml: 'eml',
  pkr: 'pkr',
  pky: 'pky',
}

async function reauth(password: string, purpose: OpaqueReauthOptions['purpose']): Promise<string> {
  const serverPurpose = SERVER_PURPOSE[purpose]
  if (!serverPurpose) throw new Error('This server has no check for that change.')
  let answer: { reauth_token?: string } | null
  try {
    answer = await apiRequest<{ reauth_token?: string }>('/auth/reauth', {
      method: 'POST',
      body: JSON.stringify({ password, purpose: serverPurpose }),
      // A wrong password answers 401 `wrong_password`. Without this the API client takes any 401 for an expired session:
      // it renews the session and sends the same password again, so each wrong password counted twice in the sign-in
      // limit and rotated the session. Cloud's password checks and this edition's password change send it too.
      skipAuthRetry: true,
    })
  } catch (err) {
    if (err instanceof ApiError && (err.status === 401 || err.data?.code === 'invalid_credentials')) throw new InvalidCredentialsError()
    throw err
  }
  if (!answer?.reauth_token) throw new Error('The password check did not answer. Try again.')
  return answer.reauth_token
}

export async function performOpaqueReauth(opts: OpaqueReauthOptions): Promise<string> {
  return reauth(opts.password, opts.purpose)
}

export async function performSessionOpaqueReauth(opts: { password: string; purpose: OpaqueReauthOptions['purpose'] }): Promise<string> {
  return reauth(opts.password, opts.purpose)
}

export interface TeamKeyReauth {
  reauthToken: string
  proofKey: unknown
}

/** Cloud's sealed team names need a key reset; a Community Edition server keeps no such keys. */
export async function performTeamKeyReauth(_opts: { password: string }): Promise<TeamKeyReauth> {
  throw new Error('This server keeps no team keys to reset.')
}
