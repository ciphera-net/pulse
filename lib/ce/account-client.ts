/**
 * The Community Edition's account calls (Community Edition plan §19): sign-in and its second step, a passkey, the
 * first account on a new server, joining by invite, a forgotten password and its reset, and an email change link.
 *
 * The browser calls the API on its own origin, with credentials, for two reasons: the API's `pulse_device` cookie
 * (its "a browser's first sign-in" notice) is scoped to /api/v1/auth, so a server action would never carry it; and
 * the API must see the person's real address and browser. The tokens an answer carries go straight to Cloud's own
 * `setSessionAction` ("a token the browser obtained itself"), which writes the same httpOnly cookies as Cloud: nothing
 * here keeps them, and the rest of the dashboard's session (middleware, refresh, sign-out) is unchanged.
 *
 * Imported only from community/ files, so the Cloud build never loads it.
 */
import { startAuthentication, type PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser'
import { setSessionAction } from '@/app/actions/auth'
import { setupCodeHeaders } from '@/lib/ce/signup/setup-code'

/** A refused call, in the server's own words (its `error` and `code`), or a network failure (status 0). */
export interface AccountError {
  code: string
  message: string
  status: number
}

export type Outcome<T> = { ok: true; value: T } | { ok: false; error: AccountError }

interface Tokens {
  access_token: string
  refresh_token?: string
}

/** The answer to a password sign-in: signed in, or a second step is needed. */
export type SignInStep = { kind: 'signed_in' } | { kind: 'second_step'; challengeToken: string }

const NETWORK: AccountError = {
  code: 'network',
  message: 'Pulse could not be reached. Check your connection and try again.',
  status: 0,
}

/** The browser's time zone, for the times the account emails print; empty when it cannot tell. */
function timezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? ''
  } catch {
    return ''
  }
}

async function post<T>(path: string, body: unknown, headers: Record<string, string> = {}): Promise<Outcome<T>> {
  let res: Response
  try {
    res = await fetch(`/api/v1/auth${path}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    })
  } catch {
    return { ok: false, error: NETWORK }
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: string; code?: string }) | null
  if (!res.ok) {
    return {
      ok: false,
      error: {
        code: typeof data?.code === 'string' ? data.code : 'unknown',
        message: typeof data?.error === 'string' && data.error ? data.error : 'Something went wrong. Try again.',
        status: res.status,
      },
    }
  }
  return { ok: true, value: (data ?? {}) as T }
}

/** What the server says about its first account: whether it still needs one, and whether `code` creates it. */
export interface SetupStatus {
  /** The server has no account yet: a new server opens on the first run. */
  required: boolean
  /** The setup code the page was opened with is the server's (lib/ce/signup/setup-code.ts). False with no code. */
  codeValid: boolean
}

/** Whether the server still needs its first account, and whether `code` is the setup code that creates it. */
export async function setupStatus(code: string | null): Promise<Outcome<SetupStatus>> {
  let res: Response
  try {
    res = await fetch('/api/v1/auth/setup/status', { credentials: 'include', headers: setupCodeHeaders(code) })
  } catch {
    return { ok: false, error: NETWORK }
  }
  const data = (await res.json().catch(() => null)) as {
    setup_required?: unknown
    setup_code_valid?: unknown
    error?: string
    code?: string
  } | null
  if (!res.ok || typeof data?.setup_required !== 'boolean') {
    return {
      ok: false,
      error: { code: data?.code ?? 'unknown', message: data?.error || 'Something went wrong. Try again.', status: res.status },
    }
  }
  // * Only a server that says yes in so many words has taken the code; one that says nothing has not.
  return { ok: true, value: { required: data.setup_required, codeValid: data.setup_code_valid === true } }
}

/** Hands a token answer to the dashboard's own session cookies. */
async function keep(answer: Outcome<Tokens>): Promise<Outcome<{ kind: 'signed_in' }>> {
  if (!answer.ok) return answer
  if (!answer.value.access_token) {
    return { ok: false, error: { code: 'unknown', message: 'Something went wrong. Try again.', status: 200 } }
  }
  const stored = await setSessionAction(answer.value.access_token, answer.value.refresh_token)
  if (!stored.success) {
    return { ok: false, error: { code: 'session', message: 'Your session could not be started. Try again.', status: 200 } }
  }
  return { ok: true, value: { kind: 'signed_in' } }
}

export async function signIn(email: string, password: string): Promise<Outcome<SignInStep>> {
  const answer = await post<Tokens & { two_factor_required?: boolean; challenge_token?: string }>('/login', {
    email,
    password,
    timezone: timezone(),
  })
  if (answer.ok && answer.value.two_factor_required && answer.value.challenge_token) {
    return { ok: true, value: { kind: 'second_step', challengeToken: answer.value.challenge_token } }
  }
  return keep(answer)
}

/** The second step: a code from the authenticator app, or one of the saved recovery codes. */
export async function signInSecondStep(
  challengeToken: string,
  code: { totp: string } | { recovery: string },
): Promise<Outcome<{ kind: 'signed_in' }>> {
  const body =
    'totp' in code
      ? { challenge_token: challengeToken, totp_code: code.totp, timezone: timezone() }
      : { challenge_token: challengeToken, recovery_code: code.recovery, timezone: timezone() }
  return keep(await post<Tokens>('/login/2fa', body))
}

/** A passkey sign-in: the server's challenge, the browser's ceremony, the server's answer. */
export async function signInWithPasskey(): Promise<Outcome<{ kind: 'signed_in' }>> {
  const begun = await post<{ sessionId: string; assertionOptions: { publicKey: PublicKeyCredentialRequestOptionsJSON } }>(
    '/webauthn/login/begin',
    {},
  )
  if (!begun.ok) return begun
  let response
  try {
    response = await startAuthentication({ optionsJSON: begun.value.assertionOptions.publicKey })
  } catch {
    return { ok: false, error: { code: 'passkey_cancelled', message: 'The passkey sign-in did not finish. Try again.', status: 0 } }
  }
  return keep(await post<Tokens>('/webauthn/login/finish', { sessionId: begun.value.sessionId, response }))
}

/** The first account on a new server, which becomes its admin. It takes the setup code (lib/ce/signup/setup-code.ts). */
export async function createFirstAccount(
  name: string,
  email: string,
  password: string,
  code: string | null,
): Promise<Outcome<{ kind: 'signed_in' }>> {
  return keep(await post<Tokens>('/setup', { name, email, password }, setupCodeHeaders(code)))
}

/** Joining by an invite link's code. */
export async function joinByInvite(inviteCode: string, name: string, email: string, password: string): Promise<Outcome<{ kind: 'signed_in' }>> {
  return keep(await post<Tokens>('/signup', { invite_code: inviteCode, name, email, password }))
}

/** Asks for a reset link; the answer is the same whether an account uses the address or not. */
export async function requestPasswordReset(email: string): Promise<Outcome<{ message: string }>> {
  return post<{ message: string }>('/password/forgot', { email })
}

/** Sets a new password from a reset link. Every session ends; the person signs in again. */
export async function resetPassword(token: string, newPassword: string): Promise<Outcome<{ message: string }>> {
  return post<{ message: string }>('/password/reset', { token, new_password: newPassword })
}

/** Confirms an email change from its link; works without a session (the link is the proof). */
export async function confirmEmailChange(token: string): Promise<Outcome<{ message: string; email: string }>> {
  return post<{ message: string; email: string }>('/user/email/confirm', { token })
}
