'use client'

import type { ReactNode } from 'react'
import { useCan } from '@/lib/auth/permissions'
import { useFeature } from '@/lib/features'
import { PageEmptyState } from '@/components/ui/PageEmptyState'
import { SETUP_FLOW_FLAG, addScriptHref } from '@/components/setup-flow/flag'

/**
 * Where the tracking script is installed. The settings page reads which site from `pulse_active_site`, as the install
 * banner's link does (InstallBanner, CardEmptyState): set it before navigating, or the page opens on whichever site was
 * remembered last.
 */
const SITE_SETTINGS = '/settings/site/general'

/**
 * The one way the beta's "turns on by itself" states bring a site's first event closer: installing the script. Only
 * people who can edit the site get it, as on the install banner. The Uptime and Performance pages and their dashboard
 * widgets (option A, picked 03-12-2026) all take it from here, so the label, the page and the site it opens on are one.
 * With the setup flow's beta it opens the site's dashboard, which is the setup until the first visit (R156).
 */
export function useInstallScriptAction(siteId: string): { label: string; href: string; onClick?: () => void } | undefined {
  const canEdit = useCan('sites.edit')
  const setupFlow = useFeature(SETUP_FLOW_FLAG) === true
  if (!canEdit) return undefined
  if (setupFlow) return { label: 'Install the script', href: addScriptHref(siteId) }
  return { label: 'Install the script', href: SITE_SETTINGS, onClick: () => sessionStorage.setItem('pulse_active_site', siteId) }
}

/**
 * The Uptime and Performance pages before the site's first event, in a team with the beta monitoring-on-by-default
 * (option B, picked 02-12-2026): Pulse's one empty state alone on the page, centred, saying the feature turns on by
 * itself when the first event arrives, and one way to bring that event closer: installing the script.
 */
export function StartsAtFirstEvent({ siteId, icon, title, line }: { siteId: string; icon: ReactNode; title: string; line: string }) {
  const action = useInstallScriptAction(siteId)
  return <PageEmptyState icon={icon} title={title} description={line} action={action} />
}
