/**
 * The Community Edition's replacement for lib/auth/tessera/opaque-unlock.ts. There is no vault to unlock: the profile
 * arrives with its name and email (community/lib/auth/vault-restore.ts), so Profile never offers Unlock and nothing
 * calls this. It refuses rather than pretending, so a caller that ever reached it would show an error, never an
 * empty profile.
 */

/** Never produced here. Declared so the shared Profile section compiles against this file as it does against Cloud's. */
export interface UnlockedVault {
  pii: never
  vaultKey: never
}

export async function unlockVaultPII(_opts: { password: string }): Promise<UnlockedVault> {
  throw new Error('This server keeps no encrypted profile, so there is nothing to unlock.')
}
