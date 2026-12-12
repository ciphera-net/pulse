// The status page popup's badge preview (beta uptime-module, phase 6): the page's read as the server would answer it,
// built from the dashboard's own reads of the site (its checks' 90 days, their outages and its planned work), so the
// preview is drawn by the very code the public badge is (statusModel, badgeSvg) and shows what the site would see once
// the page is published. Pure.
import type { PublicStatusPage, PublicStatusWork, StatusBadgeLook, StatusBadgeTheme } from '@/lib/api/statusPage'
import type { MonitorStatus, UptimeIncident, UptimeMaintenanceWindow } from '@/lib/api/uptime'
import { badgeSvg } from './badge'
import { statusModel } from './model'

export interface PreviewInput {
  site: PublicStatusPage['site']
  /** The site's checks over the tiles' 90 days, as the dashboard reads them. */
  monitors: readonly MonitorStatus[]
  incidents: readonly UptimeIncident[]
  windows: readonly UptimeMaintenanceWindow[]
  /** The checks the page shows, in its order. */
  ids: readonly string[]
  showHistory: boolean
  showMaintenance: boolean
  look: StatusBadgeLook
  /** The badge's colours (R65, R69). */
  theme: StatusBadgeTheme
  /** The site's day today, "YYYY-MM-DD". */
  today: string
  now: number
}

/** The read the server would answer for these settings, from the dashboard's data. */
export function previewPage(p: PreviewInput): PublicStatusPage {
  const byId = new Map(p.monitors.map((m) => [m.monitor.id, m]))
  const shown = p.ids.flatMap((id) => (byId.has(id) ? [byId.get(id) as MonitorStatus] : []))
  const ids = new Set(shown.map((m) => m.monitor.id))
  const work: PublicStatusWork[] = p.windows
    .filter((w) => w.monitor_ids.some((id) => ids.has(id)))
    .map((w) => ({
      id: w.id, name: w.name, starts_at: w.starts_at, ends_at: w.ends_at, repeats: w.repeats,
      monitor_ids: w.monitor_ids.filter((id) => ids.has(id)), notice_text: w.notice_on ? w.notice_text : '',
      now: w.now, next: w.next, last: w.last, occurrences: w.occurrences,
    }))
  return {
    site: p.site,
    status: 'operational',
    badge_look: p.look,
    badge_theme: p.theme,
    show_history: p.showHistory,
    show_maintenance: p.showMaintenance,
    checks: shown.map((m) => ({
      monitor: {
        id: m.monitor.id, name: m.monitor.name, kind: m.monitor.kind || 'page', enabled: m.monitor.enabled,
        places: m.monitor.places && m.monitor.places.length > 0 ? m.monitor.places : ['gva'],
        check_interval_seconds: m.monitor.check_interval_seconds, timeout_seconds: m.monitor.timeout_seconds,
        last_status: m.monitor.last_status, last_checked_at: m.monitor.last_checked_at,
      },
      daily_stats: m.daily_stats,
      overall_uptime: m.overall_uptime,
    })),
    incidents: p.incidents
      .filter((i) => i.status === 'down' && ids.has(i.monitor_id))
      .map((i) => ({ id: i.id, monitor_id: i.monitor_id, started_at: i.started_at, ended_at: i.ended_at, cause: '', status_code: null })),
    maintenance: p.showMaintenance ? work : null,
    start_date: p.today,
    end_date: p.today,
    utc_days_before: null,
    generated_at: new Date(p.now).toISOString(),
  }
}

/** The badge for these settings as an SVG document, drawn as the public badge is. */
export function previewBadge(p: PreviewInput): string {
  return badgeSvg(statusModel(previewPage(p), p.now), p.look, p.theme)
}
