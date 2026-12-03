import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { FunnelStats } from '@/lib/api/funnels'

// Time to convert, T1 "How long it took" (R156): the server's convert_times drawn as the completions by how long they
// took. What this pins:
//   - the bars are the server's twelve counts, each labelled with its range for the hover (the end bins say "Under"
//     and "or longer": the tails fold into them);
//   - the median is marked and named, and the line under the bars says the median and the 90th percentile;
//   - the axis names round durations inside the bins' range only;
//   - without convert_times (under two completions, or a server without the field) the view says so.

vi.mock('@/components/pages/list/DayBars', () => ({
  default: (p: { values: number[]; hours?: string[]; height?: number }) => (
    <div data-testid="bars" data-values={JSON.stringify(p.values)} data-labels={JSON.stringify(p.hours)} data-height={p.height} />
  ),
}))

import { TimeHistogram } from '../OpenedFunnel'

// The same 25 completions the server's own test bins (internal/database/funnels_convert_times_internal_test.go).
const TIMES = {
  count: 25,
  p50_seconds: 120,
  p90_seconds: 2880,
  edges_seconds: [1, 2.456925, 6.036478, 14.831171, 36.439068, 89.528039, 219.963633, 540.434044, 1327.805652, 3262.318261, 8015.269719, 19692.912687, 48384],
  counts: [2, 1, 1, 2, 4, 6, 3, 2, 1, 2, 0, 1],
}
const stats = (convert_times?: FunnelStats['convert_times']): FunnelStats => ({ funnel_id: 'f1', steps: [], median_convert_seconds: 120, convert_times })

// jsdom lays nothing out: the bars' box reports 300 px, and its size is watched as a browser would.
const height = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 300 })
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
})
afterAll(() => {
  if (height) Object.defineProperty(HTMLElement.prototype, 'clientHeight', height)
  vi.unstubAllGlobals()
})

describe('TimeHistogram', () => {
  it('draws the twelve bins with their ranges, the median marked, and the line under the bars', () => {
    render(<TimeHistogram stats={stats(TIMES)} />)
    const bars = screen.getByTestId('bars')
    expect(JSON.parse(bars.dataset.values!)).toEqual(TIMES.counts)
    expect(bars.dataset.height).toBe('300')
    const labels: string[] = JSON.parse(bars.dataset.labels!)
    expect(labels).toHaveLength(12)
    expect(labels[0]).toBe('Under 2s')
    expect(labels[5]).toBe('1m 30s to 3m 40s')
    expect(labels[11]).toBe('5h 28m or longer')
    expect(screen.getByText('Half within 2m')).toBeTruthy()
    expect(screen.getByText('Half of the 25 who completed took less than 2m, and nine in ten less than 48m.')).toBeTruthy()
  })

  it('names round durations inside the bins only', () => {
    const { container } = render(<TimeHistogram stats={stats(TIMES)} />)
    const ticks = [...container.querySelectorAll('[aria-hidden="true"] > span')].map((e) => e.textContent)
    expect(ticks).toEqual(['10s', '20s', '30s', '1m', '2m', '3m', '5m', '10m', '15m', '30m', '1h', '2h', '3h'])
  })

  it('says so when there is nothing to draw', () => {
    render(<TimeHistogram stats={stats(undefined)} />)
    expect(screen.getByText('Not enough completions in this period to show how long they took.')).toBeTruthy()
    expect(screen.queryByTestId('bars')).toBeNull()
    render(<TimeHistogram stats={stats({ ...TIMES, edges_seconds: TIMES.edges_seconds.slice(1) })} />)
    expect(screen.getAllByText('Not enough completions in this period to show how long they took.')).toHaveLength(2)
  })
})
