// * The Sharing page's parts in the Community Edition (replaces components/settings/pages/sharing/edition.tsx): growth
// * reports and scheduled email reports are paid (plan D12), so there are none.
import type { ComponentType } from 'react'
import type { Site } from '@/lib/api/sites'

export const ReportSections: ComponentType<{ site: Site; canEdit: boolean }> | null = null
