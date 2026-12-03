import type { GSCDailyTotal, GSCOverview } from '@/lib/api/gsc'
import { formatCompactNumber } from '@/lib/utils/format'

// ---------------------------------------------------------------------------
// Shared vocabulary for the Search instrument panel: the four metrics, the ?m=
// URL grammar for which are plotted, and the daily series. The chart draws days
// for every range, as the dashboard does (03-12-2026, R167: the Daily, Weekly
// and Monthly switch is gone; an old ?g= in a link is ignored). Dates here are
// plain YYYY-MM-DD strings bucketed by Google in the property's own reporting
// timezone: a day's Date is that day's UTC MIDNIGHT and every getter on it is a
// UTC one, as the chart's axis and card read it (formatDateShortUTC). Until
// 03-12-2026 it was LOCAL midnight, which east of UTC is the previous day in
// UTC: every date on the chart read one day early across Europe (S-F1 in
// Pulse/docs/plans/03-12-2026-search-page-overhaul-plan.md).
// ---------------------------------------------------------------------------

export type MetricKey = 'clicks' | 'impressions' | 'ctr' | 'position'

export const METRIC_ORDER: MetricKey[] = ['clicks', 'impressions', 'ctr', 'position']

export const METRIC_LABEL: Record<MetricKey, string> = {
  clicks: 'Clicks',
  impressions: 'Impressions',
  ctr: 'Click rate',
  position: 'Position',
}

// All four drawn alike, each with its change (03-12-2026, R168); Click rate and Position were closed behind "Show".
export const DEFAULT_ACTIVE: MetricKey[] = ['clicks', 'impressions', 'ctr', 'position']

// * ?m= grammar: comma list in METRIC_ORDER, e.g. ?m=clicks,position.
// * The default set stays out of the URL; unknown keys are dropped; an empty
// * or fully-invalid value falls back to the default (at least one metric is
// * always plotted).
export function parseActiveMetrics(raw: string | null): MetricKey[] {
  if (!raw) return DEFAULT_ACTIVE
  const keys = raw.split(',').filter((k): k is MetricKey => METRIC_ORDER.includes(k as MetricKey))
  if (keys.length === 0) return DEFAULT_ACTIVE
  return METRIC_ORDER.filter((k) => keys.includes(k))
}

export function serializeActiveMetrics(keys: MetricKey[]): string | null {
  const ordered = METRIC_ORDER.filter((k) => keys.includes(k))
  if (ordered.length === DEFAULT_ACTIVE.length && ordered.every((k, i) => k === DEFAULT_ACTIVE[i])) {
    return null
  }
  return ordered.join(',')
}

// * Engine-scoped variants of the same grammar: Bing's panel plots a SUBSET of
// * the metric vocabulary (its API has no position), so its ?bm= param
// * validates against its own order and default. The Google helpers above stay
// * as the canonical instance.
export function parseActiveSubset(raw: string | null, order: MetricKey[], dflt: MetricKey[]): MetricKey[] {
  if (!raw) return dflt
  const keys = raw.split(',').filter((k): k is MetricKey => order.includes(k as MetricKey))
  if (keys.length === 0) return dflt
  return order.filter((k) => keys.includes(k))
}

export function serializeActiveSubset(keys: MetricKey[], order: MetricKey[], dflt: MetricKey[]): string | null {
  const ordered = order.filter((k) => keys.includes(k))
  if (ordered.length === dflt.length && ordered.every((k, i) => k === dflt[i])) {
    return null
  }
  return ordered.join(',')
}

// ─── The daily series ────────────────────────────────────────────

export interface SeriesPoint {
  // * The day.
  date: Date
  clicks: number
  impressions: number
  ctr: number
  // * null when the day carries no position (legacy-fallback data predating
  // * the gsc_daily sync, and every Bing day): the strip withholds the series
  // * rather than plotting a fabricated 0.
  position: number | null
}

/** A Search day's Date: its UTC midnight (see the header). */
export const dayDate = (isoDate: string) => new Date(isoDate + 'T00:00:00Z')

// * One point a day, in date order. A day the read repeats (it should not) is
// * summed rather than drawn twice: sums are exact, the click rate is
// * recomputed from them (never averaged), and the position is weighted by
// * impressions over the rows that have one, a plain mean when they carry none.
export function dailySeries(daily: GSCDailyTotal[]): SeriesPoint[] {
  const buckets = new Map<string, GSCDailyTotal[]>()
  for (const row of daily) {
    const key = row.date
    const list = buckets.get(key)
    if (list) list.push(row)
    else buckets.set(key, [row])
  }

  return [...buckets.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, rows]) => {
      const clicks = rows.reduce((s, r) => s + r.clicks, 0)
      const impressions = rows.reduce((s, r) => s + r.impressions, 0)
      const withPos = rows.filter((r) => r.position != null)
      let position: number | null = null
      if (withPos.length > 0) {
        const weight = withPos.reduce((s, r) => s + r.impressions, 0)
        position =
          weight > 0
            ? withPos.reduce((s, r) => s + (r.position as number) * r.impressions, 0) / weight
            : withPos.reduce((s, r) => s + (r.position as number), 0) / withPos.length
      }
      return {
        date: dayDate(key),
        clicks,
        impressions,
        ctr: impressions > 0 ? clicks / impressions : 0,
        position,
      }
    })
}

// ─── Display formatting ──────────────────────────────────────────

/** clicks/impressions are counts (PULSE-190 compacts these); ctr/position are rates. */
export function isCountMetric(key: MetricKey): boolean {
  return key === 'clicks' || key === 'impressions'
}

export function formatMetricValue(key: MetricKey, v: number): string {
  if (key === 'ctr') return `${(v * 100).toFixed(1)}%`
  if (key === 'position') return v.toFixed(1)
  return formatCompactNumber(v)
}

export function overviewValue(overview: GSCOverview, key: MetricKey): number {
  switch (key) {
    case 'clicks': return overview.total_clicks
    case 'impressions': return overview.total_impressions
    case 'ctr': return overview.avg_ctr
    case 'position': return overview.avg_position
  }
}

export function overviewPrev(overview: GSCOverview, key: MetricKey): number {
  switch (key) {
    case 'clicks': return overview.prev_clicks
    case 'impressions': return overview.prev_impressions
    case 'ctr': return overview.prev_avg_ctr
    case 'position': return overview.prev_avg_position
  }
}
