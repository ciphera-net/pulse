'use client'

// A site's history import waits for its first visit (R185, R186, 08-12-2026). A site brings in its history from another
// analytics tool only once Pulse has counted its first visit: a site that only imports would show old numbers and never
// its own, and the setup stands in for its dashboard until that visit. The server refuses such an import itself
// (pulse-backend's 409 `first_visit_required`); Settings, Data asks here so it offers no import the server would
// refuse. The setup module owns the rule, as it does for the dashboard (DashboardSetup.tsx).
import type { InstallStatus, Site } from '@/lib/api/sites'
import { useInstallStatus } from '@/lib/swr/dashboard'

/**
 * Pure: whether a new history import waits for the site's first visit. `true` while the site has had no visit
 * (`never_installed`); `false` for a site that has had its first visit; `null` while the status is still on its way,
 * so the page claims nothing yet. A status no read could give (both reads failed) is taken as no wait, and the
 * server's refusal says the same line for a site with no visit.
 */
export function importWaitsFor({
  status,
  reading,
}: {
  /** The site's install status: the live read, else the site record's. */
  status: InstallStatus | undefined
  /** A read that can still tell the status is on its way. */
  reading: boolean
}): boolean | null {
  // After the first visit an import may start.
  if (status !== undefined && status !== 'never_installed') return false
  if (status === 'never_installed') return true
  return reading ? null : false
}

/**
 * `importWaitsFor` for one site, read as the dashboard reads it (DashboardSurface.tsx): the install status from the live
 * read (`useInstallStatus`, the dashboard's and the install banner's key, so no second request) with the site record as
 * its first frame.
 */
export function useImportWaitsForFirstVisit(siteId: string, site: Site | undefined, siteFailed: boolean): boolean | null {
  const live = useInstallStatus(siteId)
  const status = live.data?.install_status ?? site?.install_status
  const reading =
    (live.available !== false && live.data === undefined && live.error === undefined) || (site === undefined && !siteFailed)
  return importWaitsFor({ status, reading })
}
