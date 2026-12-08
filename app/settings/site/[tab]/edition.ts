// * The site settings tabs only some editions have (Community Edition plan, D12): the analyst's memories are paid in
// * the self-hosted editions. The Community Edition's build replaces this file with
// * community/app/settings/site/[tab]/edition.ts.
import type { ComponentType } from 'react'
import dynamic from 'next/dynamic'

export const EDITION_TABS: Record<string, ComponentType<{ siteId: string }>> = {
  analyst: dynamic(() => import('@/components/settings/pages/analyst/AnalystSettingsPage')),
}
