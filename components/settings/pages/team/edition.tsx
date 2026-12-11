// * The Team page's parts that only some editions have (Community Edition plan, D12). The Community Edition's build
// * replaces this file with community/components/settings/pages/team/edition.tsx.
import type { ComponentType, ReactNode } from 'react'
import type { OrganizationMember } from '@/lib/api/organization'
import { ActivityLogSection } from './ActivityLogSection'

/** The team's audit log: Cloud has it; in the self-hosted editions it is a paid feature. */
export const AuditLog: ComponentType | null = ActivityLogSection

/** How the People section names and draws a person in a dialog, which the password reset's dialog uses too. */
export interface PasswordResetPeople {
  /** The name a dialog gives the person (the name alone, or "Teammate" and the id): never a pronoun. */
  nameOf: (userId: string) => string
  /** The person's row in a dialog, as Remove and Change role draw it. */
  personOf: (member: OrganizationMember) => ReactNode
}

/** A password reset the person signed in may make: `open` from a person's row, `dialog` drawn once by the section. */
export interface PasswordReset {
  open: (member: OrganizationMember) => void
  dialog: ReactNode
}

/**
 * The server's admin resetting a person's password from their row: the Community Edition's, whose server sends no
 * email, so a person who forgot their password asks the admin. None in Cloud, where everyone resets their own.
 */
export const usePasswordReset: (people: PasswordResetPeople) => PasswordReset | null = () => null
