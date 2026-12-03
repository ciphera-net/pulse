import { formatDateShortUTC } from '@/lib/utils/formatDate'
import { describe, expect, it } from 'vitest'
import {
  parseActiveMetrics,
  parseActiveSubset,
  serializeActiveSubset,
  type MetricKey,
  serializeActiveMetrics,
  dailySeries,
} from '../searchMetrics'
import { parseSort, serializeSort, sortRows } from '../tableSort'
import type { GSCDailyTotal } from '@/lib/api/gsc'

const day = (date: string, clicks: number, impressions: number, position: number | null): GSCDailyTotal => ({
  date,
  clicks,
  impressions,
  ctr: impressions > 0 ? clicks / impressions : 0,
  position,
})

describe('parseActiveMetrics / serializeActiveMetrics', () => {
  // All four drawn alike by default (03-12-2026, R168); Click rate and Position were closed behind "Show".
  it('defaults to all four figures', () => {
    expect(parseActiveMetrics(null)).toEqual(['clicks', 'impressions', 'ctr', 'position'])
    expect(parseActiveMetrics('bogus,also-bogus')).toEqual(['clicks', 'impressions', 'ctr', 'position'])
  })

  it('normalizes order to the metric order', () => {
    expect(parseActiveMetrics('position,clicks')).toEqual(['clicks', 'position'])
  })

  it('keeps the default set out of the URL, and an old link with two figures still draws those two', () => {
    expect(serializeActiveMetrics(['position', 'impressions', 'ctr', 'clicks'])).toBeNull()
    expect(serializeActiveMetrics(['clicks', 'position'])).toBe('clicks,position')
    expect(serializeActiveMetrics(['clicks', 'impressions'])).toBe('clicks,impressions')
    expect(parseActiveMetrics('clicks,impressions')).toEqual(['clicks', 'impressions'])
  })
})

describe('dailySeries', () => {
  const daily = [
    day('2026-08-03', 2, 100, 4.0),
    day('2026-08-09', 1, 50, 10.0),
    day('2026-08-10', 3, 300, 8.0),
  ]

  // Days for every range, as the dashboard draws them (03-12-2026, R167): no weeks or months.
  it('is one point a day, in date order', () => {
    const out = dailySeries([daily[2], daily[0], daily[1]])
    expect(out.map((p) => p.date.toISOString().slice(0, 10))).toEqual(['2026-08-03', '2026-08-09', '2026-08-10'])
    expect(out[0].clicks).toBe(2)
    expect(out[0].position).toBe(4.0)
    expect(out[0].ctr).toBeCloseTo(2 / 100)
  })

  it('sums a day the read repeats, with the click rate from the sums and the position weighted by impressions', () => {
    const out = dailySeries([day('2026-08-03', 2, 100, 4.0), day('2026-08-03', 1, 50, 10.0)])
    expect(out).toHaveLength(1)
    expect(out[0].clicks).toBe(3)
    expect(out[0].impressions).toBe(150)
    expect(out[0].ctr).toBeCloseTo(3 / 150)
    // Weighted: (4*100 + 10*50) / 150 = 6.0; a plain mean would say 7.0
    expect(out[0].position).toBeCloseTo(6.0)
  })

  // 03-12-2026 (S-F1): a day's Date is its UTC midnight, so the chart's UTC axis and card name the day Google named,
  // wherever the reader is. It was local midnight, the day before in UTC east of UTC: every date read a day early in
  // Europe. This file also runs at UTC+14 (test:tz-positive), where local midnight is the previous day in UTC.
  it('names each day as Google named it, wherever the reader is', () => {
    const out = dailySeries([day('2026-12-01', 1, 10, 3.0), day('2026-12-07', 1, 10, 3.0)])
    expect(out[0].date.toISOString()).toBe('2026-12-01T00:00:00.000Z')
    expect(formatDateShortUTC(out[0].date).startsWith('01/12')).toBe(true)
  })

  it('a day with no position stays null, never 0', () => {
    const out = dailySeries([day('2026-08-03', 2, 100, null), day('2026-08-04', 1, 50, null)])
    expect(out).toHaveLength(2)
    expect(out[0].position).toBeNull()
    expect(out[1].position).toBeNull()
  })
})

describe('sort grammar + sortRows', () => {
  it('parses and serializes the ?s= grammar', () => {
    expect(parseSort('clicks')).toEqual({ col: 'clicks', dir: 'desc' })
    expect(parseSort('position:asc')).toEqual({ col: 'position', dir: 'asc' })
    expect(parseSort('nope')).toBeNull()
    expect(serializeSort({ col: 'ctr', dir: 'desc' })).toBe('ctr')
    expect(serializeSort({ col: 'ctr', dir: 'asc' })).toBe('ctr:asc')
    expect(serializeSort(null)).toBeNull()
  })

  const rows = [
    { name: 'a', clicks: 1, impressions: 10, ctr: 0.1, position: 12.0 },
    { name: 'b', clicks: 3, impressions: 5, ctr: 0.6, position: null },
    { name: 'c', clicks: 2, impressions: 20, ctr: 0.1, position: 3.0 },
  ]

  it('sorts by the requested column and direction', () => {
    expect(sortRows(rows, { col: 'clicks', dir: 'desc' }).map((r) => r.name)).toEqual(['b', 'c', 'a'])
    expect(sortRows(rows, { col: 'impressions', dir: 'asc' }).map((r) => r.name)).toEqual(['b', 'a', 'c'])
  })

  it('null position sinks to the bottom in both directions', () => {
    expect(sortRows(rows, { col: 'position', dir: 'asc' }).map((r) => r.name)).toEqual(['c', 'a', 'b'])
    expect(sortRows(rows, { col: 'position', dir: 'desc' }).map((r) => r.name)).toEqual(['a', 'c', 'b'])
  })

  it('no sort returns the input untouched', () => {
    expect(sortRows(rows, null)).toBe(rows)
  })
})

describe('engine-scoped active-metric grammar (?bm=)', () => {
  const ORDER: MetricKey[] = ['clicks', 'impressions', 'ctr']
  const DFLT: MetricKey[] = ['clicks', 'impressions']

  it('defaults, drops unknowns, and preserves the engine order', () => {
    expect(parseActiveSubset(null, ORDER, DFLT)).toEqual(DFLT)
    // position is a GOOGLE metric — on Bing's subset it must be dropped, not plotted.
    expect(parseActiveSubset('position,ctr', ORDER, DFLT)).toEqual(['ctr'])
    expect(parseActiveSubset('ctr,clicks', ORDER, DFLT)).toEqual(['clicks', 'ctr'])
    expect(parseActiveSubset('nonsense', ORDER, DFLT)).toEqual(DFLT)
    // A raw value of ONLY foreign keys must fall back to the default — an
    // empty active set breaks the at-least-one-strip invariant. (This is the
    // input that distinguishes validating against the engine's order from
    // validating against the global METRIC_ORDER.)
    expect(parseActiveSubset('position', ORDER, DFLT)).toEqual(DFLT)
  })

  it('serializes the default set as null so the URL stays clean', () => {
    expect(serializeActiveSubset(['impressions', 'clicks'], ORDER, DFLT)).toBeNull()
    expect(serializeActiveSubset(['clicks', 'ctr'], ORDER, DFLT)).toBe('clicks,ctr')
  })
})
