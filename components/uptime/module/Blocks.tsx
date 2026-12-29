'use client'
// The Uptime module's blocks under the tiles (beta uptime-module; rulings R12, R13): Response time (the deck's
// Figures), the lists (Tabs and places: Incidents and Checks on the dashboard's tabs, beside the places the check runs
// from), and When it is slow (./SlowHeat.tsx). From the lab's round 4 (Pulse/docs/data/23-11-2026-uptime-page/lab/
// round/v4/Options.tsx), each block its picked option, drawn for the picked check from its real reads.
//
// The Maintenance tab (phase 5) joins them when the page gives its planned work (./MaintenanceList.tsx's provider).
// The places (phase 4, ruling R40): a check names one to three of five, and the Places list draws each named place
// from its own raw checks (the hourly read's summaries); a check from one place shows the check's own figures there.
import { createContext, useContext, useMemo, useState } from 'react'
import { BlockTabs } from '@/components/dashboard/BlockTabs'
import { RailDelta } from '@/components/funnels/FunnelRail'
import { CountryFlag } from '@/components/search/rowPrimitives'
import { SkeletonLine } from '@/components/skeleton/primitives'
import { fmtCheckTime, fmtDurationSeconds, fmtMs, fmtUptimePct, humanizeCause } from '@/components/uptime/uptimeMetrics'
import { guardedPctChange } from '@/lib/utils/pctChange'
import { formatSiteTime, zoneParts } from '@/lib/utils/siteTime'
import { Deck, type DeckChart, type DeckItem } from './Deck'
import { Dot, ListCard, Message, type LRow } from './ListCard'
import { MaintenanceList, useMaintenance } from './MaintenanceList'
import { HOUR_MS, episodeSeconds, type CheckModel } from './model'
import { INK, checkCause, checkInk } from './status'
import { Own } from '@/lib/own-words'

/** The five places a check runs from (ruling R40; round 6's order and flags), with what the page draws for each. */
export const PLACES = [
  { id: 'gva', name: 'Geneva', alpha3: 'CHE' },
  { id: 'fra', name: 'Frankfurt', alpha3: 'DEU' },
  { id: 'lon', name: 'London', alpha3: 'GBR' },
  { id: 'iad', name: 'Virginia', alpha3: 'USA' },
  { id: 'sin', name: 'Singapore', alpha3: 'SGP' },
] as const
export const placeName = (id: string) => PLACES.find((p) => p.id === id)?.name ?? null

/** How the page opens an incident: a press on its row opens the incident popup (R16). */
export const IncidentOpen = createContext<((id: string) => void) | null>(null)

const msAxis = (v: number | null) => (v == null ? '—' : fmtMs(v))

/** A rise in answer time is the worse way: red, with the size of the change. */
function SlowerDelta({ now, before }: { now: number | null; before: number | null }) {
  if (now == null || before == null) return null
  return <RailDelta invert change={guardedPctChange(now, before, before)} />
}

// ─── Response time ───────────────────────────────────────────────────────────────────────────────────────────────

/** What the deck draws for one point, a site day or an hour. */
type DeckPoint = { dateObj: Date; avgMs: number | null; p95Ms: number | null; outages: number | null; downtimeMin: number | null }

/** When it is slow's own line (./SlowHeat.tsx), for a one-day range in which no check ran. */
const NOTHING_MEASURED = 'No answers measured in this range yet.'

/**
 * The deck's own figures. Availability is the tiles' (the main chart), so the deck holds what the tiles do not: the
 * average answer, the slowest 5%, the outages and their time added up, each a site day on the chart. A one-day range
 * (Today, Yesterday) is one point, and a chart needs two: it draws by the hour instead, as the dashboard's chart does,
 * its hours on the site's clock and the day before by the hour as its dashed line.
 */
export function ResponseBlock({ model, name }: { model: CheckModel; name: string }) {
  const hourly = model.hourly
  const points: DeckPoint[] = hourly ?? model.days
  const prev: DeckPoint[] | null = hourly ? (model.before?.hours ?? null) : model.before ? model.before.days : null
  const outages = model.outages
  const downtimeMin = Math.round(model.downtimeSeconds / 60)
  const items: DeckItem[] = [
    { key: 'avg', label: 'Response time', value: model.avgMs != null ? fmtMs(model.avgMs) : null, change: <SlowerDelta now={model.avgMs} before={model.before?.avgMs ?? null} />, context: 'on average', spark: points.map((d) => d.avgMs) },
    { key: 'p95', label: 'Slowest 5%', value: model.p95Ms != null ? fmtMs(model.p95Ms) : null, context: 'responses slower than this', spark: points.map((d) => d.p95Ms) },
    { key: 'outages', label: 'Outages', value: String(outages), context: 'times it went down', spark: points.map((d) => d.outages) },
    { key: 'downtime', label: 'Downtime', value: downtimeMin > 0 ? fmtDurationSeconds(model.downtimeSeconds) : 'None', context: 'the outages added up', spark: points.map((d) => d.downtimeMin) },
  ]
  // A one-day range with nothing to draw says why: hours older than 90 days are not kept, or no check ran that day.
  const oneDay = model.days.length === 1
  const empty = !oneDay || hourly ? undefined : model.hoursMissing ?? (model.hours ? NOTHING_MEASURED : undefined)
  const by = hourly ? 'by hour' : 'by day'
  const each = hourly ? 'an hour' : 'a day'
  const chartFor = (key: string): DeckChart => {
    const ghost = (i: number): number | null => {
      const p = prev?.[i]
      if (!p) return null
      return key === 'avg' ? p.avgMs : key === 'outages' ? p.outages : key === 'downtime' ? p.downtimeMin : null
    }
    const pick = (i: number): number | null => {
      const d = points[i]
      return key === 'avg' ? d.avgMs : key === 'p95' ? d.p95Ms : key === 'outages' ? d.outages : d.downtimeMin
    }
    const chart = key === 'avg' ? `response time ${by}` : key === 'p95' ? `slowest 5% ${by}` : key === 'outages' ? `outages ${each}` : `downtime ${each}`
    return {
      name: <span><Own>{name}</Own>, {chart}</span>,
      points: points.map((d, i) => ({ dateObj: d.dateObj, main: pick(i), ghost: ghost(i) })),
      mainLabel: items.find((x) => x.key === key)?.label ?? '',
      ghostLabel: prev && key !== 'p95' ? 'Previous period' : undefined,
      format: key === 'avg' || key === 'p95' ? msAxis : key === 'outages' ? (v) => (v == null ? '—' : String(Math.round(v))) : (v) => (v == null ? '—' : `${Math.round(v)} m`),
      tip: key === 'downtime' ? (v) => (v == null ? '—' : v === 0 ? 'None' : fmtDurationSeconds(v * 60)) : undefined,
      integer: key === 'outages' || key === 'downtime',
      // An hour is named by its time on the site's clock, and in the tooltip from boundary to boundary (the
      // dashboard's own hours, ruling 02-09-2026: "19:00 – 20:00").
      axisLabel: hourly ? (d) => formatSiteTime(d, model.tz) : undefined,
      tipTitle: hourly ? (d) => `${formatSiteTime(d, model.tz)} – ${formatSiteTime(d.getTime() + HOUR_MS, model.tz)}` : undefined,
      empty,
    }
  }
  return <Deck key={`figures-${model.monitor.id}`} id="figures" items={items} chartFor={chartFor} />
}

// ─── Lists ───────────────────────────────────────────────────────────────────────────────────────────────────────

type EventsTab = 'incidents' | 'checks' | 'maintenance'
const EVENT_TABS: { value: EventsTab; label: string }[] = [
  { value: 'incidents', label: 'Incidents' },
  { value: 'checks', label: 'Checks' },
]
const WITH_MAINTENANCE: { value: EventsTab; label: string }[] = [...EVENT_TABS, { value: 'maintenance', label: 'Maintenance' }]

const pad = (n: number) => String(n).padStart(2, '0')
const dayOf = (d: Date, zone: string) => { const p = zoneParts(d, zone); return `${pad(p.day)}/${pad(p.month)}` }

/** The range's incidents, newest first: what went wrong, when, for how long; a press opens the incident. */
export function incidentRows(model: CheckModel, zone: string, open: ((id: string) => void) | null): LRow[] {
  return model.episodes.map((e) => {
    const seconds = episodeSeconds(e, model.now)
    const cause = humanizeCause(e.error, e.code, model.monitor.timeout_seconds)
    return {
      key: e.id,
      name: cause ?? (e.kind === 'down' ? 'The site did not answer' : 'Something answered in place of the site'),
      icon: <Dot color={e.kind === 'down' ? INK.down : INK.unseen} />,
      bar: seconds,
      values: [e.start.getTime(), seconds],
      shown: [dayOf(e.start, zone), e.end ? fmtDurationSeconds(seconds) : 'Now'],
      change: e.end ? `${formatSiteTime(e.start, zone)} to ${formatSiteTime(e.end, zone)}` : `since ${formatSiteTime(e.start, zone)}`,
      onPress: open ? () => open(e.id) : undefined,
    }
  })
}

/** The newest checks, newest first; a check that did not come back up says why under the pointer. */
export function checkListRows(model: CheckModel, zone: string): LRow[] {
  return (model.checks ?? []).map((c) => {
    const result = c.effective_status ?? c.status
    const cause = result === 'up' ? null : humanizeCause(c.error_message, c.status_code, model.monitor.timeout_seconds)
    return {
      key: c.id,
      name: fmtCheckTime(c.checked_at, zone),
      icon: <Dot color={checkInk(result)} />,
      bar: c.response_time_ms ?? 0,
      values: [c.status_code ?? 0, c.response_time_ms ?? -1],
      shown: [c.status_code ?? '—', c.response_time_ms != null ? fmtMs(c.response_time_ms) : '—'],
      change: checkCause(result, cause),
    }
  })
}

/** Incidents, the newest checks and the check's planned work in one block, on the dashboard's tabs. */
function EventsBlock({ model, zone }: { model: CheckModel; zone: string }) {
  const openIncident = useContext(IncidentOpen)
  const maintenance = useMaintenance()
  const [tab, setTab] = useState<EventsTab>('incidents')
  const head = <BlockTabs aria-label="What happened" tabs={maintenance ? WITH_MAINTENANCE : EVENT_TABS} value={tab} onChange={setTab} />
  const rows = useMemo(() => (tab === 'incidents' ? incidentRows(model, zone, openIncident) : tab === 'checks' ? checkListRows(model, zone) : []), [tab, model, zone, openIncident])
  if (tab === 'maintenance' && maintenance) return <MaintenanceList head={head} checkId={model.monitor.id} />
  if (tab === 'incidents') {
    return <ListCard key="incidents" id="events" name="Incidents" head={head} cols={[{ key: 'started', label: 'Started' }, { key: 'duration', label: 'Duration' }]} rows={rows} own label="incidents" state={rows.length ? null : <Message>No incidents in this period.</Message>} />
  }
  const state = model.checks === undefined
    ? <div className="space-y-2 pt-1" aria-hidden="true">{Array.from({ length: 7 }).map((_, i) => <SkeletonLine key={i} className="h-9 w-full" />)}</div>
    : rows.length ? null : <Message>No checks yet.</Message>
  return <ListCard key="checks" id="events" name="Checks" head={head} cols={[{ key: 'code', label: 'Code' }, { key: 'response', label: 'Response' }]} rows={rows} own label="checks" state={state} />
}

/**
 * The places the check runs from: each place's uptime and response time over the range, from its own checks. A check
 * from one place shows the check's own figures (that place is all it sees, over any range); with more, each place's
 * row is its own summary, "—" where it has none (no raw checks kept for the range, or the place made no check in it).
 */
function PlacesBlock({ model }: { model: CheckModel }) {
  const names = model.monitor.places && model.monitor.places.length > 0 ? model.monitor.places : ['gva']
  const own = (id: string) => (names.length === 1
    ? { availability: model.availability, avgMs: model.avgMs }
    : model.places?.find((f) => f.place === id && f.checks > 0) ?? { availability: null, avgMs: null })
  const rows: LRow[] = PLACES.filter((p) => names.includes(p.id)).map((p) => {
    const f = own(p.id)
    return {
      key: p.id,
      name: p.name,
      icon: <CountryFlag alpha3={p.alpha3} />,
      bar: f.avgMs ?? 0,
      values: [f.availability ?? 0, f.avgMs ?? -1],
      shown: [f.availability != null ? fmtUptimePct(f.availability) : '—', f.avgMs != null ? fmtMs(f.avgMs) : '—'],
    }
  })
  return <ListCard key={`places-${model.monitor.id}`} id="places" name="Places" cols={[{ key: 'uptime', label: 'Uptime' }, { key: 'answer', label: 'Response' }]} rows={rows} label="places" state={null} />
}

export function ListsBlock({ model, zone }: { model: CheckModel; zone: string }) {
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <EventsBlock model={model} zone={zone} />
      <PlacesBlock model={model} />
    </div>
  )
}
