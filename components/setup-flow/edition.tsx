// * The setup flow's parts that differ by edition. The Community Edition's build replaces this file with
// * community/components/setup-flow/edition.tsx.
import type { ComponentType } from 'react'

/**
 * On a phone, the question's way to the computer when the edition sends no email (the Community Edition's: the phone's
 * share menu, or a copy of the link). Null in Cloud, whose sheet emails the person the link to this step (screens.tsx,
 * PhoneQuestion). Drawn in the email button's place, the line under it included.
 */
export const PhoneLinkHandOff: ComponentType<{ siteId: string }> | null = null
