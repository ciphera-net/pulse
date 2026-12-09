import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'

// The Search deck while its reads are on their way (08-12-2026, the loading shapes). A new period or filter keeps no
// old answer, so for a moment the deck has nothing to draw. What this pins:
//   - on its way: each of the four figures shows the loading mark and the chart shows its own, never the dash (which
//     says nothing was measured) and never an empty chart;
//   - a failed read (neither flag): the dash, as before;
//   - the figures in hand while the days still load: the figures, and the chart's loading mark;
//   - in hand: the figures and the chart, no loading mark.
vi.mock('@/components/ui/area-chart', () => {
  const Box = ({ children }: { children?: React.ReactNode }) => <div data-chart="">{children}</div>
  const Nothing = () => null
  return { AreaChart: Box, Area: Nothing, Grid: Nothing, XAxis: Nothing, YAxis: Nothing, ChartTooltip: Nothing }
})
vi.mock('@/components/ui/sparkline', () => ({ Sparkline: () => null }))

import { SearchDeck } from '../SearchDeck'
import type { SearchDailyV2, SearchOverviewV2 } from '@/lib/api/searchV2'

const range = { start: '2026-11-08', end: '2026-12-07', before_start: '2026-10-09', before_end: '2026-11-07', through: '2026-12-07', filled_from: '2026-01-01' }
const figures = (clicks: number) => ({ clicks, impressions: clicks * 40, ctr: 0.025, position: 8.4 })
const OVERVIEW: SearchOverviewV2 = { range, now: figures(120), before: figures(100) }
const DAILY: SearchDailyV2 = { range, days: [{ date: '2026-12-06', ...figures(4) }, { date: '2026-12-07', ...figures(5) }], before: [] }

const values = () => [...document.querySelectorAll<HTMLElement>('[data-search-deck-value]')]
const plot = () => document.querySelector<HTMLElement>('[data-search-deck-plot]')!
const deck = () => document.querySelector<HTMLElement>('[data-search-deck]')!

describe('the Search deck while its reads load', () => {
  it('on its way: the loading mark in every figure and in the chart, never a dash or an empty chart', () => {
    render(<SearchDeck overview={undefined} daily={undefined} figuresLoading chartLoading />)
    expect(values()).toHaveLength(4)
    for (const v of values()) expect(v.querySelector('.skeleton'), v.textContent ?? '').not.toBeNull()
    expect(deck().textContent).not.toContain('—')
    expect(plot().querySelector('.skeleton')).not.toBeNull()
    expect(plot().getAttribute('aria-busy')).toBe('true')
    expect(document.querySelector('[data-chart]')).toBeNull()
  })

  it('a failed read: the dash, and no loading mark', () => {
    render(<SearchDeck overview={undefined} daily={undefined} />)
    expect(values().map((v) => v.textContent)).toEqual(['—', '—', '—', '—'])
    expect(deck().querySelector('.skeleton')).toBeNull()
    expect(plot().hasAttribute('aria-busy')).toBe(false)
  })

  it('the figures in hand while the days load: the figures, and the loading mark in the chart only', () => {
    render(<SearchDeck overview={OVERVIEW} daily={undefined} chartLoading />)
    expect(values()[0].textContent).toBe('120')
    for (const v of values()) expect(v.querySelector('.skeleton')).toBeNull()
    expect(plot().querySelector('.skeleton')).not.toBeNull()
  })

  it('in hand: the figures and the chart, no loading mark', () => {
    render(<SearchDeck overview={OVERVIEW} daily={DAILY} />)
    expect(values()[0].textContent).toBe('120')
    expect(deck().querySelector('.skeleton')).toBeNull()
    expect(document.querySelector('[data-chart]')).not.toBeNull()
  })
})
