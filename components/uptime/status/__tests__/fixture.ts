// A published status page's read, as pulse-backend's GET /api/v1/status-pages/:name answers it (internal/api/
// uptime_status_page.go): two page checks and a heartbeat shown, a domain expiry check named too, an outage that ended
// two days ago and one going on, planned work going on, coming and done. Times are fixed so every figure is exact.
import type { PublicStatusPage, PublicStatusWork } from '@/lib/api/statusPage'
import type { UptimeDailyStat } from '@/lib/api/uptime'

export const TZ = 'Europe/Brussels'
/** Wed 9 Dec 2026, 11:00 in Brussels. */
export const NOW = Date.parse('2026-12-09T10:00:00Z')
const HOUR = 3_600_000
const DAY = 24 * HOUR
const iso = (ms: number) => new Date(ms).toISOString()

/** A day of checks: `up` up and `failed` down, answering in 200 ms on average. */
export function day(monitorId: string, date: string, up: number, failed = 0, maxMs = 400): UptimeDailyStat {
  return {
    monitor_id: monitorId, date, total_checks: up + failed, successful_checks: up, failed_checks: failed, degraded_checks: 0,
    inconclusive_checks: 0, avg_response_time_ms: 200, min_response_time_ms: 100, max_response_time_ms: maxMs,
    p50_response_time_ms: 190, p95_response_time_ms: 380, uptime_percentage: (up / (up + failed)) * 100,
  }
}

export function work(over: Partial<PublicStatusWork>): PublicStatusWork {
  return {
    id: 'w', name: 'Work', starts_at: iso(NOW), ends_at: iso(NOW + HOUR), repeats: 'once', monitor_ids: ['home'], notice_text: '',
    now: null, next: null, last: null, occurrences: [], ...over,
  }
}

export function fixture(over: Partial<PublicStatusPage> = {}): PublicStatusPage {
  return {
    site: { name: 'Halden Cycles', domain: 'haldencycles.example', timezone: TZ },
    status: 'down',
    badge_look: 'figure',
    show_history: true,
    show_maintenance: true,
    checks: [
      {
        monitor: { id: 'home', name: 'Home page', kind: 'page', enabled: true, places: ['gva'], check_interval_seconds: 60, timeout_seconds: 30, last_status: 'up', last_checked_at: iso(NOW) },
        daily_stats: [day('home', '2026-12-07', 1430, 10), day('home', '2026-12-08', 1440), day('home', '2026-12-09', 600)],
        overall_uptime: 99.7,
      },
      {
        monitor: { id: 'pay', name: 'Checkout', kind: 'keyword', enabled: true, places: ['gva', 'fra'], check_interval_seconds: 60, timeout_seconds: 20, last_status: 'down', last_checked_at: iso(NOW) },
        daily_stats: [day('pay', '2026-12-09', 590, 10)],
        overall_uptime: 98.3,
      },
      {
        monitor: { id: 'job', name: 'Nightly export', kind: 'heartbeat', enabled: true, places: ['gva'], check_interval_seconds: 86400, timeout_seconds: 30, last_status: 'up', last_checked_at: iso(NOW) },
        daily_stats: [],
        overall_uptime: 100,
      },
      {
        monitor: { id: 'name', name: 'Domain', kind: 'expiry', enabled: true, places: ['gva'], check_interval_seconds: 86400, timeout_seconds: 30, last_status: 'up', last_checked_at: iso(NOW) },
        daily_stats: [],
        overall_uptime: 100,
      },
    ],
    incidents: [
      // Mon 7 Dec, 14:00 to 14:10 in Brussels: the server answered 503.
      { id: 'i-old', monitor_id: 'home', started_at: '2026-12-07T13:00:00Z', ended_at: '2026-12-07T13:10:00Z', cause: 'error', status_code: 503 },
      // Going on since 10:40 in Brussels: a word was missing.
      { id: 'i-now', monitor_id: 'pay', started_at: '2026-12-09T09:40:00Z', ended_at: null, cause: 'content', status_code: null },
    ],
    maintenance: [
      work({ id: 'w-now', name: 'Database upgrade', monitor_ids: ['home'], notice_text: 'Checkout pauses for a minute.', now: { start: iso(NOW - HOUR), end: iso(NOW + HOUR) }, occurrences: [{ start: iso(NOW - HOUR), end: iso(NOW + HOUR) }] }),
      work({ id: 'w-next', name: 'Server move', monitor_ids: ['pay'], next: { start: iso(NOW + DAY), end: iso(NOW + DAY + HOUR) } }),
      work({ id: 'w-done', name: 'Certificate renewal', monitor_ids: ['home'], last: { start: iso(NOW - 3 * DAY), end: iso(NOW - 3 * DAY + HOUR) }, occurrences: [{ start: iso(NOW - 3 * DAY), end: iso(NOW - 3 * DAY + HOUR) }] }),
    ],
    start_date: '2026-09-10',
    end_date: '2026-12-09',
    utc_days_before: null,
    generated_at: iso(NOW),
    ...over,
  }
}
