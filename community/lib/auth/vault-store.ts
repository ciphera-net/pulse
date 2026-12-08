/**
 * The Community Edition's replacement for lib/auth/vault-store.ts.
 *
 * The Community Edition has no vault: a person's name and email come plainly from /auth/user/me, so there is never a
 * key to keep. AuthProvider names a session from the profile it is given ("already named") and never reaches for a
 * key; the team-names provider shows the names the API returns. The functions keep lib/auth/vault-store.ts's names so
 * its importers build unchanged, and each one answers "no key". Nothing here imports a Cloud package, types included.
 */

export type VaultCustodyChange = 'saved' | 'forgotten'

const custodyListeners = new Set<(change: VaultCustodyChange) => void>()

/** There is no key to save. */
export async function saveVaultKey(_userId: string, _key: unknown): Promise<void> {}

/** There is never a stored key. */
export async function loadVaultKey(_userId: string): Promise<null> {
  return null
}

/** Nothing is stored; listeners still hear "forgotten" on sign-out, as in Cloud, so they reset with the session. */
export async function forgetVaultKeys(): Promise<void> {
  for (const listener of [...custodyListeners]) {
    try {
      listener('forgotten')
    } catch {
      // A listener's fault must not stop a sign-out.
    }
  }
}

export function onVaultKeyCustodyChange(listener: (change: VaultCustodyChange) => void): () => void {
  custodyListeners.add(listener)
  return () => {
    custodyListeners.delete(listener)
  }
}
