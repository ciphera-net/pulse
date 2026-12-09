// A site's public status page (beta uptime-module, phase 6; round 12's C, owner rulings R27 to R30): the server's
// public read (lib/api/statusPage.ts) turned into what the page, its feed and its badge draw. A check's days are cut by
// the Uptime module's own rules (components/uptime/module/model.ts, checkDays), so its tiles read the same here as on
// the dashboard. From the lab's derive (Pulse/docs/data/23-11-2026-uptime-page/lab/round/v11/PublicPage.tsx) with its
// inventions taken out. Pure.
//
// What the server sends decides what the page can say: never a check's address or settings, an outage's cause as a
// class (its plain words are here), and only the lists the site shows (show_history, show_maintenance).
import type { PublicStatusCause, PublicStatusIncident, PublicStatusMonitor, PublicStatusPage, PublicStatusWork } from '@/lib/api/statusPage'
import type { UptimeIncident } from '@/lib/api/uptime'
import { availabilityOver, averageOver, checkDays, episodesOf, everyWords, windowOf, type CheckRow } from '@/components/uptime/module/model'
import { plannedDays, workOn } from '@/components/uptime/module/maintenance'
import { formatSiteTime, shiftDayKey, zoneDayKey } from '@/lib/utils/siteTime'

/** The tiles show the last 90 site days, as the dashboard's and status.ciphera.net's do (R9). */
export const STATUS_TILE_DAYS = 90
/** The badge shows the last 30 site days (round 10). */
export const BADGE_DAYS = 30
const DAY = 86_400_000

/** The places a check may run from (R40), with the flag the search lists draw for each country. */
export const STATUS_PLACES: Record<string, { name: string; alpha3: string }> = {
  gva: { name: 'Geneva', alpha3: 'CHE' },
  fra: { name: 'Frankfurt', alpha3: 'DEU' },
  lon: { name: 'London', alpha3: 'GBR' },
  iad: { name: 'Virginia', alpha3: 'USA' },
  sin: { name: 'Singapore', alpha3: 'SGP' },
}

/** A row's status on the public page: the dashboard's, and planned work going on for an operational check. */
export type PublicRowStatus = 'operational' | 'down' | 'inconclusive' | 'paused' | 'maintenance'

/** One shown check: its tiles' row, its status now, and its figures over the 90 days. */
export interface PublicCheck {
  row: CheckRow
  status: PublicRowStatus
  /** The 90 days' average answer, weighted by each day's timed checks; null for a heartbeat or with no timed answer. */
  avgMs: number | null
  /** A heartbeat's missed calls over the 90 days: its outages. */
  missed: number
  /** Availability over the badge's last 30 days (BADGE_DAYS), from the days' own counts; null with no judged check. */
  recent: number | null
}

export interface PublicNotice {
  work: PublicStatusWork
  going: boolean
  /** The shown checks it covers, in the page's order. */
  checks: { id: string; name: string; kind: string }[]
}

export interface PublicHistoryEntry {
  key: string
  kind: 'down' | 'work'
  at: number
  end: number
  title: string
  /** An outage's cause in plain words; absent for planned work and when the cause is not shown. */
  cause?: string
}

export interface PublicHeadline {
  word: string
  tone: 'up' | 'down' | 'maintenance'
}

export interface PublicStatusModel {
  site: PublicStatusPage['site']
  tz: string
  now: number
  checks: PublicCheck[]
  headline: PublicHeadline
  /** The mean of the checks' 90-day availability; null when none was judged. */
  uptime: number | null
  /** The places the shown checks run from, in the five's order. */
  places: string[]
  notices: PublicNotice[]
  /** Incidents (when shown) and done planned work (when shown), newest first. */
  history: PublicHistoryEntry[]
  /** Outages going on now, oldest first: "<check> is down", with the cause when past incidents are shown. */
  ongoing: { key: string; title: string; at: number; cause?: string }[]
  showHistory: boolean
  showMaintenance: boolean
}

/** What a check asks, as the add check form names each kind (round 6). */
export const KIND_NAME: Record<string, string> = {
  page: 'Page', keyword: 'Word on a page', api: 'API', port: 'Port', dns: 'DNS', heartbeat: 'Heartbeat',
}

/**
 * An outage's cause as a visitor reads it (round 10's plain words): what the server did, never an error string. A
 * heartbeat's outage is its job not checking in.
 */
export function causeWords(cause: PublicStatusCause | '', code: number | null, kind: string, timeoutSeconds: number): string | undefined {
  switch (cause) {
    case 'late': return 'The job did not check in on time.'
    case 'error': return code != null ? `The server answered with an error (${code}).` : 'The server answered with an error.'
    case 'timeout': return `The server sent no answer for ${timeoutSeconds} seconds.`
    case 'refused': return 'The server refused the connection.'
    case 'dns': return 'The address could not be found.'
    case 'mismatch': return 'The address pointed somewhere else.'
    case 'content': return kind === 'api' ? 'The service answered without the data it should send.' : 'The page answered without the text it should show.'
    case 'unreachable': return 'The site could not be reached.'
    default: return undefined
  }
}

/** A check's status now, from its confirmed status (the checker's retried result, as the server's headline reads it). */
function rowStatus(m: PublicStatusMonitor, working: boolean): PublicRowStatus {
  if (!m.enabled) return 'paused'
  if (m.last_status === 'down') return 'down'
  if (working) return 'maintenance'
  if (m.last_status === 'inconclusive') return 'inconclusive'
  return 'operational'
}

/** The server's outages as the module's episodes read them: every one is an outage (the public read sends no other). */
const asIncidents = (list: PublicStatusIncident[]): UptimeIncident[] => list.map((i) => ({
  id: i.id, monitor_id: i.monitor_id, started_at: i.started_at, ended_at: i.ended_at, status: 'down',
  first_error_message: null, first_status_code: i.status_code, failed_checks: 0,
}))

/** "two", "three": the number of places in words, as round 12's hero says it. */
const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
export const countWords = (n: number) => NUMBER_WORDS[n] ?? String(n)

/** The page's model from the server's read, at `now` (the read's own instant on the server). */
export function statusModel(page: PublicStatusPage, now: number): PublicStatusModel {
  const tz = page.site.timezone || 'UTC'
  const end = page.end_date || zoneDayKey(new Date(now), tz)
  const start = shiftDayKey(end, -(STATUS_TILE_DAYS - 1))
  const window = windowOf({ start, end }, tz, now)
  const recentStart = shiftDayKey(end, -(BADGE_DAYS - 1))
  const work = page.show_maintenance ? page.maintenance ?? [] : []
  const incidents = asIncidents(page.incidents ?? [])

  const checks: PublicCheck[] = []
  for (const c of page.checks) {
    const m = c.monitor
    // A domain expiry check runs no checks, so it has no days to draw (its page on the dashboard is one card).
    if (m.kind === 'expiry') continue
    const stats = (c.daily_stats ?? []).filter((d) => d.date.slice(0, 10) >= start)
    const episodes = episodesOf(incidents, m.id)
    const planned = plannedDays(work, m.id, now, tz)
    const days = checkDays(stats, episodes, window, tz, now).map((d) => (planned.has(d.key) ? { ...d, planned: planned.get(d.key) } : d))
    const row: CheckRow = {
      // The public read names no address: the page never says what a check asks.
      check: { id: m.id, name: m.name, kind: m.kind || 'page', target: '', every: everyWords(m.check_interval_seconds), places: m.places.length > 0 ? m.places : ['gva'] },
      days,
      availability: availabilityOver(stats),
      status: m.enabled ? (m.last_status === 'down' ? 'down' : m.last_status === 'inconclusive' ? 'inconclusive' : 'operational') : 'paused',
    }
    checks.push({
      row,
      status: rowStatus(m, workOn(work, m.id) != null),
      avgMs: m.kind === 'heartbeat' ? null : averageOver(stats),
      missed: m.kind === 'heartbeat' ? episodes.filter((e) => e.start.getTime() >= window.startMs).length : 0,
      recent: availabilityOver(stats.filter((d) => d.date.slice(0, 10) >= recentStart)),
    })
  }

  const down = checks.filter((c) => c.status === 'down')
  const working = checks.some((c) => c.status === 'maintenance')
  const headline: PublicHeadline = down.length
    ? { word: down.length === 1 ? `${down[0].row.check.name} is down` : 'Service disruption detected', tone: 'down' }
    : working ? { word: 'Planned maintenance in progress', tone: 'maintenance' } : { word: 'All systems operational', tone: 'up' }

  const judged = checks.filter((c) => c.row.availability != null)
  const uptime = judged.length ? judged.reduce((s, c) => s + (c.row.availability as number), 0) / judged.length : null
  const used = new Set(checks.flatMap((c) => c.row.check.places))
  const places = Object.keys(STATUS_PLACES).filter((p) => used.has(p))

  const nameOf = new Map(checks.map((c) => [c.row.check.id, c.row.check.name]))
  const notices: PublicNotice[] = work
    .filter((w) => w.now != null || (w.next != null && Date.parse(w.next.start) - now < 7 * DAY))
    .map((w) => ({
      work: w,
      going: w.now != null,
      checks: checks.filter((c) => w.monitor_ids.includes(c.row.check.id)).map((c) => ({ id: c.row.check.id, name: c.row.check.name, kind: c.row.check.kind })),
    }))
    .filter((n) => n.checks.length > 0)
    .sort((a, b) => Date.parse((a.work.now ?? a.work.next)!.start) - Date.parse((b.work.now ?? b.work.next)!.start))

  const kindOf = new Map(page.checks.map((c) => [c.monitor.id, c.monitor]))
  const history: PublicHistoryEntry[] = [
    ...(page.show_history ? (page.incidents ?? []) : [])
      .filter((i) => i.ended_at != null && nameOf.has(i.monitor_id) && now - Date.parse(i.started_at) < 92 * DAY)
      .map((i) => {
        const m = kindOf.get(i.monitor_id)
        return {
          key: i.id, kind: 'down' as const, at: Date.parse(i.started_at), end: Date.parse(i.ended_at as string),
          title: `${nameOf.get(i.monitor_id)} was down`,
          cause: causeWords(i.cause, i.status_code, m?.kind ?? 'page', m?.timeout_seconds ?? 30),
        }
      }),
    ...work.filter((w) => w.last != null && w.now == null).map((w) => ({
      key: `${w.id}:${w.last!.start}`, kind: 'work' as const, at: Date.parse(w.last!.start), end: Date.parse(w.last!.end), title: w.name,
    })),
  ].sort((a, b) => b.at - a.at)

  const ongoing = (page.incidents ?? [])
    .filter((i) => i.ended_at == null && nameOf.has(i.monitor_id))
    .map((i) => {
      const m = kindOf.get(i.monitor_id)
      return { key: i.id, title: `${nameOf.get(i.monitor_id)} is down`, at: Date.parse(i.started_at), cause: causeWords(i.cause, i.status_code, m?.kind ?? 'page', m?.timeout_seconds ?? 30) }
    })
    .sort((a, b) => a.at - b.at)

  return {
    site: page.site, tz, now, checks, headline, uptime, places, notices, history, ongoing,
    showHistory: page.show_history, showMaintenance: page.show_maintenance,
  }
}

/** The site's time zone as a short name ("CET"), for the times the page writes. */
export function zoneName(tz: string, now: number): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: tz, timeZoneName: 'short' }).formatToParts(new Date(now)).find((x) => x.type === 'timeZoneName')?.value ?? ''
}

/** "Thu 12 Dec", in the site's time. */
export const dateLabel = (ms: number, tz: string) => new Date(ms).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz }).replace(',', '')
/** "December 2026", in the site's time. */
export const monthLabel = (ms: number, tz: string) => new Date(ms).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: tz })

/** "Until 17:10 CET" for work going on; "Tomorrow, 02:00 to 03:00 CET" for work coming. */
export function whenWords(n: PublicNotice, now: number, tz: string): string {
  const zone = zoneName(tz, now)
  const o = (n.work.now ?? n.work.next)!
  if (n.going) return `Until ${formatSiteTime(o.end, tz)} ${zone}`
  const start = Date.parse(o.start)
  const key = zoneDayKey(new Date(start), tz)
  const day = key === zoneDayKey(new Date(now), tz) ? 'Today' : key === zoneDayKey(new Date(now + DAY), tz) ? 'Tomorrow' : dateLabel(start, tz)
  return `${day}, ${formatSiteTime(o.start, tz)} to ${formatSiteTime(o.end, tz)} ${zone}`
}

/** A history entry's times: "Thu 12 Dec, 02:30 to 02:41", naming the end's day when it ends on another. */
export function entryLine(e: PublicHistoryEntry, tz: string): string {
  const sameDay = zoneDayKey(new Date(e.end), tz) === zoneDayKey(new Date(e.at), tz)
  const times = `${dateLabel(e.at, tz)}, ${formatSiteTime(new Date(e.at), tz)} to ${sameDay ? '' : `${dateLabel(e.end, tz)}, `}${formatSiteTime(new Date(e.end), tz)}`
  return e.kind === 'work' ? `${times}, planned maintenance` : times
}
