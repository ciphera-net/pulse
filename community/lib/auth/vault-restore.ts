/**
 * The Community Edition's replacement for lib/auth/vault-restore.ts.
 *
 * There is no vault to open (see community/lib/auth/vault-store.ts): the profile carries the name and the email
 * plainly. Saving a display name is the Community Edition's own plain call, PUT /auth/user/display-name with
 * `{ display_name }`, under Cloud's function names so the callers build unchanged.
 */

import { authFetch } from '@/lib/api/client'
import type { VaultData } from '@/lib/crypto/vault'

/**
 * Never reached in the Community Edition (no key is ever stored); refuses plainly if it is. It answers Cloud's type
 * (lib/crypto/vault.ts, which imports nothing) so the shared Profile section compiles against this file.
 */
export async function openVaultWithKey(_vaultKey: unknown): Promise<VaultData> {
  throw new Error('This server keeps no encrypted vault: the profile carries the name and the email.')
}

/** Saves the display name; an empty box clears it, as in Cloud. */
export async function saveDisplayName(_userId: string, displayName: string): Promise<void> {
  await authFetch('/auth/user/display-name', {
    method: 'PUT',
    body: JSON.stringify({ display_name: displayName.trim() }),
  })
}

export async function saveDisplayNameWithKey(_vaultKey: unknown, displayName: string): Promise<void> {
  await saveDisplayName('', displayName)
}
