'use client'

import { useCallback, useEffect } from 'react'
import { motion } from 'framer-motion'
import { DURATION_BASE, EASE_APPLE } from '@/lib/motion'
import { useSearchParams } from 'next/navigation'
import DateRangePicker from '@/components/ui/DateRangePicker'
import { useUrlDateRange, SEARCH_CONSOLE_MAX_DAYS } from '@/lib/hooks/useUrlDateRange'
import type { Period } from '@/lib/hooks/periodUrl'
import { fetchableRange } from '@/lib/dashboard/resolveRange'
import { useQueryParamsWriter } from '@/lib/hooks/useQueryParamsWriter'
import { MagnifyingGlass } from '@phosphor-icons/react'
import { canWrite, servesPage, useSiteScope } from '@/lib/scope/SiteScope'
import { NotShared } from '@/components/public/states'
import { IntegrationOffState } from '@/components/integrations/IntegrationStates'
import { useSite, useGSCStatus, useGSCOverview, useBingStatus, useDataWindow } from '@/lib/swr/dashboard'
import { SearchSkeleton } from '@/components/skeletons'
import InstrumentPanel from '@/components/search/InstrumentPanel'
import SearchViews from '@/components/search/SearchViews'
import BingPanel from '@/components/search/BingPanel'
import { SyncStatusLine } from '@/components/integrations/SyncStatusLine'
import { UpdatingChip } from '@/components/ui/UpdatingChip'
import { ErrorCard } from '@/components/ui/ErrorCard'
import { SegmentedControl } from '@ciphera-net/facet'
import { FAVICON_SERVICE_URL } from '@/lib/utils/favicon'
import { METRIC_ORDER, METRIC_LABEL } from '@/components/search/searchMetrics'
import { TermInfoTip } from '@/components/dashboard/MetricInfoTip'
import { useFeature } from '@/lib/features'
import { SearchPageV2 } from '@/components/search/v2/SearchPageV2'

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
// status and its eleven reads, and Bing's status, overview and daily totals (the site
// record and the data window besides). It never asks the member API anything, so no
// permission is read there. Every control that changes something is ABSENT, not
// disabled: connecting, and the links into settings. A share link on any other site is
// public-scoped and is not served this page at all (servesPage), so it says so and
// reads nothing.
// ---------------------------------------------------------------------------

const cascade = (delay: number) => ({
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: DURATION_BASE, ease: EASE_APPLE, delay },
})

// * The view switcher is the SAME twelve rows here as on every page (PULSE-20, owner
// * 25-09-2026 — replacing the providers' own exclusive vocabulary of 13-08). Rows the
// * providers cannot serve (Today and Yesterday, because Search Console reports each
// * day about two days late) are greyed with that reason, from the data window.

// * The engine control carries each engine's favicon through the same
// * same-origin proxy the referrer rows use — identity at a glance, no
// * third-party request from the authenticated app.
function engineLabel(domain: string, text: string) {
  return (
    <span className="flex items-center gap-1.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`${FAVICON_SERVICE_URL}?domain=${domain}&sz=32`} alt="" aria-hidden="true" className="size-3.5 rounded-none" onError={(e) => { e.currentTarget.style.display = 'none' }} />
      {text}
    </span>
  )
}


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
  // The rebuilt page (beta new-search): null until /me answers, and nothing gated is drawn until then.
  const newSearch = useFeature('new-search')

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
    // The rebuilt page (beta new-search): a search engine reports days late, so a trailing row ends on the newest day
    // it has (Last 7 days is seven days of data, as in Search Console), and the views it cannot show (today,
    // yesterday, a live window: R190), carried in from the dashboard or remembered, are read as the last 7 days.
    ...(newSearch ? { lateData: true, unavailable: SEARCH_UNAVAILABLE, fallback: '7' as const } : {}),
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
  const ENGINE_OPTIONS = [
    { value: 'google', label: engineLabel('google.com', 'Google') },
    { value: 'bing', label: engineLabel('bing.com', 'Bing') },
  ]
  const {
    data: overview,
    isLoading: overviewLoading,
    isValidating: overviewValidating,
    error: overviewError,
    mutate: retryOverview,
  } = useGSCOverview(siteId, newSearch === false ? fetchRange.start : '', newSearch === false ? fetchRange.end : '')

  // Document title
  useEffect(() => {
    const domain = site?.domain
    // One name for the page, as the sidebar and the crumb say it (R139, 03-12-2026).
    document.title = domain ? `Search · ${domain} | Pulse` : 'Search | Pulse'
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
  if (gscStatus === undefined || (bingStatus === undefined && !bingCheckFailed) || (connected && engine === 'google' && overview === undefined && overviewLoading)) {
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

  if (newSearch === null) return <SearchSkeleton />
  if (newSearch) {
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

  return (
    <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 pb-8">
      {/* Header */}
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold text-white">Search</h1>
          <p className="mt-1 text-sm text-neutral-400">
            {engine === 'bing'
              ? 'Daily clicks and impressions from Bing, Yahoo and DuckDuckGo.'
              : 'Google Search performance, queries, and page rankings'}
          </p>
          {/* The sync line follows the selected engine: showing Google's freshness beside Bing's
              numbers would attribute one engine's staleness to the other. */}
          {engine === 'bing'
            ? bingStatus && (
                <SyncStatusLine
                  status={bingStatus.status}
                  lastSyncedAt={bingStatus.last_synced_at}
                  errorMessage={mayWrite ? bingStatus.error_message : null}
                  settingsHref={settingsHref}
                />
              )
            : gscStatus && (
                <SyncStatusLine
                  status={gscStatus.status}
                  lastSyncedAt={gscStatus.last_synced_at}
                  errorMessage={mayWrite ? gscStatus.error_message : null}
                  settingsHref={settingsHref}
                />
              )}
          {/* Provenance: these days are the PROVIDER's own reporting days —
              the one instrument that cannot speak the site's timezone
              (22-08-2026 alignment design: Google/Bing serve nothing but
              whole days in their calendar beyond ~10 days back). Say so,
              in the CDN chip's grammar. The glyph carries the two most
              consequential facts a reader meets on this page: Bing's day is
              Bing's own timezone (bing_timezone_days), and Google's tiles and
              tables read two different syncs that will not sum
              (search_data_source_gate) — both stated once, here, before
              either surface below can surprise them. */}
          {(engine === 'bing' ? bingStatus : gscStatus) && (
            <p className="mt-1 flex items-center gap-1 text-xs text-neutral-600">
              {engine === 'bing'
                ? 'Bing reports its own days.'
                : 'Google reports its own days, about two days late.'}
              <TermInfoTip term={engine === 'bing' ? 'bing_timezone_days' : 'search_data_source_gate'} />
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Only when there is genuinely a choice. A one-option toggle is furniture. */}
          {bingConnected && connected && (
            <SegmentedControl
              aria-label="Search engine"
              value={engine}
              onChange={setEngine}
              options={ENGINE_OPTIONS}
            />
          )}
          <DateRangePicker {...picker} />
        </div>
      </div>

      {/* Bing: the same instrument with the metric set Bing honestly has — see BingPanel. */}
      {engine === 'bing' ? (
        <motion.div {...cascade(0)}>
          {/* fetchRange (from staging) gates the fetch until the period resolves — both engines use it. */}
          <BingPanel siteId={siteId} dateRange={fetchRange} />
        </motion.div>
      ) : (
      /* Content — the chip covers range changes, the ErrorCard covers failures */
      <div className="relative">
        <UpdatingChip active={overviewValidating && !!overview} className="-top-1 right-0" />
        {overviewError ? (
          <ErrorCard
            title="Couldn't load search data"
            description={
              mayWrite
                ? 'The Search Console request failed for this period. Your data is safe. Only loading it failed.'
                : 'The Search Console request failed for this period.'
            }
            onRetry={() => { void retryOverview() }}
          />
        ) : overview ? (
          <>
            {/* Instrument panel — each metric row is tile and strip at once */}
            <motion.div {...cascade(0)}>
              <InstrumentPanel siteId={siteId} dateRange={fetchRange} overview={overview} />
            </motion.div>

            {/* Six-view table system — queries / pages / countries / devices / days / opportunities */}
            <motion.div {...cascade(0.08)} className="mt-6">
              <SearchViews siteId={siteId} dateRange={fetchRange} />
            </motion.div>
          </>
        ) : null}
      </div>
      )}
    </div>
  )
}
