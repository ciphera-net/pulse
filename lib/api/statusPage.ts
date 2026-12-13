/**
 * A site's public status page (the Uptime module's phase 6, beta uptime-module; plan
 * Pulse/docs/plans/07-12-2026-uptime-module-build-plan.md, "Phase 6's design"): the settings the setup popup reads and
 * saves, and the shape of the public read the page, its feed and its badge are drawn from (pulse-backend
 * internal/api/uptime_status_page.go). The public read is fetched on the server only (lib/status-page/publicRead.ts).
 */
import apiRequest from './client'
import type { UptimeDailyStat, UptimeOccurrence, UptimeRepeat } from './uptime'

/** The badge's three looks (R26), the default first. */
export type StatusBadgeLook = 'figure' | 'words' | 'days'
export const STATUS_BADGE_LOOKS: readonly StatusBadgeLook[] = ['figure', 'words', 'days']
export const isStatusBadgeLook = (v: unknown): v is StatusBadgeLook => STATUS_BADGE_LOOKS.includes(v as StatusBadgeLook)

/** The badge's colours (R65, R69): dark for a dark website, light for a white one; the default first. */
export type StatusBadgeTheme = 'dark' | 'light'
export const STATUS_BADGE_THEMES: readonly StatusBadgeTheme[] = ['dark', 'light']
export const isStatusBadgeTheme = (v: unknown): v is StatusBadgeTheme => STATUS_BADGE_THEMES.includes(v as StatusBadgeTheme)

// ─── The settings (GET and PUT /sites/:id/uptime/status-page) ────────────────────────────────────────────────────

/**
 * The site's own domain for the page (R25): none; waiting for the record (the connector looks every two minutes);
 * live, with its certificate; failed, when Bunny refused the hostname or its certificate (the connector tries again).
 */
export type StatusDomainState = 'none' | 'waiting' | 'live' | 'failed'

export interface UptimeStatusPageSettings {
  site_id: string
  published: boolean
  /** The checks the page shows, in its order. */
  monitor_ids: string[]
  show_maintenance: boolean
  show_history: boolean
  badge_look: StatusBadgeLook
  /** The badge's colours when its address names none (absent from a server older than them: dark). */
  badge_theme?: StatusBadgeTheme
  /** The site's own domain for the page, null for none (absent from a server older than the domain part). */
  domain?: string | null
  domain_state?: StatusDomainState
  domain_checked_at?: string | null
  /** null for a page never saved: the defaults (every check, both lists, the Figure badge). */
  updated_at: string | null
}

export interface UptimeStatusPageView {
  page: UptimeStatusPageSettings
  /** The page's address at Pulse: pulse.ciphera.net/status/<the site's domain> (R41). */
  address: string
  /** Whether the site may publish: its own pages have sent a pageview. */
  can_publish: boolean
  /** The record the owner adds for the own domain: a CNAME named domain_record_name pointing at domain_target. */
  domain_target?: string
  domain_record_name?: string
  /** The page's address on its own domain once that is live, '' until then. */
  domain_address?: string
}

export type UptimeStatusPageInput = Pick<UptimeStatusPageSettings, 'published' | 'monitor_ids' | 'show_maintenance' | 'show_history' | 'badge_look' | 'badge_theme'> & {
  /** The site's own domain for the page: absent keeps the saved one, '' removes it. */
  domain?: string
}

/** Where a site's own domain points (R41), as the server names it. */
export const STATUS_DOMAIN_TARGET = 'domains.pulse.ciphera.net'

/** The page's settings, or its defaults when it was never saved. A member read behind the beta. */
export async function getUptimeStatusPage(siteId: string): Promise<UptimeStatusPageView> {
  return apiRequest<UptimeStatusPageView>(`/sites/${siteId}/uptime/status-page`)
}

/** Saves the page's settings whole (422 with the field and its words; 403 without uptime.manage). */
export async function saveUptimeStatusPage(siteId: string, input: UptimeStatusPageInput): Promise<UptimeStatusPageView> {
  return apiRequest<UptimeStatusPageView>(`/sites/${siteId}/uptime/status-page`, { method: 'PUT', body: JSON.stringify(input) })
}

/**
 * "Check now" for the site's own domain: whether Pulse finds the record now, and the page as saved (the connector may
 * have connected it since). Only a look: the connector adds the domain on its next run, within two minutes.
 */
export async function checkUptimeStatusDomain(siteId: string): Promise<{ found: boolean; view: UptimeStatusPageView }> {
  return apiRequest<{ found: boolean; view: UptimeStatusPageView }>(`/sites/${siteId}/uptime/status-page/domain-check`, { method: 'POST' })
}

// ─── The public read (GET /api/v1/status-pages/:name) ────────────────────────────────────────────────────────────

/** A check as the public page may show it: never its address or settings (the server's allowlist). */
export interface PublicStatusMonitor {
  id: string
  name: string
  kind: string
  enabled: boolean
  places: string[]
  check_interval_seconds: number
  timeout_seconds: number
  /** The confirmed status (the checker's retried result): up, down, inconclusive, or degraded on old rows. */
  last_status: string
  last_checked_at: string | null
}

export interface PublicStatusCheck {
  monitor: PublicStatusMonitor
  daily_stats: UptimeDailyStat[] | null
  overall_uptime: number
}

/** The cause classes the server sorts an outage into; the page puts each in plain words. */
export type PublicStatusCause = 'late' | 'error' | 'timeout' | 'refused' | 'dns' | 'mismatch' | 'content' | 'unreachable'

/** An outage of a shown check. Its cause is empty and its code null when the page hides past incidents. */
export interface PublicStatusIncident {
  id: string
  monitor_id: string
  started_at: string
  ended_at: string | null
  cause: PublicStatusCause | ''
  status_code: number | null
}

/** Planned work on the shown checks, as the dashboard's window view, held to the page's reach. */
export interface PublicStatusWork {
  id: string
  name: string
  starts_at: string
  ends_at: string
  repeats: UptimeRepeat
  monitor_ids: string[]
  /** The notice's text, only while the notice is switched on for the site. */
  notice_text: string
  now: UptimeOccurrence | null
  next: UptimeOccurrence | null
  last: UptimeOccurrence | null
  occurrences: UptimeOccurrence[]
}

export interface PublicStatusPage {
  site: { name: string; domain: string; timezone: string }
  /** operational, down, inconclusive, degraded (old rows) or maintenance. */
  status: string
  badge_look: StatusBadgeLook
  /** The badge's colours when its address names none (absent from a server older than them: dark). */
  badge_theme?: StatusBadgeTheme
  show_history: boolean
  show_maintenance: boolean
  checks: PublicStatusCheck[]
  incidents: PublicStatusIncident[] | null
  maintenance: PublicStatusWork[] | null
  start_date: string
  end_date: string
  utc_days_before: string | null
  generated_at: string
}
