// * The team settings tabs only some editions have (Community Edition plan, §9): Billing is Cloud's. The Community
// * Edition's build replaces this file with community/app/settings/organization/[tab]/edition.ts.
import type { ComponentType } from 'react'
import dynamic from 'next/dynamic'

export const EDITION_TABS: Record<string, ComponentType> = {
  billing: dynamic(() => import('@/components/settings/pages/billing/BillingPage')),
}
