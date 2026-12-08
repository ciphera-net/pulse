// * The Notifications page's parts that only some editions have (Community Edition plan, D12). The Community Edition's
// * build replaces this file with community/components/settings/pages/notifications/edition.tsx.
import type { ComponentType } from 'react'
import { ReportsAndInvoices } from './ReportsAndInvoices'

/** The row that points at the scheduled email reports: Cloud has them; in the self-hosted editions they are paid. */
export const ReportsRow: ComponentType<{ alone: boolean; oneSite?: boolean }> | null = ReportsAndInvoices
