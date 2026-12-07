import { prfUnsupportedMessage, type AuthenticatorProfile } from './authenticators'

/**
 * Raised when the authenticator completed a ceremony but returned no PRF secret, so its passkey cannot open Cloud's
 * vault. It lives here, beside the authenticator names its message uses, rather than in `lib/auth/tessera/
 * passkey-enrol.ts`, so the Account page's error words can read it in both editions: the Community Edition has no
 * vault, never raises it, and its own passkey-enrol module has no reason to name it.
 */
export class PasskeyPrfUnsupportedError extends Error {
  readonly profile: AuthenticatorProfile | null
  constructor(profile: AuthenticatorProfile | null) {
    super(prfUnsupportedMessage(profile))
    this.name = 'PasskeyPrfUnsupportedError'
    this.profile = profile
  }
}
