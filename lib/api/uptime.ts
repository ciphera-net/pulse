import apiRequest, { API_URL, ApiError, type SendOptions } from './client'
import { rangeQuery } from './rangeQuery'
import { sitePath, type SiteRef } from '@/lib/scope/site-ref'

// * Types for uptime monitoring — mirrors pulse-backend internal/database/uptime.go
// * (migration 135: TLS observation, p50/p95, incidents, response-time series).
// *
// * A check has three results (pulse-backend internal/uptime/classify.go, 23-11-2026): 'up', 'down', and
// * 'inconclusive' when something answered in the site's place or refused the checker (a bot check, a 401, 403,
// * 407 or 429, a redirect to another address). An inconclusive check counts neither for nor against
// * availability, and the page calls it "Couldn't check". 'degraded' is the state of before that rule: no new
// * check carries it, old rows and the demo's slow-response incident still do.

/** What one check found, or what a monitor is confirmed to be. */
export type UptimeResult = 'up' | 'down' | 'inconclusive' | 'degraded'

/**
 * What a check asks (pulse-backend migration 306, the Uptime module, beta uptime-module). The checker runs `page`
 * today; the server refuses the other kinds until the phase that teaches the checker each one
 * (Pulse/docs/plans/07-12-2026-uptime-module-build-plan.md).
 */
export type UptimeCheckKind = 'page' | 'keyword' | 'api' | 'port' | 'dns' | 'heartbeat' | 'expiry'

/** Where a check runs from (owner ruling R40: five places; Geneva on every plan, up to three of the five on Business). */
export type UptimePlace = 'gva' | 'fra' | 'lon' | 'iad' | 'sin'

/** One place's own view of a check over a range, from its raw checks (only where the server keeps them). */
export interface UptimePlaceSummary {
  place: string
  checks: number
  /** Its own results: up and failed; a check that could not see the site counts on neither side. */
  up: number
  failed: number
  avg_response_ms: number | null
}

export interface UptimeMonitor {
  id: string
  site_id: string
  name: string
  url: string
  check_interval_seconds: number
  expected_status_code: number
  timeout_seconds: number
  enabled: boolean
  last_checked_at: string | null
  last_status: UptimeResult | 'unknown'
  last_response_time_ms: number | null
  // * Observed by the checker's own TLS handshake; null until the first HTTPS
  // * check after the 135 deploy (or for plain-HTTP endpoints).
  tls_expires_at: string | null
  tls_issuer: string | null
  tls_checked_at: string | null
  created_at: string
  updated_at: string
  /** What the check asks (migration 306). Absent from a server before it, where every check is a page check. */
  kind?: string
  /** The kind's own settings ({} for a page check). */
  config?: Record<string, unknown> | null
  /** Where the check runs from. Absent from a server before migration 306, where every check runs from Geneva. */
  places?: string[] | null
  /**
   * A heartbeat's token (migration 313): the secret in the address its job calls, `<API host>/heartbeat/<token>`
   * (heartbeatAddress). Absent for every other kind.
   */
  heartbeat_token?: string | null
  /** When a heartbeat's job last called; absent until it first does, and for every other kind. */
  last_ping_at?: string | null
}

/**
 * A new heartbeat token: 128 random bits from the browser's own generator, as the 32 lower-case hex characters the
 * server takes (pulse-backend internal/api/uptime_checks.go). The popup makes it so the address shows before the check
 * is saved (round 6).
 */
export function newHeartbeatToken(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** The address a heartbeat's job calls each time it runs: the API host's root, not its /api/v1 (the ping route). */
export function heartbeatAddress(token: string): string {
  return `${API_URL.replace(/\/+$/, '')}/heartbeat/${token}`
}

/**
 * What a check counted as. Beside the raw results, 'maintenance': a check that was not up inside planned work, kept with
 * its raw status and counted neither way (phase 5; pulse-backend migration 315).
 */
export type UptimeEffectiveResult = UptimeResult | 'maintenance'

export interface UptimeCheck {
  id: string
  monitor_id: string
  status: UptimeResult
  effective_status?: UptimeEffectiveResult | null
  response_time_ms: number | null
  status_code: number | null
  error_message: string | null
  checked_at: string
}

export interface UptimeDailyStat {
  monitor_id: string
  date: string
  total_checks: number
  successful_checks: number
  failed_checks: number
  degraded_checks: number
  /** Checks that could not see the site. Absent from a server older than 23-11-2026. */
  inconclusive_checks?: number
  avg_response_time_ms: number
  min_response_time_ms: number | null
  max_response_time_ms: number | null
  // * null on days whose raw checks were purged before the percentile backfill
  // * — rendered as an em dash, never fabricated.
  p50_response_time_ms: number | null
  p95_response_time_ms: number | null
  uptime_percentage: number
}

export interface MonitorStatus {
  monitor: UptimeMonitor
  daily_stats: UptimeDailyStat[] | null
  overall_uptime: number
  /** The check's destinations Pulse switched off after 20 failed sends in a row (phase 7); absent when none. */
  alerts_off?: UptimeAlertKind[]
}

export interface UptimeStatusResponse {
  monitors: MonitorStatus[] | null
  overall_uptime: number
  status: 'operational' | 'degraded' | 'down' | 'inconclusive'
  total_monitors: number
  /** Newest pre-conversion (UTC-bucketed) rollup date within the requested
   * range, or null when every day in range is a site-timezone day. Days at or
   * before it can never be re-bucketed — their raw checks are purged — so the
   * UI labels the boundary (22-08-2026 site-timezone alignment). */
  utc_days_before: string | null
}

// * An episode: a run of one confirmed status other than up. 'down' is an outage; 'inconclusive' is a stretch the
// * checker could not see the site, which is never downtime. ended_at null = ongoing.
export interface UptimeIncident {
  id: string
  monitor_id: string
  started_at: string
  ended_at: string | null
  status: 'down' | 'inconclusive' | 'degraded'
  first_error_message: string | null
  first_status_code: number | null
  failed_checks: number
}

export interface UptimeIncidentsResponse {
  incidents: UptimeIncident[]
  start_date: string
  end_date: string
}

export interface UptimeResponseTimeBucket {
  bucket_start: string
  samples: number
  avg_response_time_ms: number | null
  p50_response_time_ms: number | null
  p95_response_time_ms: number | null
  min_response_time_ms: number | null
  max_response_time_ms: number | null
  failed_checks: number
  degraded_checks: number
  /** In `samples`, and on neither side of availability. Absent from a server older than 23-11-2026. */
  inconclusive_checks?: number
}

export interface UptimeResponseTimeSummary {
  samples: number
  avg_response_time_ms: number | null
  // * Exact over raw checks (hour source); null on the daily source — a
  // * range-wide percentile cannot be re-derived from per-day ones.
  p50_response_time_ms: number | null
  p95_response_time_ms: number | null
  failed_checks: number
  degraded_checks: number
  inconclusive_checks?: number
}

export interface UptimeResponseTimesResponse {
  // * The SERVER owns this decision and echoes it — hourly from raw checks for
  // * short recent ranges, daily from the rollups beyond. Never re-bucket.
  granularity: 'hour' | 'day'
  buckets: UptimeResponseTimeBucket[]
  summary: UptimeResponseTimeSummary | null
  /** Each place's own view, on the hourly path only (null on the daily one, and absent before phase 4's server). */
  places?: UptimePlaceSummary[] | null
  start_date: string
  end_date: string
}

/**
 * The one period an uptime read hands to the server: All time, which the server resolves to the rollup's own span.
 * Every other view is sent as dates. The uptime routes know no other period, and one they do not know is not an
 * error to them: the dates are simply absent and the answer covers the server's default of 90 days. So the type
 * refuses any other token (the dashboard's "30d" or "today" reached the status read through its tile until
 * 23-11-2026).
 */
export type UptimePeriodToken = 'all'

/**
 * Fetches the uptime status overview for all monitors of a site.
 * Dates are the site's calendar days (the server cuts them in the site's timezone since 22-08-2026).
 */
export async function getUptimeStatus(site: SiteRef, startDate?: string, endDate?: string, period?: UptimePeriodToken): Promise<UptimeStatusResponse> {
  const params = new URLSearchParams()
  if (period === 'all') {
    // All time — the server resolves it to the uptime rollup's own span (PULSE-20).
    params.append('period', period)
  } else {
    if (startDate) params.append('start_date', startDate)
    if (endDate) params.append('end_date', endDate)
  }
  const query = params.toString()
  return apiRequest<UptimeStatusResponse>(sitePath(site, `/uptime/status${query ? `?${query}` : ''}`))
}

/**
 * Fetches incident episodes overlapping the range, newest first. The default
 * limit is the API's maximum — the ledger states its count as fact, so it
 * fetches as much fact as the API allows and labels the cutoff if it hits it.
 */
export async function getUptimeIncidents(site: SiteRef, startDate: string, endDate: string, limit = 200, period?: UptimePeriodToken): Promise<UptimeIncidentsResponse> {
  return apiRequest<UptimeIncidentsResponse>(sitePath(site, `/uptime/incidents?${rangeQuery(startDate, endDate, period)}&limit=${limit}`))
}

/**
 * Fetches the server-bucketed latency series + range summary for a monitor.
 *
 * `hours` asks for the range by the hour wherever the server still keeps the raw checks (90 days), however long the
 * range (the Uptime module's "When it is slow"). The server decides and echoes `granularity`: a range it cannot
 * answer by the hour comes back by the day, and the caller says so instead of drawing hours it does not have.
 */
export async function getUptimeResponseTimes(site: SiteRef, monitorId: string, startDate: string, endDate: string, period?: UptimePeriodToken, hours = false): Promise<UptimeResponseTimesResponse> {
  return apiRequest<UptimeResponseTimesResponse>(sitePath(site, `/uptime/monitors/${monitorId}/response-times?${rangeQuery(startDate, endDate, period)}${hours ? '&granularity=hour' : ''}`))
}

/**
 * Fetches recent checks for a specific monitor.
 */
export async function getMonitorChecks(site: SiteRef, monitorId: string, limit = 50): Promise<UptimeCheck[]> {
  const res = await apiRequest<{ checks: UptimeCheck[] }>(sitePath(site, `/uptime/monitors/${monitorId}/checks?limit=${limit}`))
  return res?.checks ?? []
}

/**
 * The checks a monitor made between two instants, oldest first, at most `limit` (an incident's "Checks during it").
 * `more` says the window held more than the limit.
 */
export async function getMonitorChecksBetween(site: SiteRef, monitorId: string, from: string, to: string, limit = 200): Promise<{ checks: UptimeCheck[]; more: boolean }> {
  const params = new URLSearchParams({ from, to, limit: String(limit) })
  const res = await apiRequest<{ checks: UptimeCheck[]; more?: boolean }>(sitePath(site, `/uptime/monitors/${monitorId}/checks?${params.toString()}`))
  // A server that does not know the window (older than pulse-backend's checks window) answers the newest checks: only
  // the ones inside the window are the incident's, so the list keeps those, oldest first, and draws nothing it guessed.
  const lo = Date.parse(from)
  const hi = Date.parse(to)
  const checks = (res?.checks ?? [])
    .filter((c) => { const at = Date.parse(c.checked_at); return at >= lo && at <= hi })
    .sort((a, b) => Date.parse(a.checked_at) - Date.parse(b.checked_at))
  return { checks, more: res?.more === true }
}

// ─── What the checker saw (beta uptime-module, phase 2; pulse-backend internal/uptime/seen.go) ─────────────────────

/** A step of a check's request, in the order they run: the DNS lookup, connecting, the TLS handshake, the wait for the
 * first byte, the download. */
export type UptimeStepName = 'dns' | 'connect' | 'tls' | 'wait' | 'download'

/** One step: how long it took, or, where the request failed, how long it ran until it did. */
export interface UptimeCheckStep {
  step: UptimeStepName
  ms: number
  failed?: boolean
}

/**
 * What the checker saw on the check that opened an incident: the request's steps as far as they went and, when an
 * answer came back, its status line, its headers (names in lower case) and the first 2 KB of its body.
 */
export interface UptimeCheckSeen {
  check_id: string
  steps: UptimeCheckStep[]
  status_line: string | null
  headers: [string, string][] | null
  body: string | null
  body_cut: boolean
  /**
   * A picture of the page the checker got, as a data URL (WebP), drawn by the Lighthouse runner on the desktop view
   * just after the check (migration 312): at most one an hour for a check, none when the render failed. Absent from a
   * server before it.
   */
  picture?: string | null
  picture_width?: number | null
  picture_height?: number | null
}

/**
 * What the checker saw on one check, or null when nothing was kept for it (a check that opened no incident, or one
 * made before the checker kept them). A member read behind the beta with no public route, so it takes a plain site id
 * and the page never asks it under a public scope.
 */
export async function getUptimeCheckSeen(siteId: string, monitorId: string, checkId: string): Promise<UptimeCheckSeen | null> {
  try {
    return await apiRequest<UptimeCheckSeen>(`/sites/${siteId}/uptime/monitors/${monitorId}/checks/${checkId}/seen`)
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null
    throw e
  }
}

/**
 * A domain expiry check's registration, as the registry last told Pulse (phase 3; pulse-backend migration 314, read
 * once a day over RDAP). Every fact is null where the registry does not publish it.
 */
export interface UptimeDomainFacts {
  monitor_id: string
  /** The registered domain the facts are for. */
  domain: string
  /** The last read. */
  read_at: string
  /** Why the last read got no answer: 'no registry service', 'not found', or 'read failed: …'; null when it answered. */
  read_error: string | null
  /** The last read that answered; the facts are from it (kept through later failed reads). */
  answered_at: string | null
  expires_at: string | null
  registered_at: string | null
  registrar: string | null
  registrar_url: string | null
  name_servers: string[] | null
  transfer_lock: boolean | null
  dnssec: boolean | null
  /** When Pulse emailed the warning for the expiry shown (pulse-backend migration 319); null before it did. */
  warned_at: string | null
}

/** A domain expiry check's registration; null until Pulse has read it (404). A member read behind the beta. */
export async function getUptimeDomain(siteId: string, monitorId: string): Promise<UptimeDomainFacts | null> {
  try {
    return await apiRequest<UptimeDomainFacts>(`/sites/${siteId}/uptime/monitors/${monitorId}/domain`)
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null
    throw e
  }
}

// ─── The Uptime module's writes (beta uptime-module; pulse-backend internal/api/uptime_checks.go) ──────────────────

/** What the add check popup sends. Missing numbers take the server's page defaults (200 expected, a 30 s timeout). */
export interface UptimeCheckInput {
  name: string
  kind: UptimeCheckKind
  url: string
  config?: Record<string, unknown>
  places?: UptimePlace[]
  check_interval_seconds: number
  expected_status_code?: number
  timeout_seconds?: number
  /** The edit only: false stops the check without deleting it. A new check always runs. */
  enabled?: boolean
  /** A heartbeat's token (newHeartbeatToken). An edit that sends none keeps the heartbeat's address. */
  heartbeat_token?: string
}

/**
 * Why the server refused a check, from its answer's body: the field it names (the popup shows the words under it)
 * and, for a plan limit, the code PLAN_LIMIT_EXCEEDED (a 403), so the popup can say it is the plan's.
 */
export interface UptimeCheckRefusal {
  error: string
  field?: string
  code?: string
}

/** Adds a check to the site (403 PLAN_LIMIT_EXCEEDED past the plan's checks, places or interval; 422 a bad field). */
export async function createUptimeCheck(siteId: string, input: UptimeCheckInput): Promise<UptimeMonitor> {
  return apiRequest<UptimeMonitor>(`/sites/${siteId}/uptime/monitors`, {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

/** Changes a check: the whole check is sent, as the popup holds it. */
export async function updateUptimeCheck(siteId: string, monitorId: string, input: UptimeCheckInput): Promise<UptimeMonitor> {
  return apiRequest<UptimeMonitor>(`/sites/${siteId}/uptime/monitors/${monitorId}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })
}

/** Deletes a check and its history. `keepalive` lets an Undo window's last send outlive the page (useDeferredRemoval). */
export async function deleteUptimeCheck(siteId: string, monitorId: string, send: SendOptions = {}): Promise<void> {
  await apiRequest(`/sites/${siteId}/uptime/monitors/${monitorId}`, { method: 'DELETE', keepalive: send.keepalive })
}

/** A check's whole body as it is now, for a change of one part (the server's PATCH takes the whole check). */
export function checkInputOf(m: UptimeMonitor): UptimeCheckInput {
  return {
    name: m.name,
    kind: (m.kind || 'page') as UptimeCheckKind,
    url: m.url,
    config: m.config && Object.keys(m.config).length > 0 ? m.config : undefined,
    places: (m.places && m.places.length > 0 ? m.places : ['gva']) as UptimePlace[],
    check_interval_seconds: m.check_interval_seconds,
    expected_status_code: m.expected_status_code,
    timeout_seconds: m.timeout_seconds,
    enabled: m.enabled,
  }
}

// ─── A check's alerts (beta uptime-module, phase 7; pulse-backend internal/api/uptime_alerts.go, migration 325) ─────

/** Where a check's alerts can post, in the popup's order (round 6). */
export type UptimeAlertKind = 'slack' | 'discord' | 'webhook'
export const UPTIME_ALERT_KINDS: UptimeAlertKind[] = ['slack', 'discord', 'webhook']
/** Each destination's name as the popup and its lines say it (R47). */
export const UPTIME_ALERT_NAMES: Record<UptimeAlertKind, string> = { slack: 'Slack', discord: 'Discord', webhook: 'Webhook' }

/**
 * Who gets a check's outage emails: the whole team, its admins, the reader ("me"), another member who chose "Only me"
 * ("member": owner ruling R48, a choice the reader keeps but cannot make) or nobody.
 */
export type UptimeAlertEmail = 'team' | 'admins' | 'me' | 'member' | 'off'

/** One destination as the server holds it. Its address is the credential to post there, shown to who may manage uptime. */
export interface UptimeAlertDestination {
  on: boolean
  address: string
  /** A webhook's signing secret; absent for Slack and Discord. */
  secret?: string
  /** 'failed' when Pulse switched it off after 20 failed sends in a row; an edit that turns it on clears it. */
  off_reason: 'failed' | null
  last_status: number | null
  last_sent_at: string | null
}

export interface UptimeAlerts {
  email: UptimeAlertEmail
  slack: UptimeAlertDestination | null
  discord: UptimeAlertDestination | null
  webhook: UptimeAlertDestination | null
}

/** One destination as the popup saves it: on or off, and its address when new or changed (absent keeps the stored one). */
export interface UptimeAlertDestinationInput {
  on: boolean
  address?: string
}

/** What the popup saves: a destination left out is unchanged, null removes it. */
export interface UptimeAlertsInput {
  email?: UptimeAlertEmail
  slack?: UptimeAlertDestinationInput | null
  discord?: UptimeAlertDestinationInput | null
  webhook?: UptimeAlertDestinationInput | null
}

/** What a test came to: whether anything answered, whether it took the message, and its status. */
export interface UptimeAlertTestResult {
  reached: boolean
  sent: boolean
  status: number | null
}

export async function getUptimeAlerts(siteId: string, monitorId: string): Promise<UptimeAlerts> {
  return apiRequest<UptimeAlerts>(`/sites/${siteId}/uptime/monitors/${monitorId}/alerts`)
}

export async function saveUptimeAlerts(siteId: string, monitorId: string, input: UptimeAlertsInput): Promise<UptimeAlerts> {
  return apiRequest<UptimeAlerts>(`/sites/${siteId}/uptime/monitors/${monitorId}/alerts`, {
    method: 'PUT',
    body: JSON.stringify(input),
  })
}

/** "Send a test": one message to the typed address, or the stored one when none is given. */
export async function testUptimeAlert(siteId: string, monitorId: string, kind: UptimeAlertKind, address?: string): Promise<UptimeAlertTestResult> {
  return apiRequest<UptimeAlertTestResult>(`/sites/${siteId}/uptime/monitors/${monitorId}/alerts/test`, {
    method: 'POST',
    body: JSON.stringify(address ? { kind, address } : { kind }),
  })
}

/**
 * Why an address is not one a destination of `kind` takes, in R47's words, or null when it is: the server's own rules
 * (pulse-backend uptime.ValidateAlertAddress), said before the save so a refusal is rare. The server still decides.
 */
export function alertAddressRefusal(kind: UptimeAlertKind, raw: string): string | null {
  const words: Record<UptimeAlertKind, string> = {
    slack: 'Use a Slack webhook address. It starts with https://hooks.slack.com/.',
    discord: 'Use a Discord webhook address. It starts with https://discord.com/api/webhooks/.',
    webhook: 'Use an https address.',
  }
  const value = raw.trim()
  let u: URL
  try {
    u = new URL(value)
  } catch {
    return words[kind]
  }
  if (value.length > 2048 || /\s/.test(value) || u.protocol !== 'https:' || (u.port !== '' && u.port !== '443') || u.username || u.password || u.hash) {
    return words[kind]
  }
  const host = u.hostname.toLowerCase()
  if (kind === 'slack' && (host !== 'hooks.slack.com' || u.pathname.replace(/\//g, '') === '')) return words.slack
  if (kind === 'discord' && (!['discord.com', 'discordapp.com', 'ptb.discord.com', 'canary.discord.com'].includes(host) || !u.pathname.startsWith('/api/') || !u.pathname.includes('/webhooks/'))) return words.discord
  if (kind === 'webhook' && (host === 'localhost' || host.endsWith('.localhost'))) return words.webhook
  return null
}

/** A test's result as the popup's line says it (R47). */
export function alertTestLine(kind: UptimeAlertKind, r: UptimeAlertTestResult): string {
  const name = UPTIME_ALERT_NAMES[kind]
  if (!r.reached || r.status == null) return 'Pulse could not reach this address.'
  if (r.sent) return `Pulse sent it. ${name} answered ${r.status}.`
  return `${name} did not take it: it answered ${r.status}.`
}

/** R47's line on the check's actions line for destinations Pulse switched off: "Slack alerts are off: …". */
export function alertsOffLine(kinds: UptimeAlertKind[]): string | null {
  const names = UPTIME_ALERT_KINDS.filter((k) => kinds.includes(k)).map((k) => UPTIME_ALERT_NAMES[k])
  if (names.length === 0) return null
  const who = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  return `${who} alerts are off: the last 20 sends failed. Edit the check to turn them on again.`
}

// ─── Planned work (beta uptime-module, phase 5; pulse-backend internal/api/uptime_maintenance.go, migration 315) ─────

/** One occurrence of planned work, as the server worked it out in the site's time zone. */
export interface UptimeOccurrence {
  start: string
  end: string
}

export type UptimeRepeat = 'once' | 'weekly' | 'monthly'
export type UptimeNoticeLook = 'top' | 'bottom' | 'corner'

/**
 * A maintenance window as the page reads it: as kept (its first occurrence, how it repeats, the checks it covers, the
 * notice), with the occurrence going on now, the next, the last that ended, and those inside the read's range.
 */
export interface UptimeMaintenanceWindow {
  id: string
  site_id: string
  name: string
  starts_at: string
  ends_at: string
  repeats: UptimeRepeat
  monitor_ids: string[]
  notice_on: boolean
  notice_look: UptimeNoticeLook
  notice_text: string
  notice_link: boolean
  ended_occurrence: string | null
  ended_early_at: string | null
  created_at: string
  updated_at: string
  now: UptimeOccurrence | null
  next: UptimeOccurrence | null
  last: UptimeOccurrence | null
  occurrences: UptimeOccurrence[]
}

export interface UptimeMaintenanceList {
  windows: UptimeMaintenanceWindow[]
  /** The site's time zone the occurrences were read in. */
  timezone: string
}

/** What the maintenance popup sends: the day and the times as the site reads them; the server resolves them. */
export interface UptimeMaintenanceInput {
  name: string
  day: string
  from: string
  to: string
  repeats: UptimeRepeat
  monitor_ids: string[]
  notice: { on: boolean; look: UptimeNoticeLook; text: string; link: boolean }
}

/**
 * The site's planned work: a member read behind the beta with no public route, so it takes a plain site id and the page
 * never asks it under a public scope.
 */
export async function getUptimeMaintenance(siteId: string): Promise<UptimeMaintenanceList> {
  return apiRequest<UptimeMaintenanceList>(`/sites/${siteId}/uptime/maintenance`)
}

/** Plans a window (422 a refused field; 403 without uptime.manage). */
export async function createUptimeMaintenance(siteId: string, input: UptimeMaintenanceInput): Promise<UptimeMaintenanceWindow> {
  return apiRequest<UptimeMaintenanceWindow>(`/sites/${siteId}/uptime/maintenance`, { method: 'POST', body: JSON.stringify(input) })
}

/** Changes a window: the whole window, as the popup holds it. */
export async function updateUptimeMaintenance(siteId: string, windowId: string, input: UptimeMaintenanceInput): Promise<UptimeMaintenanceWindow> {
  return apiRequest<UptimeMaintenanceWindow>(`/sites/${siteId}/uptime/maintenance/${windowId}`, { method: 'PATCH', body: JSON.stringify(input) })
}

/** Deletes a window. */
export async function deleteUptimeMaintenance(siteId: string, windowId: string): Promise<void> {
  await apiRequest(`/sites/${siteId}/uptime/maintenance/${windowId}`, { method: 'DELETE' })
}

/** "End the work now": ends the occurrence going on (409 when none is). */
export async function endUptimeMaintenance(siteId: string, windowId: string): Promise<UptimeMaintenanceWindow> {
  return apiRequest<UptimeMaintenanceWindow>(`/sites/${siteId}/uptime/maintenance/${windowId}/end`, { method: 'POST' })
}
