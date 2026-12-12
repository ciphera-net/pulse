// The Uptime module's page (beta uptime-module; plan Pulse/docs/plans/07-12-2026-uptime-module-build-plan.md, phase 1):
// what the page draws for each check, built from the server's reads alone. Pure, so every figure the page shows is
// tested (./__tests__/model.test.ts).
//
// It is the lab's model (Pulse/docs/data/23-11-2026-uptime-page/lab/round/data.ts and round/v4/model.ts) with its
// inventions taken out: there a site had one real monitor and three invented checks, invented places and invented
// steps of a request; here every check is a real monitor of the site, and a block whose data a later phase brings
// (places beyond Geneva, a request's steps) waits for that phase instead of drawing numbers nobody measured.
//
// Days are the SITE's calendar days and the server cuts them (pulse-backend's rollups, 22-08-2026 alignment); this file
// never re-buckets a check. Availability counts what a check learned: up ÷ (up + down), with the "couldn't check"
// checks on neither side (owner ruling R1, 23-11-2026), from the server's confirmed counts (effective_status).
import type {
  MonitorStatus, UptimeCheck, UptimeCheckKind, UptimeDailyStat, UptimeIncident, UptimeMonitor, UptimeResponseTimeBucket,
  UptimeResponseTimesResponse,
} from '@/lib/api/uptime'
import { shiftDayKey, zoneDayKey, zoneDayStartMs } from '@/lib/utils/siteTime'

export const DAY_MS = 86_400_000
export const HOUR_MS = 3_600_000
/** An answer slower than this is up and marked slow (owner ruling R1). */
export const SLOW_MS = 5_000

// ─── The shapes ──────────────────────────────────────────────────────────────────────────────────────────────────

/** One bucket of checks, an hour or a site day, as the server cut it. */
export interface Bucket {
  date: Date
  /** The bucket's length: an hour, or the site day's (23 or 25 hours on a clock-change day). */
  ms: number
  samples: number
  /** Checks that found the site up (a slow answer is up). */
  up: number
  /** Checks that found it down. */
  failed: number
  /** Checks that could not see the site ("Couldn't check"), on neither side of availability. */
  unseen: number
  avgMs: number | null
  p50Ms: number | null
  p95Ms: number | null
  minMs: number | null
  maxMs: number | null
}

/** A confirmed run of one status other than up: an outage, or a stretch the checker could not see the site. */
export interface Episode {
  id: string
  kind: 'down' | 'inconclusive'
  start: Date
  /** null while it goes on. */
  end: Date | null
  /** The checker's own line for the check that confirmed it. */
  error: string | null
  code: number | null
  checks: number
}

/** What a check is now: its open episode, or that it was stopped. */
export type CheckStatus = 'operational' | 'down' | 'inconclusive' | 'paused'

export type DayState = 'ok' | 'slow' | 'down' | 'unseen' | 'none'

export interface CheckDay {
  /** The site day, "YYYY-MM-DD". */
  key: string
  /** Midnight UTC of the site day: what the dashboard's chart reads (formatDateShortUTC draws its date). */
  dateObj: Date
  state: DayState
  availability: number | null
  /** Outages that began this day. */
  outages: number
  /** Minutes the check was down this day, every outage clipped to the day. */
  downtimeMin: number
  avgMs: number | null
  p95Ms: number | null
  /** The slowest answer of the day. */
  maxMs: number | null
  /**
   * Planned work on this day for this check, as its times ("01:00 to 02:00", "from 01:00" while it goes on): the day's
   * label says so, and the day keeps its colour, as failed checks during the work count neither way (round 8, phase 5).
   */
  planned?: string
}

/**
 * One hour of a one-day range, for the deck: a single day is one point, and a chart needs two, so Today, Yesterday and
 * any one day draw by the hour (as the dashboard's chart does). The hour is the server's, cut in the site's zone; an
 * hour no check ran in has every figure null, so the chart breaks there (uptime's gaps, never a measured zero).
 */
export interface CheckHour {
  /** The hour's first instant. */
  dateObj: Date
  avgMs: number | null
  p95Ms: number | null
  /** Outages that began this hour. */
  outages: number | null
  /** Minutes the check was down this hour, every outage clipped to the hour. */
  downtimeMin: number | null
}

/** One check as the page names it. */
export interface CheckInfo {
  id: string
  name: string
  /** What the check asks; a kind this build does not know yet keeps its own name and draws as a page check. */
  kind: UptimeCheckKind | string
  /** The address it asks. */
  target: string
  /** How often, in words: "every 5 minutes". */
  every: string
  places: string[]
  /** How late a heartbeat's job may call, in words: "up to 15 minutes late". Absent for every other kind. */
  late?: string
}

/** One check's row of tiles: its days, oldest first, its availability over them and its status now. */
export interface CheckRow {
  check: CheckInfo
  days: CheckDay[]
  availability: number | null
  status: CheckStatus
}

/** The period before the page's range, for the deck's dashed line and the change on Response time. */
export interface Before {
  avgMs: number | null
  days: CheckDay[]
  /** Its hours, on a one-day range once read (the dashed line beside the range's own hours); null otherwise. */
  hours: CheckHour[] | null
}

/** One place's own view of the check over the range: its own results, not the check's agreed status. */
export interface PlaceFigures {
  place: string
  checks: number
  availability: number | null
  avgMs: number | null
}

/** Everything the page's blocks draw for the picked check over the page's range. */
export interface CheckModel {
  monitor: UptimeMonitor
  status: CheckStatus
  /** The range's site days, oldest first, the days with no checks included (their figures null). */
  days: CheckDay[]
  /** The range's episodes, newest first. */
  episodes: Episode[]
  /** The newest checks, newest first; undefined while they load. */
  checks: UptimeCheck[] | undefined
  /** Every hour of the range; null while they load. */
  hours: Bucket[] | null
  /** Why the range has no hours to draw, when it has none. */
  hoursMissing: string | null
  /**
   * The deck's points on a one-day range: its hours from the site's midnight to now. Null on a longer range, while
   * the hours load, and when none was measured (the deck then draws the range's days).
   */
  hourly: CheckHour[] | null
  availability: number | null
  /** The range's average answer, weighted by each day's checks (what the server's own summary computes). */
  avgMs: number | null
  /** The range's slowest 5%, exact over the raw checks; null where the server has no raw checks or has not answered. */
  p95Ms: number | null
  /** Each place's own figures over the range (phase 4); null where the server keeps no raw checks or has not answered. */
  places: PlaceFigures[] | null
  outages: number
  downtimeSeconds: number
  /** undefined: on its way; null: nothing to compare with. */
  before: Before | null | undefined
  windowMs: { startMs: number; endMs: number }
  tz: string | null
  now: number
}

// ─── Reading the wire ────────────────────────────────────────────────────────────────────────────────────────────

const HAS_ZONE = /(?:Z|[+-]\d{2}:?\d{2})$/
/** An instant the server sent, read as UTC when it carries no zone. */
export const instant = (s: string) => new Date(HAS_ZONE.test(s) ? s : `${s}Z`)

/** A bucket of the response-times read. Up counts a slow ('degraded') answer of before 23-11-2026 as up. */
export function bucketOf(b: UptimeResponseTimeBucket, ms: number): Bucket {
  const unseen = b.inconclusive_checks ?? 0
  return {
    date: instant(b.bucket_start),
    ms,
    samples: b.samples,
    up: Math.max(0, b.samples - b.failed_checks - b.degraded_checks - unseen) + b.degraded_checks,
    failed: b.failed_checks,
    unseen,
    avgMs: b.avg_response_time_ms,
    p50Ms: b.p50_response_time_ms,
    p95Ms: b.p95_response_time_ms,
    minMs: b.min_response_time_ms,
    maxMs: b.max_response_time_ms,
  }
}

/**
 * A site day of the status read. A day whose every check went without a timed answer (all failed to connect, or all
 * "couldn't check") stores an average of 0 with no minimum: its answer time is unknown, never zero.
 */
export function dayBucketOf(d: UptimeDailyStat, tz: string | null): Bucket {
  const startMs = zoneDayStartMs(d.date, tz)
  const timed = d.total_checks > 0 && d.min_response_time_ms != null
  return {
    date: new Date(startMs),
    ms: zoneDayStartMs(shiftDayKey(d.date, 1), tz) - startMs,
    samples: d.total_checks,
    up: d.successful_checks + d.degraded_checks,
    failed: d.failed_checks,
    unseen: d.inconclusive_checks ?? 0,
    avgMs: timed ? d.avg_response_time_ms : null,
    p50Ms: d.p50_response_time_ms,
    p95Ms: d.p95_response_time_ms,
    minMs: d.min_response_time_ms,
    maxMs: d.max_response_time_ms,
  }
}

/**
 * A monitor's episodes, newest first. An episode of before the 23-11-2026 rule ('degraded') was a slow answer or a
 * refusal: it is listed with the stretches the checker could not see the site, never as an outage.
 */
export function episodesOf(incidents: readonly UptimeIncident[] | undefined, monitorId: string): Episode[] {
  return (incidents ?? [])
    .filter((i) => i.monitor_id === monitorId)
    .map((i) => ({
      id: i.id,
      kind: i.status === 'down' ? ('down' as const) : ('inconclusive' as const),
      start: instant(i.started_at),
      end: i.ended_at ? instant(i.ended_at) : null,
      error: i.first_error_message,
      code: i.first_status_code,
      checks: i.failed_checks,
    }))
    .sort((a, b) => b.start.getTime() - a.start.getTime())
}

/** The episode going on now, if any. */
export const ongoing = (episodes: readonly Episode[]): Episode | null => episodes.find((e) => e.end == null) ?? null

/** What a check is now: stopped, or its open episode's kind, or operational. */
export function statusOf(monitor: Pick<UptimeMonitor, 'enabled'>, episodes: readonly Episode[]): CheckStatus {
  if (!monitor.enabled) return 'paused'
  const now = ongoing(episodes)
  return now ? now.kind : 'operational'
}

const EVERY: Record<number, string> = { 60: 'every minute', 300: 'every 5 minutes', 900: 'every 15 minutes', 3600: 'every hour', 86400: 'every day' }
/** How often a check runs, in words. */
export function everyWords(seconds: number): string {
  if (EVERY[seconds]) return EVERY[seconds]
  if (seconds % 3600 === 0) return `every ${seconds / 3600} hours`
  if (seconds % 60 === 0) return `every ${seconds / 60} minutes`
  return `every ${seconds} seconds`
}

const LATE: Record<number, string> = { 300: '5 minutes', 900: '15 minutes', 3600: '1 hour' }
/** How late a heartbeat's job may call, in round 6's words ("It may be late by" 5 minutes, 15 minutes, 1 hour). */
export function lateWords(seconds: number): string {
  if (LATE[seconds]) return LATE[seconds]
  if (seconds % 3600 === 0) return `${seconds / 3600} hours`
  if (seconds % 60 === 0) return `${seconds / 60} minutes`
  return `${seconds} seconds`
}

/** What a check asks, as the page writes it: the address, or for a port check its name and port, for a DNS check its
 * name and record. A heartbeat asks nothing (its job calls Pulse), and the address its job calls holds the heartbeat's
 * secret, so the picker and the actions line say what it waits for; the address is in its popup (round 6). */
export function targetOf(m: Pick<UptimeMonitor, 'kind' | 'url' | 'config'>): string {
  const c = m.config ?? {}
  if (m.kind === 'heartbeat') return 'a call from your job'
  if (m.kind === 'port' && typeof c.port === 'number') return `${m.url}:${c.port}`
  if (m.kind === 'dns' && typeof c.record === 'string') return `${m.url} (${c.record} record)`
  return m.url
}

export function checkInfo(m: UptimeMonitor): CheckInfo {
  return {
    id: m.id,
    name: m.name,
    kind: m.kind || 'page',
    target: targetOf(m),
    every: everyWords(m.check_interval_seconds),
    places: m.places && m.places.length > 0 ? m.places : ['gva'],
    ...(m.kind === 'heartbeat' && typeof m.config?.grace === 'number' ? { late: `up to ${lateWords(m.config.grace)} late` } : {}),
  }
}

// ─── Days ────────────────────────────────────────────────────────────────────────────────────────────────────────

const availabilityOf = (up: number, failed: number): number | null => (up + failed > 0 ? (up / (up + failed)) * 100 : null)
const overlapMs = (a: number, b: number, lo: number, hi: number) => Math.max(0, Math.min(b, hi) - Math.max(a, lo))

/** A day's state, as status.ciphera.net colours it: an outage, no checks, only "couldn't check", slow, or up. */
function stateOf(availability: number | null, outages: number, downtimeMin: number, b: Bucket | undefined): DayState {
  if (outages > 0 || downtimeMin > 0) return 'down'
  if (availability == null) return (b?.unseen ?? 0) > 0 ? 'unseen' : 'none'
  if (b?.maxMs != null && b.maxMs > SLOW_MS) return 'slow'
  return 'ok'
}

/**
 * The site days of a window, oldest first, each with its figures: every day of the window is there, the ones with no
 * checks too (their figures null, so a chart breaks there). Outages and downtime come from the outages themselves,
 * clipped to each day; the rest from the server's rollup of the day.
 */
export function checkDays(stats: readonly UptimeDailyStat[], episodes: readonly Episode[], window: { startMs: number; endMs: number }, tz: string | null, now: number): CheckDay[] {
  const byKey = new Map(stats.map((d) => [d.date.slice(0, 10), dayBucketOf(d, tz)]))
  const spans = episodes.filter((e) => e.kind === 'down').map((e) => ({ startMs: e.start.getTime(), endMs: e.end?.getTime() ?? now }))
  const lastMs = Math.min(window.endMs, now) - 1
  if (lastMs < window.startMs) return []
  const first = zoneDayKey(new Date(window.startMs), tz)
  const last = zoneDayKey(new Date(lastMs), tz)
  const out: CheckDay[] = []
  for (let key = first, n = 0; key <= last && n < 400; key = shiftDayKey(key, 1), n++) {
    const lo = zoneDayStartMs(key, tz)
    const hi = zoneDayStartMs(shiftDayKey(key, 1), tz)
    const b = byKey.get(key)
    let outages = 0
    let downMs = 0
    for (const s of spans) {
      if (s.startMs >= lo && s.startMs < hi) outages++
      downMs += overlapMs(s.startMs, s.endMs, lo, Math.min(hi, now))
    }
    const availability = b ? availabilityOf(b.up, b.failed) : null
    const downtimeMin = Math.round(downMs / 60_000)
    out.push({
      key,
      dateObj: new Date(`${key}T00:00:00Z`),
      state: stateOf(availability, outages, downtimeMin, b),
      availability,
      outages,
      downtimeMin,
      avgMs: b && b.samples > 0 ? b.avgMs : null,
      p95Ms: b && b.samples > 0 ? b.p95Ms : null,
      maxMs: b && b.samples > 0 ? b.maxMs : null,
    })
  }
  return out
}

/** Availability over days: every day's up and down checks added up, so a busy day weighs what it holds. */
export function availabilityOver(stats: readonly UptimeDailyStat[]): number | null {
  let up = 0
  let failed = 0
  for (const d of stats) {
    up += d.successful_checks + d.degraded_checks
    failed += d.failed_checks
  }
  return availabilityOf(up, failed)
}

/**
 * The average answer over days, each day's average weighted by the checks it averaged (its checks less the ones that
 * could not see the site): what pulse-backend's summarizeDailyBuckets computes for the same days. A day with no timed
 * answer weighs nothing.
 */
export function averageOver(stats: readonly UptimeDailyStat[]): number | null {
  let sum = 0
  let weight = 0
  for (const d of stats) {
    const timed = d.total_checks - (d.inconclusive_checks ?? 0)
    if (timed <= 0 || d.min_response_time_ms == null) continue
    sum += d.avg_response_time_ms * timed
    weight += timed
  }
  return weight > 0 ? sum / weight : null
}

/** Seconds a window held of the outages (an outage going on counts up to now). */
export function downtimeIn(episodes: readonly Episode[], window: { startMs: number; endMs: number }, now: number): number {
  let ms = 0
  for (const e of episodes) if (e.kind === 'down') ms += overlapMs(e.start.getTime(), e.end?.getTime() ?? now, window.startMs, Math.min(window.endMs, now))
  return Math.round(ms / 1000)
}

/** The window of a range of site days: its first midnight to the midnight after its last day, never past now. */
export function windowOf(range: { start: string; end: string }, tz: string | null, now: number): { startMs: number; endMs: number } {
  return { startMs: zoneDayStartMs(range.start, tz), endMs: Math.min(zoneDayStartMs(shiftDayKey(range.end, 1), tz), now) }
}

/**
 * The hours of a one-day window, oldest first: every hour from its first instant (the site's midnight) to its end,
 * never past now, each with the server's figures for it. The server cuts hours in the site's zone, so they fall on the
 * window's own hour marks; an hour it did not answer is one no check ran in (its figures null). Outages and downtime come
 * from the outages themselves, clipped to each hour, as checkDays does for days.
 */
export function hoursIn(window: { startMs: number; endMs: number }, hours: readonly Bucket[], episodes: readonly Episode[], now: number): CheckHour[] {
  const byStart = new Map(hours.map((b) => [b.date.getTime(), b]))
  const spans = episodes.filter((e) => e.kind === 'down').map((e) => ({ startMs: e.start.getTime(), endMs: e.end?.getTime() ?? now }))
  const end = Math.min(window.endMs, now)
  const out: CheckHour[] = []
  // At most 25 hours: a site day on the day the clocks go back.
  for (let lo = window.startMs; lo < end && out.length < 25; lo += HOUR_MS) {
    const hi = lo + HOUR_MS
    const b = byStart.get(lo)
    if (!b || b.samples <= 0) {
      out.push({ dateObj: new Date(lo), avgMs: null, p95Ms: null, outages: null, downtimeMin: null })
      continue
    }
    let outages = 0
    let downMs = 0
    for (const s of spans) {
      if (s.startMs >= lo && s.startMs < hi) outages++
      downMs += overlapMs(s.startMs, s.endMs, lo, Math.min(hi, now))
    }
    out.push({ dateObj: new Date(lo), avgMs: b.avgMs, p95Ms: b.p95Ms, outages, downtimeMin: Math.round(downMs / 60_000) })
  }
  return out
}

/** A one-day range's hours for the deck, or null where it has no measured hour (the deck then draws its days). */
function deckHours(range: { start: string; end: string }, window: { startMs: number; endMs: number }, hours: readonly Bucket[] | null, episodes: readonly Episode[], now: number): CheckHour[] | null {
  if (range.start !== range.end || !hours || !hours.some((b) => b.samples > 0)) return null
  return hoursIn(window, hours, episodes, now)
}

// ─── The tiles: every check's row ────────────────────────────────────────────────────────────────────────────────

/** One check's row of tiles over a window, from its monitor's status and the site's episodes. */
export function checkRow(ms: MonitorStatus, incidents: readonly UptimeIncident[] | undefined, window: { startMs: number; endMs: number }, tz: string | null, now: number): CheckRow {
  const episodes = episodesOf(incidents, ms.monitor.id)
  const stats = ms.daily_stats ?? []
  return {
    check: checkInfo(ms.monitor),
    days: checkDays(stats, episodes, window, tz, now),
    availability: availabilityOver(stats),
    status: statusOf(ms.monitor, episodes),
  }
}

/** Every check's row, in the server's order (the site's first check first). */
export function checkRows(monitors: readonly MonitorStatus[] | null | undefined, incidents: readonly UptimeIncident[] | undefined, window: { startMs: number; endMs: number }, tz: string | null, now: number): CheckRow[] {
  return (monitors ?? []).map((ms) => checkRow(ms, incidents, window, tz, now))
}

// ─── The picked check over the page's range ──────────────────────────────────────────────────────────────────────

export const HOURS_KEPT = 'Pulse keeps hours for 90 days, and this range starts before that.'

/** The range's hours, from the response-times read asked by the hour; null while it loads. */
/**
 * Each place's figures from the hourly read's summaries (phase 4: one per place that checked in the range). Null on the
 * daily path, where the server keeps no raw checks, and while the read is on its way: the Places list then says "—".
 */
export function placesOf(times: UptimeResponseTimesResponse | undefined): PlaceFigures[] | null {
  if (!times || times.granularity !== 'hour' || !Array.isArray(times.places)) return null
  return times.places.map((p) => ({
    place: p.place,
    checks: p.checks,
    availability: availabilityOf(p.up, p.failed),
    avgMs: typeof p.avg_response_ms === 'number' ? p.avg_response_ms : null,
  }))
}

export function hoursOf(times: UptimeResponseTimesResponse | undefined): { hours: Bucket[] | null; missing: string | null } {
  if (!times) return { hours: null, missing: null }
  if (times.granularity !== 'hour') return { hours: [], missing: HOURS_KEPT }
  return { hours: times.buckets.map((b) => bucketOf(b, HOUR_MS)), missing: null }
}

export interface ModelInput {
  monitor: UptimeMonitor
  /** The monitor's days over the range (the status read). */
  stats: readonly UptimeDailyStat[]
  /** The site's episodes over the range (the incidents read); this check's are taken from them. */
  incidents: readonly UptimeIncident[] | undefined
  /** The range asked by the hour (getUptimeResponseTimes with hours): its hours and its exact summary. */
  times: UptimeResponseTimesResponse | undefined
  checks: UptimeCheck[] | undefined
  range: { start: string; end: string }
  /**
   * The period before: its days and episodes once read, null when there is none to compare with. On a one-day range
   * its hours too (`times`, the response-times read asked by the hour), for the deck's dashed line by the hour.
   */
  before: {
    stats: readonly UptimeDailyStat[]
    incidents: readonly UptimeIncident[] | undefined
    range: { start: string; end: string }
    times?: UptimeResponseTimesResponse | undefined
  } | null | undefined
  tz: string | null
  now: number
}

export function checkModel(input: ModelInput): CheckModel {
  const { monitor, stats, incidents, times, checks, range, before, tz, now } = input
  const windowMs = windowOf(range, tz, now)
  const all = episodesOf(incidents, monitor.id)
  // The range's episodes: the ones that overlap it (the incidents read answers those; an ongoing one reaches now).
  const episodes = all.filter((e) => (e.end?.getTime() ?? now) > windowMs.startMs && e.start.getTime() < windowMs.endMs)
  const days = checkDays(stats, episodes, windowMs, tz, now)
  const { hours, missing } = hoursOf(times)
  let prev: Before | null | undefined
  if (before === null) prev = null
  else if (before === undefined) prev = undefined
  else {
    const prevWindow = windowOf(before.range, tz, now)
    const prevEpisodes = episodesOf(before.incidents, monitor.id)
    prev = {
      avgMs: averageOver(before.stats),
      days: checkDays(before.stats, prevEpisodes, prevWindow, tz, now),
      hours: range.start === range.end ? deckHours(before.range, prevWindow, hoursOf(before.times).hours, prevEpisodes, now) : null,
    }
  }
  return {
    monitor,
    status: statusOf(monitor, all),
    days,
    episodes,
    checks,
    hours,
    hoursMissing: missing,
    hourly: deckHours(range, windowMs, hours, episodes, now),
    availability: availabilityOver(stats),
    avgMs: averageOver(stats),
    p95Ms: times?.summary?.p95_response_time_ms ?? null,
    places: placesOf(times),
    outages: days.reduce((n, d) => n + d.outages, 0),
    downtimeSeconds: downtimeIn(episodes, windowMs, now),
    before: prev,
    windowMs,
    tz,
    now,
  }
}

/** How long an episode lasted, or has lasted so far. */
export function episodeSeconds(e: Episode, now: number): number {
  return Math.max(0, Math.round(((e.end?.getTime() ?? now) - e.start.getTime()) / 1000))
}
