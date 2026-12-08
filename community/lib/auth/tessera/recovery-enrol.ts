/**
 * The Community Edition's replacement for lib/auth/tessera/recovery-enrol.ts. A recovery phrase exists to re-wrap
 * Cloud's vault after a forgotten password; this server has no vault, and a forgotten password is reset by an email
 * link or by the server's admin. The Account page shows no phrase here (`ACCOUNT_WORDS.recoveryPhrase` is false), so
 * nothing calls this; it refuses rather than pretending.
 */

export interface EnrolRecoveryOptions {
  email: string
  password: string
}

export async function enrolRecoveryIdentity(_opts: EnrolRecoveryOptions): Promise<string> {
  throw new Error('This server has no recovery phrase.')
}
