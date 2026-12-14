'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getLastSiteId, markSessionEntered, entryRedirectTarget } from '@/lib/last-site'
import { restoreSite, type Site } from '@/lib/api/sites'
import { useSites, useSitesOverview, useDeletedSites, useRefreshSiteLists } from '@/lib/swr/sites'
import { useSubscription } from '@/lib/swr/dashboard'
import { useTeamSwitchPending } from '@/lib/auth/teamSwitchPending'
import FleetHeader, { type SiteCap } from '@/components/sites/FleetHeader'
import SitesDeck from '@/components/sites/SitesDeck'
import DeletedSitesList from '@/components/sites/DeletedSitesList'
import { oneSiteTarget } from '@/components/sites/oneSite'
import DeleteSiteModal from '@/components/sites/DeleteSiteModal'
import { toast, getAuthErrorMessage } from '@ciphera-net/facet'
import { useCan } from '@/lib/auth/permissions'
import { siteLimitOf } from '@/lib/plans'
import { SitesListSkeleton, useMinimumLoading, useSkeletonFade } from '@/components/skeletons'
import { EmptyState } from '@/components/ui/EmptyState'
import { GitHubSitesNotice } from '@/components/sites/github-edition'
import { Globe } from '@phosphor-icons/react'

export default function HomeDashboard() {
  const router = useRouter()
  const { sites, isLoading: sitesLoading } = useSites()
  // * The cards' data arrives in ONE batched request (visitors over 7 days and
  // * the 7 before, the daily series, install + uptime status). The former
  // * per-site Promise.allSettled stats fan-out is gone with it.
  const { overviewBySite, overviewError, mutate: mutateOverview } = useSitesOverview()
  // * The "Scheduled for deletion" list below. An SWR key (lib/swr/sites.tsx),
  // * not local state, so it is reachable from outside this component: a soft
  // * delete confirmed on the site's own settings page commits here, through
  // * useRefreshSiteLists, well after this page may have been navigated to
  // * and mounted fresh (PUL-28).
  const { deletedSites, isLoading: deletedLoading } = useDeletedSites()
  const refreshSiteLists = useRefreshSiteLists()
  // * The account menu's switch passes through this page before it switches (pulse#1154). While it is under way the
  // * lists below are the team being LEFT, so neither redirect acts on them: the one-site rule opened the old team's
  // * only site, and the switch landed on it (02-12-2026, lib/auth/teamSwitchPending.ts). Both decide once the switch
  // * has cleared the cache and the new team's lists are in.
  const switching = useTeamSwitchPending()
  // * Back from GitHub with no request (`?github=`, the GitHub App connection's screen 9): the page says so in a line
  // * above the sites, so neither redirect below takes the person away from it. Read once, before the line takes the
  // * value out of the address.
  const [heldForGitHub] = useState(() => GitHubSitesNotice !== null && typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('github'))
  // * The Your Sites page (24-11-2026, every team since 30-11-2026; plan
  // * Pulse/docs/plans/23-11-2026-your-sites-page-overhaul-plan.md).
  // * R124: a team with ONE site goes straight to its dashboard, decided once both lists are in (a site waiting to be
  // * deleted keeps the page, where it can be restored). Computed in render so the list never flashes before it.
  const oneSite = !heldForGitHub && !switching && !sitesLoading && !deletedLoading
    ? oneSiteTarget(sites.map((s) => s.id), deletedSites.length)
    : null
  const deciding = sitesLoading || deletedLoading
  // * The plan, through its SWR key (01-12-2026): a team switch clears and refetches every mounted key, so the cap
  // * follows the new team. It was local state read once on mount, so a switch made while this page was open kept the
  // * previous team's plan, and the menu's switch has gone through this page since pulse#1154.
  const { data: subscription, error: subscriptionError } = useSubscription()
  const [permanentDeleteSiteModal, setPermanentDeleteSiteModal] = useState<Site | null>(null)
  // * null = redirect decision pending (hold the skeleton, don't flash the list)
  const [entryRedirect, setEntryRedirect] = useState<string | null | false>(sitesLoading ? null : false)

  // * App entry lands on the last-visited site, once per browser session.
  // * The decision waits for the sites list so the remembered id is validated
  // * against current access (deleted site / revoked role shows the list).
  // * Not while a team switch is under way (above): it decides when the switch ends, on the new team's list.
  useEffect(() => {
    if (sitesLoading || switching) return
    const entered = markSessionEntered()
    const target = heldForGitHub ? null : entryRedirectTarget(getLastSiteId(), sites.map((s) => s.id), entered)
    setEntryRedirect(target ?? false)
    if (target) router.replace(`/sites/${target}`)
  }, [sitesLoading, switching]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (oneSite) router.replace(`/sites/${oneSite}`)
  }, [oneSite]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    if (params.get('subscribed') === '1') {
      toast.success('Your subscription is active. You can add sites and start tracking.')
      params.delete('subscribed')
      const newUrl = params.toString() ? `${window.location.pathname}?${params}` : window.location.pathname
      window.history.replaceState({}, '', newUrl)
    }
  }, [])

  // Restore stays one click (ruling 4: small reversible actions need no hold).
  const handleRestore = async (id: string) => {
    try {
      await restoreSite(id)
      toast.success('Site restored')
      refreshSiteLists()
    } catch (error: unknown) {
      toast.error(getAuthErrorMessage(error) || 'Failed to restore site')
    }
  }

  const handlePermanentDelete = (id: string) => {
    const site = deletedSites.find((s) => s.id === id)
    if (site) setPermanentDeleteSiteModal(site)
  }

  // * Match the skeleton-with-minimum-display-time pattern used across site
  // * pages (behavior, journeys, funnels, etc.). useMinimumLoading keeps the
  // * skeleton visible for >=300ms once shown to prevent flicker on fast loads.
  const canCreateSite = useCan('sites.create')
  const showSkeleton = useMinimumLoading(sitesLoading && sites.length === 0)
  const fadeClass = useSkeletonFade(showSkeleton)

  // * Nothing is counted against a guess: no cap while the plan loads, and none when it could not be read. A team with no
  // * subscription at all (null: the Community Edition) has no cap.
  const siteCap: SiteCap = subscription
    ? capFor(siteLimitOf(subscription))
    : subscription === null || subscriptionError ? { kind: 'none' } : { kind: 'loading' }
  const atLimit = siteCap.kind === 'limit' && sites.length >= siteCap.limit
  // * null while the list is being read (first load, or after a team switch cleared it): no "0/5" in the meantime.
  const siteCount = sitesLoading && sites.length === 0 ? null : sites.length

  return (
    <div className={`w-full max-w-7xl mx-auto px-4 sm:px-6 pb-8 ${fadeClass}`}>
      <FleetHeader siteCount={siteCount} siteCap={siteCap} canCreate={canCreateSite} />
      {GitHubSitesNotice && <GitHubSitesNotice />}
      {atLimit && deletedSites.length > 0 && (
        <p className="-mt-3 mb-4 text-sm text-neutral-400">
          You have a site pending deletion. Restore it or permanently delete it to free the slot.
        </p>
      )}

      {showSkeleton || entryRedirect !== false || deciding || oneSite ? (
        /* also held while the entry redirect is pending or in flight, until both
           lists are in, and while a one-site team is on its way to its site
           (R124), so the list never flashes before navigation */
        <SitesListSkeleton rows={4} />
      ) : sites.length === 0 ? (
        // Pulse's one empty state (R57, 16-11-2026), in a card like the sites it waits for.
        <div className="mb-8 rounded-none border border-border bg-card">
          <EmptyState
            icon={<Globe />}
            title="No sites yet"
            description="Connect a domain to start collecting privacy-friendly analytics. You can add more sites later from the dashboard."
            action={canCreateSite ? { label: 'New site', href: '/sites/new' } : undefined}
          />
        </div>
      ) : (
        <SitesDeck
          sites={sites}
          overviewBySite={overviewBySite}
          overviewError={!!overviewError}
          onRetryOverview={() => mutateOverview()}
        />
      )}

      <DeleteSiteModal
        open={!!permanentDeleteSiteModal}
        onClose={() => setPermanentDeleteSiteModal(null)}
        siteName={permanentDeleteSiteModal?.name || ''}
        siteDomain={permanentDeleteSiteModal?.domain || ''}
        siteId={permanentDeleteSiteModal?.id || ''}
        permanentOnly
      />

      <DeletedSitesList sites={deletedSites} onRestore={handleRestore} onDeleteNow={handlePermanentDelete} />
    </div>
  )
}

function capFor(limit: number | null): SiteCap {
  return limit == null ? { kind: 'none' } : { kind: 'limit', limit }
}
