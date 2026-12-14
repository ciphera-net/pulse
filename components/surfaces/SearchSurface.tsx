'use client'

import { useCallback, useEffect } from 'react'
import { useSearchParams } from 'next/navigation'
import { useUrlDateRange, SEARCH_CONSOLE_MAX_DAYS } from '@/lib/hooks/useUrlDateRange'
import type { Period } from '@/lib/hooks/periodUrl'
import { fetchableRange } from '@/lib/dashboard/resolveRange'
import { useQueryParamsWriter } from '@/lib/hooks/useQueryParamsWriter'
import { MagnifyingGlass } from '@phosphor-icons/react'
import { canWrite, servesPage, useSiteScope } from '@/lib/scope/SiteScope'
import { NotShared } from '@/components/public/states'
import { IntegrationOffState } from '@/components/integrations/IntegrationStates'
import { useSite, useGSCStatus, useBingStatus, useDataWindow } from '@/lib/swr/dashboard'
import { SearchSkeleton } from '@/components/skeletons'
import { ErrorCard } from '@/components/ui/ErrorCard'
import { METRIC_ORDER, METRIC_LABEL } from '@/components/search/searchMetrics'
import { SearchPageV2 } from '@/components/search/v2/SearchPageV2'
import { tabTitle } from '@/lib/utils/tabTitle'

// ---------------------------------------------------------------------------
// Search: the instrument-panel layout. One range control (the picker), and the
// InstrumentPanel, where each metric row is both the figure and its chart strip,
// drawn in days for every range as the dashboard draws them (03-12-2026, R167:
// the Daily, Weekly and Monthly switch is gone). Table views live in SearchViews
// below, sharing the same URL-synced date state.
//
// SCOPE (PUL-34 Phase 2). The page reads its site from the SiteScope, never from
// the path, because /demo renders this same component in a public scope. A public
// scope reads only the routes the backend serves the sample site: the Search Console
// status and its reads (gsc/v2), and Bing's status, overview and daily totals (the site
// record and the data window besides). It never asks the member API anything, so no
// permission is read there. Every control that changes something is ABSENT, not
// disabled: connecting, and the links into settings. A share link on any other site is
// public-scoped and is not served this page at all (servesPage), so it says so and
// reads nothing.
// ---------------------------------------------------------------------------

/** The views the rebuilt Search page cannot show: a search engine has no data for today or yesterday yet, nor by
 * the hour (R190). */
const SEARCH_UNAVAILABLE: readonly Period[] = ['today', 'yesterday', 'realtime', '30m', '1h', '6h', '24h']
export default function SearchSurface() {
  const scope = useSiteScope()
  // Checked in this wrapper, before the page's hooks run, so an unserved scope reads nothing.
  if (!servesPage(scope, 'search')) return <NotShared scope={scope} />
  return <SearchConsolePage />
}

function SearchConsolePage() {
  const scope = useSiteScope()
  const siteId = scope.siteId
  const mayWrite = canWrite(scope)
  const searchParams = useSearchParams()
  const write = useQueryParamsWriter()
  // * Where a failed sync is fixed — a member only. A public visitor has no settings, and
  // * the provider's own error text is for members, who can act on it.
  const settingsHref = mayWrite ? '/settings/site/integrations' : undefined

  const { data: site } = useSite(siteId)
  const { data: gscStatus, error: gscStatusError, mutate: retryGscStatus } = useGSCStatus(siteId)
  const { data: bingStatus, error: bingStatusError, mutate: retryBingStatus } = useBingStatus(siteId)
  const connected = gscStatus?.connected
  // * Engine lives in the URL, so a Bing view survives a refresh and can be linked to. 'google' is the default and
  // * writes no param.
  const bingConnected = bingStatus?.connected ?? false
  const engineParam = searchParams.get('engine')
  // * Falls back to Google whenever Bing is not connected, so a stale ?engine=bing link after a
  // * disconnect renders the Google view instead of an empty panel with no explanation. A site with Bing and no
  // * Search Console opens on Bing (03-12-2026, S-F2): it opened on an empty Google view, and the engine control only
  // * shows when both are connected, so Bing was out of reach.
  const onlyBing = bingConnected && gscStatus?.connected === false
  const engine: 'google' | 'bing' = (engineParam === 'bing' && bingConnected) || onlyBing ? 'bing' : 'google'

  // Search Console retains ~480 days and its API accepts them, so this page
  // opts into the wider ceiling; every analytics page keeps the 366-day one. The data
  // window follows the ENGINE on screen: Google's and Bing's histories differ.
  const dataWindow = useDataWindow(siteId, engine === 'bing' ? 'search_bing' : 'search')
  const { dateRange, periodReady, picker } = useUrlDateRange({
    surface: engine === 'bing' ? 'search_bing' : 'search',
    window: dataWindow,
    maxDays: SEARCH_CONSOLE_MAX_DAYS,
    timezone: site?.timezone,
    // A search engine reports days late, so a trailing row ends on the newest day it has (Last 7 days is seven days
    // of data, as in Search Console), and the views it cannot show (today, yesterday, a live window: R190), carried in
    // from the dashboard or remembered, are read as the last 7 days.
    lateData: true,
    unavailable: SEARCH_UNAVAILABLE,
    fallback: '7' as const,
  })
  // Passed to the child panels too — their SWR keys null out on an empty date,
  // so they hold instead of fetching a range the user did not choose. All time travels
  // as the window's own DATES here, not as period=all: Search Console has no server
  // range cap (gscDateRange), so the dates are exactly what the server would resolve.
  const fetchRange = fetchableRange(periodReady, dateRange)

  const setEngine = useCallback(
    (e: string) => write({ engine: e === 'google' ? null : e }),
    [write],
  )

  // Document title
  useEffect(() => {
    const domain = site?.domain
    // One name for the page, as the sidebar and the crumb say it (R139, 03-12-2026).
    document.title = tabTitle(domain ? `Search · ${domain}` : 'Search')
  }, [site?.domain])

  // ─── Route-level state: a DEAD status check is a failure, stated as one ──
  // A persistently failing status request used to leave the skeleton up forever — a failed check must render an
  // error with a retry, never an infinite loading state. Checked BEFORE the skeleton gate: `undefined + error` means
  // SWR has given up, not "loading". Google's check gates the page; Bing's only where Google is not connected, as
  // Bing is then all the page could show (03-12-2026, S-F3: a failed Bing check hid Google's figures too). Anywhere
  // else a failed Bing check leaves Bing out.
  const bingCheckFailed = bingStatus === undefined && !!bingStatusError
  if ((gscStatus === undefined && gscStatusError) || (bingCheckFailed && gscStatus?.connected === false)) {
    return (
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 pb-8">
        <div className="mb-6">
          <h1 className="text-lg font-semibold text-white mb-1">Search</h1>
          <p className="text-sm text-neutral-400">
            Google Search performance, queries, and page rankings
          </p>
        </div>
        <ErrorCard
          title="Couldn't check the search connections"
          description={
            mayWrite
              ? 'Pulse could not check the search connections. Your data is intact.'
              : 'Pulse could not check the search connections.'
          }
          onRetry={() => {
            void retryGscStatus()
            void retryBingStatus()
          }}
        />
      </div>
    )
  }

  // ─── Skeleton only on the very first load ──
  if (gscStatus === undefined || (bingStatus === undefined && !bingCheckFailed)) {
    return <SearchSkeleton />
  }

  // ─── Not connected — the panel's shape, ghosted, with the CTA ──

  if (gscStatus && !gscStatus.connected && !bingConnected) {
    return (
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 pb-8">
        <div className="mb-6">
          <h1 className="text-lg font-semibold text-white mb-1">Search</h1>
          <p className="text-sm text-neutral-400">
            Google Search performance, queries, and page rankings
          </p>
        </div>
        <IntegrationOffState
          rails={METRIC_ORDER.map((key) => METRIC_LABEL[key])}
          icon={<MagnifyingGlass size={40} />}
          connect={{
            heading: 'Connect Google Search Console',
            body: 'See how your site performs in Google Search. View top queries, pages, click-through rates, and average position data.',
            actionLabel: 'Connect in Settings',
            href: '/settings/site/integrations',
            fallback: 'An owner or admin can connect it.',
          }}
          absent={{
            heading: 'Search Console is not connected',
            body: 'Search Console shows how this site performs in Google Search: queries, pages, click-through rates and average position.',
          }}
        />
      </div>
    )
  }

  // ─── Connected — main view ────────────────────────────────

  return (
    <SearchPageV2
      siteId={siteId}
      engine={engine}
      setEngine={setEngine}
      bingConnected={bingConnected && !!connected}
      picker={picker}
      range={fetchRange}
      gscStatus={gscStatus}
      mayWrite={mayWrite}
      settingsHref={settingsHref}
    />
  )
}
