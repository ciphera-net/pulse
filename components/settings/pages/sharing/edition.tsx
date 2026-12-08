// * The Sharing page's parts that only some editions have (Community Edition plan, D12). The Community Edition's
// * build replaces this file with community/components/settings/pages/sharing/edition.tsx.
import type { ComponentType } from 'react'
import type { Site } from '@/lib/api/sites'
import { GrowthReportsSection } from './GrowthReportsSection'
import { ScheduledEmailsSection } from './ScheduledEmailsSection'

/** Growth reports and scheduled email reports: Cloud has them; in the self-hosted editions they are paid. */
function ReportSectionsCloud({ site, canEdit }: { site: Site; canEdit: boolean }) {
  return (
    <>
      <GrowthReportsSection site={site} canEdit={canEdit} />
      <ScheduledEmailsSection site={site} canEdit={canEdit} />
    </>
  )
}

export const ReportSections: ComponentType<{ site: Site; canEdit: boolean }> | null = ReportSectionsCloud
