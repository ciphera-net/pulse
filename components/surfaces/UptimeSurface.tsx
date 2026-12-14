'use client'

import { siteDaysCaption } from '@/lib/utils/timezones'
import { useDisplayZone } from '@/lib/hooks/useDisplayZone'
import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { DURATION_BASE, EASE_APPLE } from '@/lib/motion'
import { Heartbeat } from '@phosphor-icons/react'
import { EmptyState } from '@/components/ui/EmptyState'
import { useCan } from '@/lib/auth/permissions'
import { InstrumentOffState } from '@/components/ui/InstrumentOffState'
import { useSite, useUptimeStatus, useUptimeIncidents, useUptimeChecks, useDataWindow } from '@/lib/swr/dashboard'
import { useLastDefined } from '@/lib/hooks/useLastDefined'
import { updateSite } from '@/lib/api/sites'
import type { UptimeIncident, UptimeMonitor, UptimeStatusResponse } from '@/lib/api/uptime'
import { formatRelativeTime } from '@/lib/utils/formatDate'
import { toast, Button } from '@ciphera-net/facet'
import { UptimeSkeleton, useMinimumLoading, useSkeletonFade } from '@/components/skeletons'
import DateRangePicker from '@/components/ui/DateRangePicker'
import { useUrlDateRange } from '@/lib/hooks/useUrlDateRange'
import { fetchableRange, serverResolvedPeriod } from '@/lib/dashboard/resolveRange'
import UptimePanel from '@/components/uptime/UptimePanel'
import IncidentsTable from '@/components/uptime/IncidentsTable'
import { ErrorCard } from '@/components/ui/ErrorCard'
import {
  UPTIME_METRIC_ORDER,
  UPTIME_METRIC_LABEL,
  UPTIME_POS,
  UPTIME_NEG,
  UPTIME_DEGRADED,
  UPTIME_UNSEEN,
  MONITOR_ADDRESS,
  MONITOR_USER_AGENT,
  fmtMs,
  fmtCheckTime,
  humanizeCause,
} from '@/components/uptime/uptimeMetrics'
import { TermInfoTip } from '@/components/dashboard/MetricInfoTip'
import { canWrite, servesPage, useSiteScope, type SiteScope } from '@/lib/scope/SiteScope'
import { NotShared } from '@/components/public/states'
import { StartsAtFirstEvent } from '@/components/monitoring/StartsAtFirstEvent'
import UptimeEmpty from '@/components/uptime/UptimeEmpty'
import { useSetupFlowBeta } from '@/components/setup-flow/first-visit'
import { useStartsAtFirstEvent } from '@/lib/swr/monitoring-default'
import dynamic from 'next/dynamic'
import { useFeature } from '@/lib/features'
import { tabTitle } from '@/lib/utils/tabTitle'

// Loaded only for a team with the beta: today's page and its bundle carry none of the new page's code.
const UptimeModulePage = dynamic(() => import('@/components/uptime/module/UptimeModulePage'), { loading: () => <UptimeSkeleton /> })

/** The Uptime module (Pulse/docs/plans/07-12-2026-uptime-module-build-plan.md): its page, for a team with the beta. */
export const UPTIME_MODULE_FLAG = 'uptime-module'

// ---------------------------------------------------------------------------
// Uptime — the instrument-panel layout. One range control (the view switcher's
// twelve rows, shared by every page — no sub-day rows, since the API is
// day-granular: the #742 "Last 1 hour renders a whole day" defect), the
// UptimePanel where each metric row is tile and strip at once, the incident
// ledger, and the monitor strip. All day/hour bucketing is the server's, in
// the SITE's timezone (22-08-2026 alignment — supersedes decision D5; days
// older than the raw-check retention stay UTC-bucketed and the panel labels
// that boundary).
//
// One page, two audiences (PUL-34). A member's scope is the page as it always
// was. The demo's public scope draws the same page read-only: every control
// that writes (enable, disable, the set-up states) is ABSENT, not disabled, and
// the reads are the public routes that mirror the member ones (status,
// incidents, a monitor's response times and checks). A share link's scoped reads
// never include this page, so under a scoped scope it says so up front.
// ---------------------------------------------------------------------------

const cascade = (delay: number) => ({
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: DURATION_BASE, ease: EASE_APPLE, delay },
})

// ─── Header status line (the SyncStatusLine grammar, for the checker) ──

type SiteUptimeStatus = UptimeStatusResponse['status']

const STATUS_LINE: Record<SiteUptimeStatus, { label: string; color: string; tone?: string }> = {
  operational: { label: 'Operational', color: UPTIME_POS },
  degraded: { label: 'Degraded', color: UPTIME_DEGRADED, tone: UPTIME_DEGRADED },
  down: { label: 'Down', color: UPTIME_NEG, tone: UPTIME_NEG },
  // The monitor ran and something answered in the site's place (a bot check, a refusal). Neither good nor bad:
  // a neutral dot, and the words in the page's own quiet grey.
  inconclusive: { label: "Couldn't check", color: UPTIME_UNSEEN },
}

function UptimeStatusLine({ monitor, status }: { monitor: UptimeMonitor; status: SiteUptimeStatus }) {
  const cadence = `checked every ${Math.round(monitor.check_interval_seconds / 60)} minutes`
  if (monitor.last_status === 'unknown') {
    return (
      <p className="mt-1.5 flex items-center gap-1.5 text-xs text-neutral-500">
        <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-neutral-600" />
        Waiting for the first check · {cadence}
      </p>
    )
  }
  // A status this build does not know (the server is newer) reads as its plain word in the neutral tone: it must
  // never take the page down, which an unguarded lookup did for any value outside the three of before 23-11-2026.
  const s = STATUS_LINE[status] ?? { label: String(status), color: UPTIME_UNSEEN }
  return (
    <p className="mt-1.5 flex items-center gap-1.5 text-xs text-neutral-500">
      <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: s.color }} />
      <span style={s.tone ? { color: s.tone } : undefined} className={s.tone ? undefined : 'text-neutral-400'}>
        {s.label}
      </span>
      {monitor.last_response_time_ms != null && monitor.last_checked_at && (
        <span className="tabular-nums">
          · last check {fmtMs(monitor.last_response_time_ms)}, {formatRelativeTime(monitor.last_checked_at)}
        </span>
      )}
      <span>· {cadence}</span>
    </p>
  )
}

// ─── "Couldn't check": what happened, and how to let the monitor through ──

/**
 * Shown while the monitor's confirmed status is "couldn't check". The reason comes from the open episode (the
 * check that confirmed it): a bot check, a refusal, or a redirect to another address. The page's rule for colour
 * holds here too: a small neutral dot and plain words, never a tinted panel.
 */
function CouldntCheckNote({ episode, url }: { episode: UptimeIncident | undefined; url: string }) {
  const message = episode?.first_error_message ?? ''
  const code = episode?.first_status_code ?? null
  const bot = message.match(/^bot check: ([a-z ]+) /)
  const elsewhere = message.match(/^redirect not followed: \d+ to (\S+)/)
  const cause = humanizeCause(episode?.first_error_message ?? null, code)

  let what: React.ReactNode
  if (bot) {
    what = `${cause ?? 'A bot check answered'} in place of your site.`
  } else if (elsewhere || message.startsWith('redirect not followed')) {
    what = (
      <>
        <span className="font-mono text-neutral-300">{url}</span> sends visitors on to{' '}
        {elsewhere ? <span className="font-mono text-neutral-300">{elsewhere[1]}</span> : 'another address'}. Pulse checks
        only your site&apos;s own address, so it never saw the page they land on.
      </>
    )
  } else if (code === 429) {
    what = 'Your site is rate-limiting our monitor (429).'
  } else if (code != null) {
    what = `Your site is refusing our monitor (${code}).`
  } else {
    what = 'Something answered our monitor in place of your site.'
  }
  const redirect = Boolean(elsewhere) || message.startsWith('redirect not followed')

  return (
    <div data-uptime-note="couldnt-check" className="mb-6 rounded-none border border-border bg-card px-4 py-3">
      <p className="flex items-center gap-2 text-sm font-medium text-white">
        <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: UPTIME_UNSEEN }} />
        Pulse couldn&apos;t check this site
      </p>
      <p className="mt-1.5 text-sm text-neutral-400">
        {what} Checks like these say nothing about your site, so they count neither for nor against your uptime.
      </p>
      {!redirect && (
        <p className="mt-1.5 text-sm text-neutral-400">
          To let the monitor through, allow the address{' '}
          <span className="whitespace-nowrap font-mono text-neutral-300">{MONITOR_ADDRESS}</span> in your firewall. In
          Cloudflare that is an IP Access rule with the action Allow. The monitor identifies itself as{' '}
          <span className="whitespace-nowrap font-mono text-neutral-300">{MONITOR_USER_AGENT}</span>.
        </p>
      )}
    </div>
  )
}

// ─── Recent checks (compact log under the ledger) ─────────────────

const CHECK_DOT: Record<string, string> = {
  up: UPTIME_POS,
  degraded: UPTIME_DEGRADED,
  down: UPTIME_NEG,
  inconclusive: UPTIME_UNSEEN,
}

function RecentChecks({ siteId, monitorId, timezone, timeoutSeconds }: { siteId: string; monitorId: string | undefined; timezone: string | null; timeoutSeconds?: number }) {
  const { data: checks } = useUptimeChecks(siteId, monitorId, 20)
  if (!checks || checks.length === 0) return null
  return (
    <div className="rounded-none border border-border bg-card">
      <div className="flex h-10 items-center justify-between border-b border-border px-4">
        <span className="flex items-center gap-1 text-sm font-medium text-white">
          Recent checks
          <TermInfoTip term="recent_checks" />
        </span>
        <span className="text-xs text-neutral-500">last {checks.length}</span>
      </div>
      <div className="max-h-64 overflow-y-auto">
        {checks.map((c) => (
          <div key={c.id} className="flex h-8 items-center px-3 text-xs hover:bg-neutral-800/40">
            {/* Dot = CONFIRMED status, same convention as every aggregate on
                the page; a grace-period blip must not show red against a
                100% availability rail. */}
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ background: CHECK_DOT[c.effective_status ?? c.status] ?? '#737373' }}
            />
            <span className="ml-2.5 shrink-0 tabular-nums text-neutral-300">{fmtCheckTime(c.checked_at, timezone)}</span>
            {/* Why a check did not come back healthy, in the ledger's own words; the checker's verbatim line is
                the tooltip. Sans, like every sentence on the page: it is not code. */}
            {c.error_message && (
              <span title={c.error_message} className="ml-3 min-w-0 flex-1 truncate text-neutral-500">
                {humanizeCause(c.error_message, c.status_code, timeoutSeconds)}
              </span>
            )}
            {!c.error_message && <span className="min-w-0 flex-1" />}
            {/* A status code is a number: tabular figures, never monospace. */}
            <span className="ml-3 w-12 shrink-0 text-right tabular-nums text-neutral-400">{c.status_code ?? '—'}</span>
            <span className="ml-3 w-16 shrink-0 text-right tabular-nums text-neutral-300">
              {c.response_time_ms == null ? '—' : fmtMs(c.response_time_ms)}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

// ─── Scopes that cannot show the page, and the visitor's empty states ──

/**
 * Whether this scope may show Uptime at all. 🔑 Decided BEFORE any read, so a scope that
 * cannot show the page says so instead of holding a skeleton for requests that can only
 * fail: a share link's scoped reads (`scoped`) are five routes and none of them is
 * Uptime's, and a scope whose site did not share the page has no such route either.
 */

function UptimeTitle() {
  return (
    <div className="mb-6">
      <h1 className="mb-1 text-lg font-semibold text-neutral-200">Uptime</h1>
      <p className="text-sm text-neutral-400">Availability, response time and incident history</p>
    </div>
  )
}

/** Where a visitor's page has nothing to draw, in Pulse's one empty state (R57). Nothing here can be set up from this view. */
function UptimeNothingYet({ reason }: { reason: string }) {
  return (
    <div className="rounded-none border border-border bg-card">
      <EmptyState icon={<Heartbeat />} title="No uptime data yet" description={reason} />
    </div>
  )
}

// ─── Page ─────────────────────────────────────────────────────────

export default function UptimeSurface() {
  const scope = useSiteScope()
  if (!servesPage(scope, 'uptime')) return <NotShared scope={scope} />
  return <UptimePage scope={scope} />
}

function UptimePage({ scope }: { scope: SiteScope }) {
  // The viewer's own permission is not enough: a public scope never writes, whoever is
  // looking at it (a signed-in member can open the demo too).
  const publicView = !canWrite(scope)
  const mayManage = useCan('uptime.manage')
  const canEdit = !publicView && mayManage
  const siteId = scope.siteId
  // The Uptime module's page (beta uptime-module). Null until /me answers, so neither page flashes; a public page (the
  // demo, a share link) is never offered a beta and keeps this one.
  const modulePage = useFeature(UPTIME_MODULE_FLAG)

  const { data: site, error: siteError, mutate: mutateSite } = useSite(siteId)
  // Before the site's first event, in a team with the beta, monitoring starts by itself: the off state says so.
  const startsAtFirstEvent = useStartsAtFirstEvent(site)
  // The setup flow's beta: that state is drawn on the page's skeleton (look E1, components/ui/SkeletonNote).
  const e1 = useSetupFlowBeta()
  const dataWindow = useDataWindow(siteId, 'uptime')
  const { period, dateRange, periodReady, picker } = useUrlDateRange({
    surface: 'uptime',
    window: dataWindow,
    timezone: site?.timezone,
    retentionMonths: site?.data_retention_months,
    daysCaption: siteDaysCaption(site?.timezone),
  })
  // Incident starts and check stamps are instants: they follow the person's
  // display preference. UptimePanel's days and buckets stay the site's calendar.
  const displayZone = useDisplayZone(site?.timezone)

  // Gated: a placeholder range must not fetch. Uptime's two hooks keyed on
  // siteId ALONE, so an empty range used to fetch anyway; they now require
  // dates (see lib/swr/dashboard.ts). The range arrives site-anchored from
  // useUrlDateRange (19-09-2026); the old presetZoneRange re-anchor is gone.
  const apiRange = useMemo(
    () => fetchableRange(periodReady, dateRange),
    [periodReady, dateRange],
  )
  const allPeriod = serverResolvedPeriod(periodReady, period)
  const {
    data: uptimeData,
    isLoading,
    error: uptimeError,
    mutate: mutateUptime,
  } = useUptimeStatus(siteId, apiRange.start, apiRange.end, allPeriod)
  const { data: incidentsData, error: incidentsError } = useUptimeIncidents(siteId, apiRange.start, apiRange.end, allPeriod)
  const [toggling, setToggling] = useState(false)

  // * Single monitor from the auto-managed uptime system. The monitor and its status right now are the site's, not the
  // * range's: a new range re-reads the figures (the panel's own reads show their loading shapes) while the page keeps
  // * who is being watched, instead of falling to "Setting up the monitor…" for the wait (08-12-2026). The range's own
  // * figure here (`utc_days_before`) is read from the live answer only.
  const statusShown = useLastDefined(uptimeData, siteId)
  const monitor = statusShown?.monitors?.[0]?.monitor ?? null
  const overallStatus = statusShown?.status ?? 'operational'
  // The stretch the monitor cannot see the site right now, if any: it carries the reason the note explains.
  const unseenNow = incidentsData?.incidents?.find((i) => i.ended_at == null && i.status === 'inconclusive')

  const handleToggleUptime = async (enabled: boolean) => {
    if (!site) return
    setToggling(true)
    try {
      await updateSite(site.id, {
        name: site.name,
        timezone: site.timezone,
        is_public: site.is_public,
        excluded_paths: site.excluded_paths,
        uptime_enabled: enabled,
      })
      mutateSite()
      mutateUptime()
      toast.success(enabled ? 'Uptime monitoring enabled' : 'Uptime monitoring disabled')
    } catch {
      toast.error('Failed to update uptime monitoring')
    } finally {
      setToggling(false)
    }
  }

  useEffect(() => {
    if (site?.domain) document.title = tabTitle(`Uptime · ${site.domain}`)
  }, [site?.domain])

  // The status request is not made until the view's range is known (`periodReady`), so
  // until then there is neither data nor a failure to report. A visitor's page often opens
  // cold (a deep link, a reload) and must not be told "no uptime data yet" about a request
  // that has not started. A member's page has the same instant and shows its set-up note
  // for it; that is left as it was.
  const awaitingView = publicView && !periodReady
  // The whole-page skeleton is for the first answer only: after it, a new range keeps the page and its picker, and the
  // parts that wait show their own loading shapes.
  const showSkeleton = useMinimumLoading((isLoading || awaitingView) && !statusShown)
  const fadeClass = useSkeletonFade(showSkeleton)

  if (showSkeleton) return <UptimeSkeleton />
  // F8, propagated from the dashboard: a failed site request is a FAILURE,
  // stated as one — only an actual 404 earns "Site not found". Anything else
  // gets the estate's one error device; still in flight keeps the skeleton.
  if (!site) {
    const status = (siteError as { status?: number } | undefined)?.status
    if (siteError && status !== 404) {
      return (
        <div className="mx-auto w-full max-w-7xl px-4 pb-8 sm:px-6">
          <div className="mb-6">
            <h1 className="text-lg font-semibold text-white">Uptime</h1>
            <p className="mt-1 text-sm text-neutral-400">Availability, response time and incident history</p>
          </div>
          <ErrorCard
            title="Couldn't load uptime"
            description={
              publicView
                ? 'The site request failed.'
                : 'The site request failed. Your monitoring is unaffected.'
            }
            onRetry={() => {
              void mutateSite()
            }}
          />
        </div>
      )
    }
    if (!siteError) return <UptimeSkeleton />
    return <div className="p-8 text-neutral-500">Site not found</div>
  }

  // ─── Disabled — the panel's shape, ghosted, with the CTA ──────

  if (!site.uptime_enabled) {
    // A public view has no one to enable it: say there is nothing yet, offer nothing.
    if (publicView) {
      return (
        <div className={`mx-auto w-full max-w-7xl px-4 pb-8 sm:px-6 ${fadeClass}`}>
          <UptimeTitle />
          <UptimeNothingYet reason="Uptime monitoring is off for this site." />
        </div>
      )
    }
    // Not known yet whether it starts by itself: hold the skeleton rather than show "is off" and swap it.
    if (startsAtFirstEvent === null) return <UptimeSkeleton />
    if (startsAtFirstEvent.uptime) {
      return (
        <div className={`mx-auto w-full max-w-7xl px-4 pb-8 sm:px-6 ${fadeClass}`}>
          <UptimeTitle />
          <StartsAtFirstEvent
            siteId={site.id}
            icon={<Heartbeat />}
            title="Uptime monitoring turns on by itself"
            line={`As soon as ${site.domain} sends its first event, Pulse starts checking https://${site.domain} every 5 minutes and emails you if it goes down.`}
            skeleton={e1 ? (note) => <UptimeEmpty note={note} /> : undefined}
          />
        </div>
      )
    }
    return (
      <div className={`mx-auto w-full max-w-7xl px-4 pb-8 sm:px-6 ${fadeClass}`}>
        <div className="mb-6">
          <h1 className="mb-1 text-lg font-semibold text-neutral-200">Uptime</h1>
          <p className="text-sm text-neutral-400">Availability, response time and incident history</p>
        </div>
        <InstrumentOffState
          rails={UPTIME_METRIC_ORDER.map((key) => UPTIME_METRIC_LABEL[key])}
          icon={<Heartbeat size={40} />}
          heading="Uptime monitoring is off"
          body={
            <>
              Check <span className="font-mono text-neutral-300">https://{site.domain}</span> every 5 minutes for
              availability and response time, with an incident history and alerts by email.
            </>
          }
          canAct={canEdit}
          action={{
            label: toggling ? 'Enabling…' : 'Enable uptime monitoring',
            onClick: () => handleToggleUptime(true),
            disabled: toggling,
          }}
        />
      </div>
    )
  }

  // ─── Enabled, with the beta: the Uptime module's page ─────────

  if (modulePage === null && !publicView) return <UptimeSkeleton />
  if (modulePage) {
    return (
      <div className={fadeClass}>
        <UptimeModulePage site={site} range={apiRange} apiPeriod={allPeriod} picker={picker} canManage={canEdit} />
      </div>
    )
  }

  // ─── Enabled — the instrument ─────────────────────────────────

  return (
    <div className={`mx-auto w-full max-w-7xl px-4 pb-8 sm:px-6 ${fadeClass}`}>
      {/* Header */}
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold text-neutral-200">Uptime</h1>
          <p className="mt-1 text-sm text-neutral-400">Availability, response time and incident history</p>
          {monitor && <UptimeStatusLine monitor={monitor} status={overallStatus} />}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DateRangePicker {...picker} />
          {canEdit && (
            <Button variant="chrome" size="toolbar" onClick={() => handleToggleUptime(false)} isLoading={toggling}>
              Disable monitoring
            </Button>
          )}
        </div>
      </div>

      {monitor ? (
        <>
          {overallStatus === 'inconclusive' && <CouldntCheckNote episode={unseenNow} url={monitor.url} />}
          <motion.div {...cascade(0)}>
            <UptimePanel
              siteId={siteId}
              monitor={monitor}
              dateRange={apiRange}
              period={period}
              apiPeriod={allPeriod}
              incidents={incidentsError ? undefined : incidentsData?.incidents}
              incidentsLoading={!incidentsData && !incidentsError}
              timezone={site?.timezone ?? null}
              utcDaysBefore={uptimeData?.utc_days_before}
              publicView={publicView}
            />
          </motion.div>

          <motion.div {...cascade(0.08)} className="mt-6">
            <IncidentsTable
              incidents={incidentsError ? undefined : incidentsData?.incidents}
              error={!!incidentsError}
              timeoutSeconds={monitor.timeout_seconds}
              timezone={displayZone.zone}
            />
          </motion.div>

          <motion.div {...cascade(0.14)} className="mt-6">
            <RecentChecks siteId={siteId} monitorId={monitor.id} timezone={displayZone.zone} timeoutSeconds={monitor.timeout_seconds} />
          </motion.div>
        </>
      ) : uptimeError && !uptimeData ? (
        // * A failed status request is an ERROR, not a setup state — reporting
        // * it as "setting up" would be a false success (review finding).
        <ErrorCard
          title="Couldn't load uptime status"
          description={
            publicView
              ? 'The uptime request failed.'
              : 'The uptime request failed. Your monitoring is unaffected.'
          }
          onRetry={() => { void mutateUptime() }}
        />
      ) : publicView ? (
        <UptimeNothingYet reason="No monitor has reported for this site." />
      ) : (
        // * Enabled moments ago — the monitor row exists after the toggle's
        // * auto-create, but a fresh SWR read may not carry it yet.
        <div className="rounded-none border border-border bg-card">
          <EmptyState icon={<Heartbeat />} title="Setting up the monitor…" description="The first check lands within a minute." />
        </div>
      )}
    </div>
  )
}
