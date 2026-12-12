'use client'
// The Uptime module's page (beta uptime-module; plan Pulse/docs/plans/07-12-2026-uptime-module-build-plan.md, phase 1;
// design record Pulse/docs/plans/23-11-2026-uptime-overhaul-plan.md). The lab's round 5 page as picked
// (Pulse/docs/data/23-11-2026-uptime-page/lab/round/v5/UptimeV5.tsx, variant C), drawn from the site's real checks:
//   R14  a check picker at the start of the top bar (each check's favicon), and a picked check is the whole page
//   R9   its row of status.ciphera.net's tiles, the last 90 site days whatever the page's dates
//   R12  Response time (the deck's figures), the lists (Incidents and Checks on tabs, beside the places), When it is slow
//   R15  the add check popup;  R16 to R18  an incident opens in a popup over the check
//   R34  a check's actions: the new Funnels page's actions line on top of its tiles (Edit check, Pause, Delete)
//   R19 to R21  planned work (phase 5): Plan maintenance beside Add check, its popup, the Maintenance tab, the status
//        line while work goes on, and a planned day's label on the tiles
//   R32, R37, R38  a domain expiry check (phase 3): its actions line on top of ONE card (DomainCard), its word in the
//        top bar (ExpiryNow), and no date picker: nothing on it follows the dates
// The picked check is in the address (?check=<id>), so a reload or a shared link opens the same check.
//
// Shown only to a team with the beta (components/surfaces/UptimeSurface.tsx decides); a public page (the demo, a share
// link) keeps today's page until the release.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useSWRConfig } from 'swr'
import { Globe, Heartbeat, Pause, PencilSimple, Play, Plus, Trash, Wrench } from '@phosphor-icons/react'
import { EntityPicker, buttonVariants, toast } from '@ciphera-net/facet'
import DateRangePicker from '@/components/ui/DateRangePicker'
import FrameToolbar from '@/components/dashboard/FrameToolbar'
import { ErrorCard } from '@/components/ui/ErrorCard'
import { EmptyState } from '@/components/ui/EmptyState'
import { SkeletonCard } from '@/components/skeletons'
import { DashboardFrameProvider } from '@/lib/dashboard/frame'
import { FRAME_SURFACE } from '@/lib/dashboard/frameClasses'
import { useSubscription, useUptimeIncidents, useUptimeStatus } from '@/lib/swr/dashboard'
import { uptimeMaxPlaces, uptimeMinIntervalSeconds, uptimePlacesFor } from '@/lib/plans'
import { previousDateRange } from '@/lib/hooks/periodUrl'
import { useDisplayZone } from '@/lib/hooks/useDisplayZone'
import { alertsOffLine, checkInputOf, deleteUptimeCheck, heartbeatAddress, updateUptimeCheck, type UptimeMonitor, type UptimePeriodToken } from '@/lib/api/uptime'
import { UPTIME_NEG } from '@/lib/ui/state-colors'
import type { UptimeStatusPageView } from '@/lib/api/statusPage'
import { useDeferredRemoval } from '@/lib/hold/useDeferredRemoval'
import { usePendingKeys } from '@/lib/hold/pending'
import type { Site } from '@/lib/api/sites'
import { shiftDayKey, zoneDayKey } from '@/lib/utils/siteTime'
import { fmtUptimePct } from '@/components/uptime/uptimeMetrics'
import { cn } from '@/lib/utils'
import { CheckDialog } from './CheckDialog'
import { DeleteCheckDialog } from './DeleteCheckDialog'
import { IncidentOpen, ListsBlock, PLACES, ResponseBlock, placeName } from './Blocks'
import { CheckIcon } from './CheckIcon'
import { IncidentDialog, type IncidentOf } from './IncidentDialog'
import { plannedDays, workOn } from './maintenance'
import { MaintenanceDialog, type MaintenanceChange } from './MaintenanceDialog'
import { StatusPageDialog } from './StatusPageDialog'
import { Maintenance, type MaintenanceCtx } from './MaintenanceList'
import { checkModel, checkRows, windowOf, type CheckInfo } from './model'
import { useCheckChecks, useCheckDomain, useCheckHours, useUptimeMaintenance, useUptimeStatusPage } from './reads'
import { domainNow, domainView, warnDaysOf } from './domain'
import { DomainCard, ExpiryNow } from './DomainCard'
import { SlowHeat } from './SlowHeat'
import { CouldntCheckNote, StatusNow, WorkNow } from './status'
import { StatusTiles } from './StatusTiles'
import { tabTitle } from '@/lib/utils/tabTitle'

/** The tiles always show the last 90 site days, as status.ciphera.net's do (round 4); the blocks keep the page's range. */
const TILE_DAYS = 90
const BUTTON = cn(buttonVariants({ variant: 'chrome', size: 'toolbar' }), 'min-w-0 gap-2 font-medium ease-apple [&_svg]:size-4')

type Picker = React.ComponentProps<typeof DateRangePicker>

/** The actions line's buttons: the Funnels page's (components/funnels/deck/OpenedFunnel.tsx, ActionsLine). */
const GHOST = cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'h-8 gap-1.5 px-2 text-[13px] font-normal [&_svg]:size-3.5')

export interface UptimeModulePageProps {
  site: Site
  /** The page's range, empty until its period is known (fetchableRange). */
  range: { start: string; end: string }
  apiPeriod: UptimePeriodToken | undefined
  picker: Picker
  /** Whoever looks may add, change, pause and delete checks: a member of the site's team with uptime.manage. */
  canManage: boolean
}

/** Writes the picked check into the address, without a new history entry: Back leaves the page, as on the dashboard. */
function writeCheck(id: string | null) {
  const u = new URL(window.location.href)
  u.searchParams.delete('incident')
  if (id) u.searchParams.set('check', id)
  else u.searchParams.delete('check')
  window.history.replaceState(window.history.state, '', u.toString())
}

export default function UptimeModulePage({ site, range, apiPeriod, picker, canManage }: UptimeModulePageProps) {
  // The team's shortest interval (ruling R33), said in the popup before the server has to; null while it loads.
  const { data: subscription } = useSubscription()
  const planMinInterval = subscription ? uptimeMinIntervalSeconds(subscription.plan_id) : null
  // Its places (R40): which of the five a check may name and how many at once; null while it loads.
  const planPlaces = subscription ? uptimePlacesFor(subscription.plan_id) : null
  const planMaxPlaces = subscription ? uptimeMaxPlaces(subscription.plan_id) : null
  const asked = useSearchParams()
  const { mutate } = useSWRConfig()
  const [now] = useState(() => Date.now())
  const siteId = site.id
  const tz = site.timezone ?? null
  // Instants (an incident's start, a check's time) follow the person's own clock; days stay the site's calendar.
  const zone = useDisplayZone(site.timezone).zone

  // ── The site-wide reads: every check's days and episodes, over the page's range and over the tiles' 90 days ──
  const status = useUptimeStatus(siteId, range.start, range.end, apiPeriod)
  const incidents = useUptimeIncidents(siteId, range.start, range.end, apiPeriod)
  const tileRange = useMemo(() => {
    const end = zoneDayKey(new Date(now), tz)
    return { start: shiftDayKey(end, -(TILE_DAYS - 1)), end }
  }, [now, tz])
  const tileStatus = useUptimeStatus(siteId, tileRange.start, tileRange.end)
  const tileIncidents = useUptimeIncidents(siteId, tileRange.start, tileRange.end)
  // The period before, for the deck's dashed line: nothing precedes All time.
  const prevRange = useMemo(() => (range.start && range.end && apiPeriod !== 'all' ? previousDateRange(range) : null), [range, apiPeriod])
  const prevStatus = useUptimeStatus(siteId, prevRange?.start, prevRange?.end)
  const prevIncidents = useUptimeIncidents(siteId, prevRange?.start ?? '', prevRange?.end ?? '')

  const tileWindow = useMemo(() => windowOf(tileRange, tz, now), [tileRange, tz, now])
  // A check deleted a moment ago is hidden while its Undo bar shows (useDeferredRemoval), then gone from the reads.
  const pending = usePendingKeys()
  const rows = useMemo(
    () => checkRows(tileStatus.data?.monitors, tileIncidents.data?.incidents, tileWindow, tz, now).filter((r) => !pending.has(`check:${r.check.id}`)),
    [tileStatus.data, tileIncidents.data, tileWindow, tz, now, pending],
  )

  // ── The picked check ──
  const [pickedId, setPickedId] = useState<string | null>(() => asked.get('check'))
  const picked = rows.find((r) => r.check.id === pickedId) ?? rows[0] ?? null
  const monitor: UptimeMonitor | null = useMemo(() => {
    if (!picked) return null
    return status.data?.monitors?.find((m) => m.monitor.id === picked.check.id)?.monitor
      ?? tileStatus.data?.monitors?.find((m) => m.monitor.id === picked.check.id)?.monitor
      ?? null
  }, [picked, status.data, tileStatus.data])
  // R47: the picked check's destinations Pulse switched off after 20 failed sends, said on its actions line.
  const alertsOff = useMemo(() => {
    if (!picked) return null
    const entry = status.data?.monitors?.find((m) => m.monitor.id === picked.check.id)
      ?? tileStatus.data?.monitors?.find((m) => m.monitor.id === picked.check.id)
    return alertsOffLine(entry?.alerts_off ?? [])
  }, [picked, status.data, tileStatus.data])
  // A domain expiry check runs no checks (phase 3): its page reads the registry's facts instead of hours and checks.
  const expiry = picked?.check.kind === 'expiry'
  const hours = useCheckHours(siteId, expiry ? undefined : monitor?.id, range.start, range.end, apiPeriod)
  // A one-day range draws its deck by the hour (one day is one point, a chart needs two), so the day before is read by
  // the hour too, for the dashed line. Nothing is asked on a longer range.
  const oneDay = !!range.start && range.start === range.end
  const prevHours = useCheckHours(siteId, expiry || !oneDay || !prevRange ? undefined : monitor?.id, prevRange?.start ?? '', prevRange?.end ?? '')
  const checks = useCheckChecks(siteId, expiry ? undefined : monitor?.id)
  const domainRead = useCheckDomain(siteId, expiry ? picked?.check.id : undefined)
  const domain = useMemo(() => {
    if (!expiry || !picked || !monitor || domainRead.data === undefined) return null
    return domainView(domainRead.data, { domain: picked.check.target, warn: warnDaysOf(monitor), tz, now })
  }, [expiry, picked, monitor, domainRead.data, tz, now])

  const model = useMemo(() => {
    // The range's incidents mark its days and fill its list: until they answer (a first load, or a new range, which
    // keeps no old answer since 08-12-2026) the page keeps its loading shapes, never a range drawn with no incident
    // and "No incidents in this period." for the wait. A failed read draws as before.
    if (!monitor || !range.start || !range.end || !status.data || (!incidents.data && !incidents.error)) return null
    const stats = status.data.monitors?.find((m) => m.monitor.id === monitor.id)?.daily_stats ?? []
    let before: Parameters<typeof checkModel>[0]['before']
    if (!prevRange) before = null
    else if (prevStatus.data) before = { stats: prevStatus.data.monitors?.find((m) => m.monitor.id === monitor.id)?.daily_stats ?? [], incidents: prevIncidents.data?.incidents, range: prevRange, times: prevHours.data }
    else before = prevStatus.error ? null : undefined
    return checkModel({ monitor, stats, incidents: incidents.data?.incidents, times: hours.data, checks: checks.data, range, before, tz, now })
  }, [monitor, range, status.data, incidents.data, incidents.error, hours.data, checks.data, prevRange, prevStatus.data, prevStatus.error, prevIncidents.data, prevHours.data, tz, now])

  const pickCheck = useCallback((id: string) => {
    setPickedId(id)
    writeCheck(id)
  }, [])

  // ── An incident, in a popup over the check (R16); in the address, so a reload keeps it open ──
  const [incidentId, setIncidentId] = useState<string | null>(() => asked.get('incident'))
  const openIncident = useCallback((id: string) => {
    setIncidentId(id)
    const u = new URL(window.location.href)
    u.searchParams.set('incident', id)
    window.history.replaceState(window.history.state, '', u.toString())
  }, [])
  const closeIncident = useCallback(() => {
    setIncidentId(null)
    const u = new URL(window.location.href)
    u.searchParams.delete('incident')
    window.history.replaceState(window.history.state, '', u.toString())
  }, [])
  const incidentOf: IncidentOf | null = useMemo(() => {
    if (!incidentId || !model || !picked) return null
    const episode = model.episodes.find((e) => e.id === incidentId)
    if (!episode) return null
    const m = model.monitor
    const grace = m.config?.grace
    return {
      episode, checkName: picked.check.name, checkKind: picked.check.kind, monitorId: m.id, timeoutSeconds: m.timeout_seconds,
      target: picked.check.target,
      ...(m.kind === 'heartbeat' && typeof grace === 'number'
        ? { heartbeat: { every: m.check_interval_seconds, grace, address: m.heartbeat_token ? heartbeatAddress(m.heartbeat_token) : null } }
        : {}),
    }
  }, [incidentId, model, picked])

  // ── Adding, changing, pausing and deleting a check ──
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<UptimeMonitor | null>(null)
  const [deleting, setDeleting] = useState<UptimeMonitor | null>(null)
  const removeLater = useDeferredRemoval()
  // Every uptime read of the site is read again, so the picker, the row and the blocks draw the check as it is now.
  const reread = useCallback(
    () => mutate((key) => Array.isArray(key) && (key[0] === 'uptimeStatus' || key[0] === 'uptimeIncidents') && typeof key[1] === 'string' && key[1].includes(siteId)),
    [mutate, siteId],
  )
  const saved = useCallback(async (m: UptimeMonitor, opts?: { keepOpen?: boolean }) => {
    const added = !editing
    setFormOpen(false)
    // A save that made a new webhook keeps the popup open, now as the check's Edit check, so the webhook's signing
    // secret shows at once (ruling R52); its next Save or Cancel closes it. Any other save closes it.
    setEditing(opts?.keepOpen ? m : null)
    toast.success(added ? `"${m.name}" added. Its first check runs within a minute.` : `"${m.name}" saved.`)
    await reread()
    pickCheck(m.id)
  }, [editing, reread, pickCheck])
  const togglePause = useCallback(async (m: UptimeMonitor) => {
    setEditing(null)
    try {
      await updateUptimeCheck(siteId, m.id, { ...checkInputOf(m), enabled: !m.enabled })
      toast.success(m.enabled ? `"${m.name}" paused. Pulse checks it again when you resume it.` : `"${m.name}" resumed.`)
      await reread()
    } catch {
      toast.error(m.enabled ? `Couldn't pause "${m.name}". Try again.` : `Couldn't resume "${m.name}". Try again.`)
    }
  }, [siteId, reread])
  const removeCheck = useCallback(() => {
    if (!deleting) return
    const { id, name } = deleting
    const next = rows.find((r) => r.check.id !== id)?.check.id ?? null
    removeLater({
      key: `check:${id}`,
      message: `"${name}" deleted`,
      send: ({ keepalive }) => deleteUptimeCheck(siteId, id, { keepalive }),
      refresh: reread,
      failure: `Couldn't delete "${name}". Try again.`,
    })
    setDeleting(null)
    setEditing(null)
    if (next) pickCheck(next)
  }, [deleting, rows, removeLater, siteId, reread, pickCheck])

  // ── Planned work (phase 5): the site's windows, worked out by the server, read again each minute ──
  const maintenance = useUptimeMaintenance(siteId)
  const windows = maintenance.data?.windows
  const reloadMaintenance = maintenance.mutate
  const [planOpen, setPlanOpen] = useState(false)
  const [windowId, setWindowId] = useState<string | null>(null)
  const windowEditing = useMemo(() => (windowId && windows ? windows.find((w) => w.id === windowId) ?? null : null), [windowId, windows])
  const openPlan = useCallback(() => { setWindowId(null); setPlanOpen(true) }, [])
  const openWindow = useCallback((id: string) => { setPlanOpen(false); setWindowId(id) }, [])
  const closeMaintenance = useCallback(() => { setPlanOpen(false); setWindowId(null) }, [])
  const maintenanceChanged = useCallback((change: MaintenanceChange, name: string) => {
    toast.success(`"${name}" ${change}.`)
    void reloadMaintenance()
  }, [reloadMaintenance])
  // A scope with no planned-work route (a share link) gives no context, so the lists offer no Maintenance tab: a tab
  // whose read is never made would show its loading rows forever.
  const maintenanceCtx = useMemo<MaintenanceCtx>(() => ({
    windows,
    failed: !!maintenance.error && !windows,
    tz,
    open: canManage ? openWindow : null,
    plan: canManage ? openPlan : null,
  }), [windows, maintenance.error, tz, canManage, openWindow, openPlan])
  // Planned work keeps checks from counting as down, and the status page shows each check's days: a domain expiry
  // check runs no checks, so neither offers it.
  const checkInfos = useMemo<CheckInfo[]>(() => rows.map((r) => r.check).filter((c) => c.kind !== 'expiry'), [rows])

  // ── The public status page (phase 6): its settings, read when its popup opens ──
  const [statusOpen, setStatusOpen] = useState(false)
  // Read when its popup opens, and when the maintenance popup does: a notice links to the page once it is published.
  const statusPage = useUptimeStatusPage(siteId, canManage && (statusOpen || planOpen || !!windowEditing))
  const reloadStatusPage = statusPage.mutate
  const statusSaved = useCallback((view: UptimeStatusPageView) => {
    toast.success(view.page.published ? 'Status page published.' : 'Status page saved.')
    void reloadStatusPage(view, { revalidate: false })
  }, [reloadStatusPage])
  // A step inside the open popup (the own domain's Connect, Remove and Check now): its view, without a toast.
  const statusChanged = useCallback((view: UptimeStatusPageView) => {
    void reloadStatusPage(view, { revalidate: false })
  }, [reloadStatusPage])
  // A day with planned work says so in its label (round 8); the strip is redrawn only when it has such a day.
  const tilesRow = useMemo(() => {
    if (!picked || !windows) return picked
    const planned = plannedDays(windows, picked.check.id, now, tz)
    if (!planned.size) return picked
    return { ...picked, days: picked.days.map((d) => (planned.has(d.key) ? { ...d, planned: planned.get(d.key) } : d)) }
  }, [picked, windows, now, tz])
  // Work going on for the picked check takes the status line's place; a paused check is not checked, so it says Paused.
  const work = picked && windows && model?.status !== 'paused' ? workOn(windows, picked.check.id) : null

  useEffect(() => {
    if (!site.domain) return
    document.title = tabTitle(picked ? `${picked.check.name} · Uptime · ${site.domain}` : `Uptime · ${site.domain}`)
  }, [site.domain, picked])

  // ── What the page draws ──
  const failed = (!!status.error && !status.data) || (!!tileStatus.error && !tileStatus.data)
  const noChecks = !!tileStatus.data && rows.length === 0
  const ready = !!model && !!picked
  const placeCount = picked?.check.places.filter((p) => PLACES.some((x) => x.id === p)).length || 1
  const onePlace = placeName(picked?.check.places.find((p) => PLACES.some((x) => x.id === p)) ?? 'gva')

  // R34: the new Funnels page's actions line (OpenedFunnel's ActionsLine, its classes), on top of the check's first
  // block. As there, its facts show to every member and its actions only to one who may change the check.
  const actionsLine = (m: UptimeMonitor, facts: string[]) => (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border border-b-0 border-white/[0.08] bg-white/[0.02] px-4 py-2" data-uptime-actions="line">
      <span className="flex min-w-0 flex-1 basis-[240px] flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px] text-neutral-400">
        {facts.map((f, i) => (
          <span key={i} className="contents">
            {i > 0 && <span aria-hidden="true">·</span>}
            <span className={i === 0 ? 'min-w-0 truncate' : 'whitespace-nowrap'}>{f}</span>
          </span>
        ))}
      </span>
      {canManage && (
        <span className="flex min-w-0 flex-wrap items-center gap-0.5">
          <button type="button" className={cn(GHOST, 'text-neutral-300 [&_svg]:text-muted-foreground')} onClick={() => setEditing(m)} data-uptime-action="edit"><PencilSimple aria-hidden="true" />Edit check</button>
          <button type="button" className={cn(GHOST, 'text-neutral-300 [&_svg]:text-muted-foreground')} onClick={() => void togglePause(m)} data-uptime-action="pause">{m.enabled ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}{m.enabled ? 'Pause' : 'Resume'}</button>
          <button type="button" className={cn(GHOST, 'text-red-400 hover:text-red-300 [&_svg]:text-red-400')} onClick={() => setDeleting(m)} data-uptime-action="delete"><Trash aria-hidden="true" />Delete</button>
        </span>
      )}
      {alertsOff && (
        // R47: the line's own device, no new card: a coral dot and the sentence, on a row of its own.
        <span className="flex basis-full items-center gap-1.5 text-[13px] text-neutral-400" data-uptime-alerts-off="">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: UPTIME_NEG }} aria-hidden="true" />
          {alertsOff}
        </span>
      )}
    </div>
  )

  let body: React.ReactNode
  if (failed) {
    body = (
      <div className="mt-6">
        <ErrorCard
          title="Couldn't load uptime"
          description="The request failed. Your monitoring is unaffected: this is a loading problem."
          onRetry={() => { void status.mutate(); void tileStatus.mutate() }}
        />
      </div>
    )
  } else if (noChecks) {
    body = <section className={`${FRAME_SURFACE} mt-6`}><EmptyState icon={<Heartbeat />} title="No checks yet" description={canManage ? 'Add a check to start watching this site.' : 'No check watches this site yet.'} /></section>
  } else if (picked && expiry && monitor && domain) {
    // R32: one card under the actions line; R38: the line says how often Pulse reads and when it warns.
    body = (
      <div className="mt-6 space-y-6" data-uptime-page="module" data-uptime-check={picked.check.id}>
        <div>
          {actionsLine(monitor, [picked.check.target, 'once a day', `warns ${warnDaysOf(monitor)} days before`])}
          <DomainCard view={domain} />
        </div>
      </div>
    )
  } else if (picked && expiry && domainRead.error && domainRead.data === undefined) {
    body = (
      <div className="mt-6">
        <ErrorCard
          title="Couldn't load the registration"
          description="The request failed. Your monitoring is unaffected: this is a loading problem."
          onRetry={() => { void domainRead.mutate() }}
        />
      </div>
    )
  } else if (picked && expiry) {
    body = <div className="mt-6" aria-hidden="true"><SkeletonCard className="h-[220px]" /></div>
  } else if (!ready || !model || !picked) {
    body = (
      <div className="mt-6 space-y-6" aria-hidden="true">
        <SkeletonCard className="h-[148px]" />
        <SkeletonCard className="h-[422px]" />
      </div>
    )
  } else {
    const head = (
      <>
        {picked.availability != null ? fmtUptimePct(picked.availability) : 'No checks'} in the last {TILE_DAYS} days
        {/* A heartbeat comes to Pulse, so it is not checked from anywhere (round 6). */}
        {picked.check.kind !== 'heartbeat' && <span className="hidden sm:inline"> · checked from {placeCount === 1 ? onePlace : `${placeCount} places`}</span>}
      </>
    )
    const line = actionsLine(model.monitor, [picked.check.target, picked.check.every, picked.check.late ?? `from ${placeCount === 1 ? onePlace : `${placeCount} places`}`])
    body = (
      <div className="mt-6 space-y-6" data-uptime-page="module" data-uptime-check={picked.check.id}>
        <CouldntCheckNote model={model} />
        <div>{line}<StatusTiles row={tilesRow ?? picked} head={head} /></div>
        <ResponseBlock model={model} name={picked.check.name} />
        <ListsBlock model={model} zone={zone} />
        <SlowHeat model={model} />
      </div>
    )
  }

  return (
    <DashboardFrameProvider>
      <IncidentOpen.Provider value={openIncident}>
      <Maintenance.Provider value={maintenance.available === false ? null : maintenanceCtx}>
        <div className="mx-auto w-full max-w-7xl px-4 pb-8 sm:px-6" data-uptime-module="">
          <FrameToolbar>
            {picked ? (
              <EntityPicker
                // A check named after its address says it once (R62).
                items={rows.map((r) => ({ id: r.check.id, label: r.check.name, sublabel: r.check.target.trim() === r.check.name.trim() ? undefined : r.check.target, leading: <CheckIcon check={r.check} /> }))}
                activeId={picked.check.id}
                onSelect={pickCheck}
                label="Check"
                searchable={rows.length > 7}
                trigger={<span className="flex min-w-0 items-center gap-2" data-uptime-picker=""><CheckIcon check={picked.check} /><span className="truncate">{picked.check.name}</span></span>}
                triggerProps={{ className: cn(BUTTON, 'max-w-none text-inherit hover:text-inherit') }}
              />
            ) : (
              <span className="h-5" />
            )}
            {expiry
              ? domain && <span className="hidden min-w-0 md:flex"><ExpiryNow stage={domain.stage} {...domainNow(domain, domainRead.data ?? null, tz)} /></span>
              : model && <span className="hidden min-w-0 md:flex">{work ? <WorkNow work={work} tz={tz} /> : <StatusNow model={model} />}</span>}
            <div className="hidden flex-1 sm:block" />
            {canManage && (
              // On a phone its plus alone, as its two neighbours show their icons, so the three stay on one row (R67).
              <button type="button" className={BUTTON} data-uptime-add="" aria-label="Add check" onClick={() => setFormOpen(true)}>
                <Plus weight="bold" aria-hidden="true" />
                <span className="hidden min-w-0 truncate sm:inline">Add check</span>
              </button>
            )}
            {/* Planned work covers checks, so it is offered once there is one to cover (round 8). */}
            {canManage && rows.length > 0 && (
              <button type="button" className={BUTTON} data-uptime-plan="" aria-label="Plan maintenance" onClick={openPlan}>
                <Wrench weight="bold" aria-hidden="true" />
                <span className="hidden min-w-0 truncate sm:inline">Plan maintenance</span>
              </button>
            )}
            {/* The public status page shows checks, so it is offered once there is one (round 10: the globe alone below xl). */}
            {canManage && checkInfos.length > 0 && (
              <button type="button" className={BUTTON} data-uptime-status-page="" aria-label="Status page" onClick={() => setStatusOpen(true)}>
                <Globe weight="bold" aria-hidden="true" />
                <span className="hidden min-w-0 truncate xl:inline">Status page</span>
              </button>
            )}
                        {/* Nothing on a domain's page follows the dates (its facts are the registry's last read), so it has no date picker. */}
            {!expiry && <DateRangePicker {...picker} />}
          </FrameToolbar>
          {body}
        </div>
      </Maintenance.Provider>
      </IncidentOpen.Provider>
      <IncidentDialog siteId={siteId} of={incidentOf} zone={zone} now={now} icon={picked ? <CheckIcon check={picked.check} /> : undefined} onClose={closeIncident} />
      {canManage && (
        <CheckDialog
          open={formOpen || !!editing}
          onClose={() => { setFormOpen(false); setEditing(null) }}
          siteId={siteId}
          domain={site.domain}
          planMinInterval={planMinInterval}
          planPlaces={planPlaces}
          planMaxPlaces={planMaxPlaces}
          onSaved={saved}
          editing={editing}
        />
      )}
      {canManage && <DeleteCheckDialog open={!!deleting} name={deleting?.name ?? ''} onCancel={() => setDeleting(null)} onConfirm={removeCheck} />}
      {canManage && (
        <StatusPageDialog
          open={statusOpen}
          onClose={() => setStatusOpen(false)}
          siteId={siteId}
          site={{ name: site.name, domain: site.domain }}
          tz={tz}
          now={now}
          today={tileRange.end}
          view={statusPage.data}
          failed={!!statusPage.error && !statusPage.data}
          checks={checkInfos}
          monitors={tileStatus.data?.monitors ?? []}
          incidents={tileIncidents.data?.incidents ?? []}
          windows={windows ?? []}
          onSaved={statusSaved}
          onChanged={statusChanged}
        />
      )}
      {canManage && (
        <MaintenanceDialog
          open={planOpen || !!windowEditing}
          onClose={closeMaintenance}
          siteId={siteId}
          tz={tz}
          domain={site.domain}
          now={now}
          checks={checkInfos}
          editing={windowEditing}
          onChanged={maintenanceChanged}
          statusPublished={statusPage.data?.page.published}
        />
      )}
    </DashboardFrameProvider>
  )
}
