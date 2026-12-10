// * The Team page's parts that only some editions have (Community Edition plan, D12). The Community Edition's build
// * replaces this file with community/components/settings/pages/team/edition.tsx.
import type { ComponentType } from 'react'
import { ActivityLogSection } from './ActivityLogSection'

/** The team's audit log: Cloud has it; in the self-hosted editions it is a paid feature. */
export const AuditLog: ComponentType | null = ActivityLogSection
