/**
 * The Community Edition's replacement for lib/auth/tessera/passkey-enrol.ts: adding a passkey on a server with no
 * vault.
 *
 * The calls are Cloud's (POST /auth/webauthn/register/begin, then …/finish), answered by the server's own WebAuthn
 * service (pulse-backend internal/ceauth/passkeys.go). Everything Cloud adds for its vault is gone: no PRF extension,
 * no salt, no wrapped key and no OPAQUE ceremony. The two phases stay in Cloud's order, so the dialog is the same:
 * the device makes the passkey first (nothing is saved), then the password proves it is the person (POST
 * /auth/reauth with purpose "pky", community/lib/auth/tessera/opaque-reauth.ts) and one call keeps the passkey.
 *
 * 🔴 The server asks the authenticator for user verification (a fingerprint, a face or the device's PIN) and refuses
 * a passkey made without it, because a passkey signs in with no second factor.
 */

import { startRegistration } from '@simplewebauthn/browser'
import type { PublicKeyCredentialCreationOptionsJSON, RegistrationResponseJSON } from '@simplewebauthn/browser'
import { authFetch } from '@/lib/api/client'
import { aaguidFromRegistration, profileForAaguid, type AuthenticatorProfile } from '@/lib/auth/passkey/authenticators'
import { forgetOrphanedCredential } from '@/lib/auth/passkey/signal'
import { performSessionOpaqueReauth } from '@/community/lib/auth/tessera/opaque-reauth'

interface BeginRegistrationResponse {
  sessionId: string
  creationOptions: { publicKey: PublicKeyCredentialCreationOptionsJSON; mediation?: string }
}

export interface EnrolPasskeyOptions {
  /** Not needed here: the session names the person. Kept optional so the dialog passes one shape in both editions. */
  email?: string
  password: string
  displayName?: string
}

export interface EnrolPasskeyResult {
  /** The base64url credential id the authenticator minted. */
  credentialId: string
}

/** A passkey the device has made and the server has not kept yet: it waits for the password. */
export interface PasskeyEnrolHandle {
  /** Which authenticator answered, when it identified itself. Copy only. */
  profile: AuthenticatorProfile | null
  /** The credential id the authenticator minted, base64url. */
  credentialId: string
  /** @internal */
  readonly _sessionId: string
  /** @internal */
  readonly _registration: RegistrationResponseJSON
  /** @internal */
  readonly _rpId?: string
}

/** Phase one: the server's options, then the device makes the passkey. Nothing is kept yet. */
export async function beginPasskeyEnrol(): Promise<PasskeyEnrolHandle> {
  const begin = await authFetch<BeginRegistrationResponse>('/auth/webauthn/register/begin', { method: 'POST' })
  const optionsJSON = begin?.creationOptions?.publicKey
  if (!begin?.sessionId || !optionsJSON) {
    throw new Error('Could not start passkey registration.')
  }
  // The server's options, unchanged: its challenge, its user verification rule and the passkeys to exclude.
  const registration = await startRegistration({ optionsJSON })
  return {
    profile: profileForAaguid(aaguidFromRegistration(registration.response?.authenticatorData)),
    credentialId: registration.id,
    _sessionId: begin.sessionId,
    _registration: registration,
    _rpId: optionsJSON.rp?.id,
  }
}

/**
 * Phase two: the password checked again for this one purpose, then one call keeps the passkey. A wrong password
 * throws InvalidCredentialsError and keeps nothing; the handle stays usable, so a retry costs no second tap (the
 * server's prompt lasts five minutes).
 */
export async function completePasskeyEnrol(
  handle: PasskeyEnrolHandle,
  opts: EnrolPasskeyOptions,
): Promise<EnrolPasskeyResult> {
  const reauthToken = await performSessionOpaqueReauth({ password: opts.password, purpose: 'pky' })
  await authFetch('/auth/webauthn/register/finish', {
    method: 'POST',
    body: JSON.stringify({
      sessionId: handle._sessionId,
      response: handle._registration,
      reauth_token: reauthToken,
      ...(opts.displayName?.trim() ? { display_name: opts.displayName.trim() } : {}),
    }),
    skipAuthRetry: true,
  })
  return { credentialId: handle.credentialId }
}

/**
 * Give up on a handle: ask the device or password manager to forget the passkey the server will never accept, as
 * Cloud does. Called only when the person closes the dialog at the password step, never after a completed enrolment:
 * the signal would make the device forget a passkey the server has just kept.
 */
export function abandonPasskeyEnrol(handle: PasskeyEnrolHandle): void {
  void forgetOrphanedCredential(handle._rpId, handle.credentialId)
}

/** Both phases in one call, as Cloud keeps it. */
export async function enrolPasskey(opts: EnrolPasskeyOptions): Promise<EnrolPasskeyResult> {
  const handle = await beginPasskeyEnrol()
  try {
    return await completePasskeyEnrol(handle, opts)
  } catch (err) {
    abandonPasskeyEnrol(handle)
    throw err
  }
}
