// * The Notifications page's parts in the Community Edition (replaces components/settings/pages/notifications/
// * edition.tsx): scheduled email reports are paid (plan D12), so there is no row for them.
import type { ComponentType } from 'react'

export const ReportsRow: ComponentType<{ alone: boolean; oneSite?: boolean }> | null = null
