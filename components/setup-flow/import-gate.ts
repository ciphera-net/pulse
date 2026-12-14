'use client'

// A site's history import waits for its first visit (R185, R186, 08-12-2026). With the setup flow's beta, a site brings
// in its history from another analytics tool only once Pulse has counted its first visit: a site that only imports
// would show old numbers and never its own, and the setup stands in for its dashboard until that visit. The server
// refuses such an import itself (pulse-backend's 409 `first_visit_required`); Settings, Data asks here so it offers no
// import the server would refuse. The setup module owns the beta and its rule, as it does for the dashboard
// (DashboardSetup.tsx), so the Data page reads no flag itself (components/settings/pages/data/__tests__/no-beta.test.ts).
import type { InstallStatus, Site } from '@/lib/api/sites'
import { useSettledFeature } from '@/lib/features'
import { useInstallStatus } from '@/lib/swr/dashboard'
import { useHeldBeta } from '@/components/settings/pages/general/AddressRow'
import { SETUP_FLOW_FLAG } from './flag'

/**
 * Pure: whether a new history import waits for the site's first visit. `true` with the beta on while the site has had
 * no visit (`never_installed`); `false` without the beta, and for a site that has had its first visit; `null` while
 * either fact is still on its way, so the page claims nothing yet. A status no read could give (both reads failed) is
 * taken as no wait: the page is then today's, and the server's refusal says the same line for a site with no visit.
 */
export function importWaitsFor({
  beta,
  status,
  reading,
}: {
  /** The team's setup flow beta; `null` while it is not known. */
  beta: boolean | null
  /** The site's install status: the live read, else the site record's. */
  status: InstallStatus | undefined
  /** A read that can still tell the status is on its way. */
  reading: boolean
}): boolean | null {
  // After the first visit an import may start, whatever the beta says.
  if (status !== undefined && status !== 'never_installed') return false
  if (beta === null) return null
  if (!beta) return false
  if (status === 'never_installed') return true
  return reading ? null : false
}

/**
 * `importWaitsFor` for one site, read as the dashboard reads it (DashboardSurface.tsx): the install status from the live
 * read (`useInstallStatus`, the dashboard's and the install banner's key, so no second request) with the site record as
 * its first frame. The beta is read as Settings, General reads it (useHeldBeta): held while the page is open, so the
 * import section never changes under a drawn page, and taken as off once the site is in and BETA_WAIT_MS has passed
 * with no answer, so a failed read of the betas never holds the page. Without the beta the status is never asked for.
 */
export function useImportWaitsForFirstVisit(siteId: string, site: Site | undefined, siteFailed: boolean): boolean | null {
  const beta = useHeldBeta(useSettledFeature(SETUP_FLOW_FLAG), site !== undefined || siteFailed)
  const live = useInstallStatus(beta === true ? siteId : undefined)
  const status = live.data?.install_status ?? site?.install_status
  const reading =
    (beta === true && live.available !== false && live.data === undefined && live.error === undefined) ||
    (site === undefined && !siteFailed)
  return importWaitsFor({ beta, status, reading })
}
