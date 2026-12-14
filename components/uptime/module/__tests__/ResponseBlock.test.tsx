import { describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import type { UptimeDailyStat, UptimeMonitor, UptimeResponseTimesResponse } from '@/lib/api/uptime'

// The Uptime module's deck on a one-day range (12-12-2026). Today and Yesterday are one site day each, one point, and
// the chart needs two, so it drew an empty box. What this pins:
//   - one day: the chart draws by the hour, named "by hour", its axis in the site's hours and its tooltip from boundary
//     to boundary, the day before by the hour as the dashed line;
//   - a longer range: by the day, as before;
//   - one day with nothing to draw: the plot says why instead of staying empty.
const drawn = vi.hoisted(() => ({ points: 0, label: null as ((d: Date) => string) | null, title: null as ((p: Record<string, unknown>) => string) | null }))
vi.mock('@/components/ui/area-chart', () => ({
  AreaChart: ({ children, data }: { children?: React.ReactNode; data: unknown[] }) => {
    drawn.points = data.length
    return <div data-chart="">{children}</div>
  },
  Area: () => null,
  Grid: () => null,
  XAxis: ({ formatLabel }: { formatLabel: (d: Date) => string }) => {
    drawn.label = formatLabel
    return null
  },
  YAxis: () => null,
  ChartTooltip: ({ title }: { title: (p: Record<string, unknown>) => string }) => {
    drawn.title = title
    return null
  },
}))
vi.mock('@/components/ui/sparkline', () => ({ Sparkline: () => null }))

import { formatDateShortUTC } from '@/lib/utils/formatDate'
import { ResponseBlock } from '../Blocks'
import { checkModel, HOURS_KEPT } from '../model'

const TZ = 'Europe/Brussels'
// 16:30 in Brussels.
const NOW = Date.parse('2026-12-07T15:30:00Z')
const TODAY = { start: '2026-12-07', end: '2026-12-07' }

const monitor: UptimeMonitor = {
  id: 'm1', site_id: 's1', name: 'Homepage', url: 'https://example.com/', check_interval_seconds: 60,
  expected_status_code: 200, timeout_seconds: 30, enabled: true, last_checked_at: '2026-12-07T15:29:00Z',
  last_status: 'up', last_response_time_ms: 210, tls_expires_at: null, tls_issuer: null, tls_checked_at: null,
  created_at: '2026-09-01T00:00:00Z', updated_at: '2026-09-01T00:00:00Z', kind: 'page', config: {}, places: ['gva'],
}
const day = (date: string): UptimeDailyStat => ({
  monitor_id: 'm1', date, total_checks: 1440, successful_checks: 1440, failed_checks: 0, degraded_checks: 0,
  inconclusive_checks: 0, avg_response_time_ms: 200, min_response_time_ms: 120, max_response_time_ms: 900,
  p50_response_time_ms: 190, p95_response_time_ms: 400, uptime_percentage: 100,
})
const byHour = (range: { start: string; end: string }, starts: string[], granularity: 'hour' | 'day' = 'hour'): UptimeResponseTimesResponse => ({
  granularity, start_date: range.start, end_date: range.end, summary: null,
  buckets: starts.map((s) => ({
    bucket_start: s, samples: 60, avg_response_time_ms: 210, p50_response_time_ms: 200, p95_response_time_ms: 400,
    min_response_time_ms: 150, max_response_time_ms: 600, failed_checks: 0, degraded_checks: 0, inconclusive_checks: 0,
  })),
})
const model = (range: { start: string; end: string }, times: UptimeResponseTimesResponse | undefined) =>
  checkModel({ monitor, stats: [day(range.end)], incidents: [], times, checks: [], range, before: null, tz: TZ, now: NOW })

const name = () => document.querySelector('[data-uptime-deck="figures"] span.text-xs')?.textContent
const plot = () => document.querySelector<HTMLElement>('[data-uptime-deck-plot]')!

describe('the deck on a one-day range', () => {
  it('draws Today by the hour: the hours on the site\'s clock, the tooltip from boundary to boundary', () => {
    drawn.points = 0
    render(<ResponseBlock model={model(TODAY, byHour(TODAY, ['2026-12-07T09:00:00+01:00', '2026-12-07T10:00:00+01:00']))} name="Homepage" />)
    expect(document.querySelector('[data-chart]')).not.toBeNull()
    expect(drawn.points).toBe(17)
    expect(name()).toBe('Homepage, response time by hour')
    expect(drawn.label?.(new Date('2026-12-07T09:00:00Z'))).toBe('10:00')
    expect(drawn.title?.({ dateObj: new Date('2026-12-07T09:00:00Z') })).toBe('10:00 – 11:00')
  })

  it('draws a longer range by the day, as before', () => {
    const week = { start: '2026-12-01', end: '2026-12-07' }
    render(<ResponseBlock model={model(week, byHour(week, ['2026-12-07T09:00:00+01:00']))} name="Homepage" />)
    expect(drawn.points).toBe(7)
    expect(name()).toBe('Homepage, response time by day')
    expect(drawn.label?.(new Date('2026-12-07T00:00:00Z'))).toBe(formatDateShortUTC(new Date('2026-12-07T00:00:00Z')))
  })

  it('says why when a one-day range has nothing to draw, never an empty box', () => {
    render(<ResponseBlock model={model(TODAY, byHour(TODAY, []))} name="Homepage" />)
    expect(plot().textContent).toBe('No answers measured in this range yet.')
    expect(plot().querySelector('[data-chart]')).toBeNull()
  })

  it('says that hours are kept for 90 days on a day older than that', () => {
    const old = { start: '2026-08-01', end: '2026-08-01' }
    render(<ResponseBlock model={model(old, byHour(old, [], 'day'))} name="Homepage" />)
    expect(plot().textContent).toBe(HOURS_KEPT)
  })
})
