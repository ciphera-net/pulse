'use client'

import type { ReactNode } from 'react'
import { useCan } from '@/lib/auth/permissions'
import { PageEmptyState } from '@/components/ui/PageEmptyState'

/**
 * Where the tracking script is installed. The settings page reads which site from `pulse_active_site`, as the install
 * banner's link does (InstallBanner, CardEmptyState): set it before navigating, or the page opens on whichever site was
 * remembered last.
 */
const SITE_SETTINGS = '/settings/site/general'

/**
 * The Uptime and Performance pages before the site's first event, in a team with the beta monitoring-on-by-default
 * (option B, picked 02-12-2026): Pulse's one empty state alone on the page, centred, saying the feature turns on by
 * itself when the first event arrives, and one way to bring that event closer: installing the script. Only people who
 * can edit the site get the button, as on the install banner.
 */
export function StartsAtFirstEvent({ siteId, icon, title, line }: { siteId: string; icon: ReactNode; title: string; line: string }) {
  const canEdit = useCan('sites.edit')
  return (
    <PageEmptyState
      icon={icon}
      title={title}
      description={line}
      action={
        canEdit
          ? { label: 'Install the script', href: SITE_SETTINGS, onClick: () => sessionStorage.setItem('pulse_active_site', siteId) }
          : undefined
      }
    />
  )
}
