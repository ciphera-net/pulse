/**
 * The server's admin sets a new password for another account, from Team (the Community Edition, since 10-12-2026: its
 * server sends no email, so a person who forgot their password asks the admin). POST
 * /api/v1/auth/admin/users/{id}/password with `{"reauth_token": "<a re-check token for the purpose apw>"}` answers 200
 * `{"password": "<20 characters>"}`. The server keeps that password nowhere, and neither does this file: it goes to the
 * caller once, and the caller shows it once.
 *
 * Imported only from community/ files, so the Cloud build never loads it.
 */
import apiRequest from '@/lib/api/client'

/** The person's new password, as the server made it. Any answer that does not carry one is an error. */
export async function resetAccountPassword(userId: string, reauthToken: string): Promise<string> {
  const answer = await apiRequest<{ password?: unknown } | undefined>(`/auth/admin/users/${encodeURIComponent(userId)}/password`, {
    method: 'POST',
    body: JSON.stringify({ reauth_token: reauthToken }),
    // A 401 here is the server refusing the re-check token (missing or spent), not an expired session: a refresh and a
    // second send would only send a token the server has already spent.
    skipAuthRetry: true,
  })
  if (typeof answer?.password !== 'string' || answer.password === '') {
    throw new Error('The server did not answer a new password.')
  }
  return answer.password
}
