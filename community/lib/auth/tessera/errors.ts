/**
 * The Community Edition's replacement for lib/auth/tessera/errors.ts.
 *
 * Cloud's wrong-password error comes from the OPAQUE SDK. The Community Edition checks a password plainly (POST
 * /auth/reauth, community/lib/auth/tessera/opaque-reauth.ts), which throws an error of the same name when the server
 * answers `invalid_credentials`, so every importer handles a wrong password as it does in Cloud.
 */

export class InvalidCredentialsError extends Error {
  constructor(message = 'The password is not right.') {
    super(message)
    this.name = 'InvalidCredentialsError'
  }
}

export function isInvalidCredentials(err: unknown): boolean {
  return err instanceof InvalidCredentialsError || (err as { name?: unknown } | null)?.name === 'InvalidCredentialsError'
}
