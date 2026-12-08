/**
 * The Community Edition's replacement for lib/auth/tessera/opaque-unlock.ts. There is no vault to unlock: the profile
 * arrives with its name and email (community/lib/auth/vault-restore.ts), so Profile never offers Unlock and nothing
 * calls this. It refuses rather than pretending, so a caller that ever reached it would show an error, never an
 * empty profile.
 */

import type { VaultData } from '@/lib/crypto/vault'

/**
 * Never produced here. Declared with Cloud's profile type (lib/crypto/vault.ts, which imports nothing) so the shared
 * Profile section compiles against this file as it does against Cloud's; the key is never stored (vault-store.ts).
 */
export interface UnlockedVault {
  pii: VaultData
  vaultKey: unknown
}

export async function unlockVaultPII(_opts: { password: string }): Promise<UnlockedVault> {
  throw new Error('This server keeps no encrypted profile, so there is nothing to unlock.')
}
