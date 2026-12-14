// * The Team page's parts in the Community Edition (replaces components/settings/pages/team/edition.tsx): the audit
// * log is a paid feature (plan D12), so there is none; and the server's admin resets a person's password from their
// * row, since the edition sends no email and a person who forgot theirs asks the admin (since 10-12-2026).
import { useState, type ComponentType, type ReactNode } from 'react'
import { ResetPasswordDialog } from '@/components/ce/team/ResetPasswordDialog'
import type { OrganizationMember } from '@/lib/api/organization'
import { resetAccountPassword } from '@/lib/ce/password-reset'
import { useIsServerAdmin } from '@/lib/ce/server-admin'
import { performSessionOpaqueReauth } from '@/community/lib/auth/tessera/opaque-reauth'

export const AuditLog: ComponentType | null = null

// The interfaces are repeated here, not imported: in the Community Edition's own tree this file IS edition.tsx.
export interface PasswordResetPeople {
  nameOf: (userId: string) => string
  personOf: (member: OrganizationMember) => ReactNode
}

export interface PasswordReset {
  open: (member: OrganizationMember) => void
  dialog: ReactNode
}

/**
 * The admin's own password checked again for this change (the purpose `apw`: a token minted for another change is
 * refused), then the person's new password from the server (lib/ce/password-reset.ts).
 */
export async function resetWithAdminPassword(userId: string, adminPassword: string): Promise<string> {
  const reauthToken = await performSessionOpaqueReauth({ password: adminPassword, purpose: 'apw' })
  return resetAccountPassword(userId, reauthToken)
}

/**
 * For the server's admin only (lib/ce/server-admin.ts): the reset of the person whose row was pressed. Anyone else
 * gets null, so their rows have no Reset password and the page asks nothing more.
 */
export function usePasswordReset({ nameOf, personOf }: PasswordResetPeople): PasswordReset | null {
  const admin = useIsServerAdmin()
  const [member, setMember] = useState<OrganizationMember | null>(null)
  if (!admin) return null
  return {
    open: setMember,
    dialog: (
      <ResetPasswordDialog
        member={member}
        name={member ? nameOf(member.user_id) : ''}
        person={member ? personOf(member) : null}
        reset={resetWithAdminPassword}
        onClose={() => setMember(null)}
      />
    ),
  }
}
