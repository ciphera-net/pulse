import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import fs from 'node:fs'
import path from 'node:path'
import CommandDeck from '@/components/dashboard/CommandDeck'
import type { Stats, DailyStat } from '@/lib/api/stats'
import { IDENTITY_COPY } from '@/lib/visitors/identityWindow'
import { EmptyFactsProvider } from '@/lib/dashboard/emptyFacts'

// The rail is what these tests pin. AnimatedNumber animates through framer
// motion values (jsdom-hostile) — mock it to the formatted text; the visx chart
// needs layout measurement, so stub the chart primitives to inert containers.
vi.mock('@/components/ui/animated-number', () => ({
  AnimatedNumber: ({ value, format, className }: { value: number; format: (v: number) => string; className?: string }) => (
    <span className={className}>{format(value)}</span>
  ),
}))
// The tooltip mock CAPTURES its props so the title renderer (the header
// strip's bucket label) can be pinned directly, without a jsdom hover.
const capturedTooltip = vi.hoisted(() => ({} as Record<string, unknown>))
vi.mock('@/components/ui/area-chart', () => {
  const Box = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>
  const Nothing = () => null
  const CapturingTooltip = (props: Record<string, unknown>) => {
    Object.assign(capturedTooltip, props)
    return null
  }
  return { AreaChart: Box, Area: Nothing, Grid: Nothing, XAxis: Nothing, YAxis: Nothing, ChartTooltip: CapturingTooltip }
})

const stats: Stats = {
  pageviews: 456,
  visitors: 317,
  bounce_rate: 81,
  avg_duration: 107,
  avg_scroll_depth: 61,
  avg_visible_duration: 31,
}
const prevStats: Stats = {
  pageviews: 396,
  visitors: 269,
  bounce_rate: 78.8,
  avg_duration: 118,
  avg_scroll_depth: 58,
  avg_visible_duration: 29,
}
const day = (date: string, visitors: number): DailyStat => ({
  // visits > visitors on purpose: a fixture where they are equal cannot tell
  // "pages per visit" from "pages per person" (the 26-08 visits split).
  date, visitors, visits: visitors + 2, pageviews: visitors + 3,
  bounce_rate: 50, avg_duration: 60, avg_scroll_depth: 55, avg_visible_duration: 20,
})
const noop = () => {}

const baseProps = {
  data: [day('2026-08-16T00:00:00+02:00', 10), day('2026-08-17T00:00:00+02:00', 14)],
  stats,
  prevStats,
  metric: 'visitors' as const,
  onMetricChange: noop,
  interval: 'day' as const,
  dateRange: { start: '2026-08-16', end: '2026-08-17' },
}

describe('CommandDeck rail', () => {
  it('renders the five metrics with their honest context lines', () => {
    render(<CommandDeck {...baseProps} />)
    expect(screen.getByText('Unique visitors')).toBeTruthy()
    // The headline counts visitors (one IP address and browser per day), not
    // visits, so the D5 relabel "distinct sessions" is retired.
    expect(screen.getByText('visitors, not visits')).toBeTruthy()
    expect(screen.getByText('single-page visits')).toBeTruthy()
    expect(screen.getByText('average')).toBeTruthy()
    // Engagement left the product 01-09-2026 — the rail is five tiles.
    expect(screen.queryByText('Engagement')).toBeNull()
  })

  it('deltas ride the estate grammar: pp for the bounce rate, % for counts', () => {
    render(<CommandDeck {...baseProps} />)
    // bounce 78.8 -> 81 = +2.2pp; the arrow follows the NUMBER, the colour the harm.
    expect(screen.getByText(/2\.2\s*pp/)).toBeTruthy()
    // visitors 269 -> 317 = +18%.
    expect(screen.getByText(/18\s*%/)).toBeTruthy()
  })

  it('renders an em dash, never a fabricated zero, for unmeasured averages (F11)', () => {
    render(<CommandDeck {...baseProps} stats={{ ...stats, avg_duration: null, bounce_rate: null }} />)
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(2)
    expect(screen.queryByText('0s')).toBeNull()
  })
})

describe('CommandDeck hourly tooltip span', () => {
  it('spans boundary to boundary — 19:00 – 20:00, never the reference’s :59', () => {
    render(<CommandDeck {...baseProps} interval="hour" />)
    const title = capturedTooltip.title as (p: Record<string, unknown>) => string
    expect(title({ dateObj: new Date('2026-09-02T19:00:00Z') })).toBe('19:00 – 20:00')
    // Midnight rolls over cleanly.
    expect(title({ dateObj: new Date('2026-09-02T23:00:00Z') })).toBe('23:00 – 00:00')
  })
})

describe('CommandDeck has no bucket picker (16-11-2026)', () => {
  // The buckets follow the range for every reader (the frame's ruling); the hour/day selector left with today's
  // arrangement. Structural pin: no listbox trigger in the deck (a closed Select hides its option labels, so text
  // queries alone cannot tell a removed selector from a merely closed one).
  it('draws no selector on a single day, on several days, or in the server\'s weeks and months', () => {
    const cases = [
      { interval: 'hour' as const, dateRange: { start: '2026-08-16', end: '2026-08-16' } },
      { interval: 'day' as const, dateRange: { start: '2026-08-16', end: '2026-08-17' } },
      { interval: 'week' as const, dateRange: { start: '2025-07-20', end: '2026-09-26' }, period: 'all' },
      { interval: 'month' as const, dateRange: { start: '2023-07-20', end: '2026-09-26' }, period: 'all' },
    ]
    for (const c of cases) {
      const { container, unmount } = render(<CommandDeck {...baseProps} {...c} />)
      expect(container.querySelectorAll('[aria-haspopup="listbox"]').length, c.interval).toBe(0)
      expect(screen.queryByText('1 day')).toBeNull()
      expect(screen.queryByText('1 hour')).toBeNull()
      unmount()
    }
  })
})

describe('CommandDeck delta colours', () => {
  it('a bounce-rate RISE reads red, a visitors rise reads green (invert prop)', () => {
    const { container } = render(<CommandDeck {...baseProps} />)
    const spans = Array.from(container.querySelectorAll('span'))
    const bounceDelta = spans.find((s) => /2\.2\s*pp/.test(s.textContent ?? ''))
    const visitorsDelta = spans.find((s) => /18\s*%/.test(s.textContent ?? ''))
    // The arrow follows the NUMBER; the colour follows the HARM. Bounce went
    // UP (bad) — red; visitors went UP (good) — green. Dropping the invert
    // prop renders a worsening bounce rate as good news.
    expect(bounceDelta?.className).toContain('text-red-400')
    expect(visitorsDelta?.className).toContain('text-green-400')
  })
})

describe('CommandDeck rail sparklines (S4 restore, 19-08-2026)', () => {
  it('every measurable row carries the ghost trace; exactly the active one is lit', () => {
    const { container } = render(<CommandDeck {...baseProps} />)
    const lines = [...container.querySelectorAll('path[vector-effect="non-scaling-stroke"]')]
    // five tiles, every one measurable in baseProps → 5 traces.
    expect(lines.length).toBe(5)
    const lit = lines.filter(p => {
      const c = p.getAttribute('class') ?? ''
      return c.includes('stroke-brand-ink') && !c.includes('group-hover')
    })
    expect(lit.length).toBe(1)
    const resting = lines.filter(p => (p.getAttribute('class') ?? '').includes('stroke-neutral-600'))
    expect(resting.length).toBe(4)
    for (const p of resting) {
      expect(p.getAttribute('class')).toContain('group-hover:stroke-brand-ink')
    }
  })
})

describe('CommandDeck — one visitors sentence on every site (one-day identity)', () => {
  // The rail row's canonical sentence reaches the reader through
  // aria-describedby → #deck-def-visitors. It is the one place the NUMBER and
  // its meaning sit together. The per-site identity setting is retired, so the
  // sentence is the same everywhere: the dashboard, a share link, any site.
  const sentence = (container: HTMLElement) =>
    container.querySelector('#deck-def-visitors')?.textContent ?? ''

  it('states the one rule, verbatim (A1)', () => {
    const { container } = render(<CommandDeck {...baseProps} />)
    expect(sentence(container)).toBe(IDENTITY_COPY.metricDefinition)
    expect(sentence(container)).toContain('visitors over a range add up each day’s unique visitors')
    expect(sentence(container)).not.toMatch(/month|never recognised|up to \d/)
  })

  it('leaves the other four sentences alone', () => {
    const { container } = render(<CommandDeck {...baseProps} />)
    expect(container.querySelector('#deck-def-bounce_rate')?.textContent).toContain('exactly one pageview')
    expect(container.querySelector('#deck-def-pageviews')?.textContent).toContain('A reload counts again')
  })

  it('the dashboard no longer feeds the deck an identity window', () => {
    const page = fs.readFileSync(path.resolve(__dirname, '../../surfaces/DashboardSurface.tsx'), 'utf8')
    expect(page).not.toContain('identityWindowDays')
    expect(page).not.toContain('identityWindowOf')
  })
})

describe('CommandDeck tooltip zero semantics (04-09-2026)', () => {
  it('counts read 0 for an empty bucket; rates keep the em dash', () => {
    render(<CommandDeck {...baseProps} interval="hour" metric="visitors" />)
    const rows = capturedTooltip.rows as (p: Record<string, unknown>) => { value: string | number }[]
    // An hour with no events measurably HAD zero visitors — a true zero.
    expect(String(rows({ visitors: null })[0].value)).toBe('0')

    render(<CommandDeck {...baseProps} interval="hour" metric="bounce_rate" />)
    const rateRows = capturedTooltip.rows as (p: Record<string, unknown>) => { value: string | number }[]
    // No visits → no denominator → nothing measured. Zero here would claim
    // a perfect bounce rate for an hour nobody visited.
    expect(String(rateRows({ bounce_rate: null })[0].value)).toBe('—')
  })
})

// R159 (ask 7, audit 25-11-2026-dashboard-chart-empty-beside-numbers): the chart's "No visits in this range" says what
// the RANGE holds, never the figure the rail has selected. A figure that is zero everywhere (a 0% bounce rate, no engaged
// time yet) or never measured on a range WITH visits draws its chart beside the rail that counts them.
describe('CommandDeck empty chart follows the visits (R159)', () => {
  const noVisits = /No visits in this range/
  const withRate = (bounce: number | null, duration: number | null) =>
    baseProps.data.map((d) => ({ ...d, bounce_rate: bounce, avg_duration: duration }))

  it('a figure zero everywhere on a range with visits draws its chart, never "No visits"', () => {
    render(<CommandDeck {...baseProps} data={withRate(0, 60)} metric="bounce_rate" />)
    expect(screen.queryByText(noVisits)).toBeNull()
  })

  it('a figure never measured on a range with visits draws its chart (its gaps), never "No visits"', () => {
    render(<CommandDeck {...baseProps} data={withRate(50, null)} metric="avg_duration" />)
    expect(screen.queryByText(noVisits)).toBeNull()
  })

  it('a range with no visits says so, whatever figure is selected', () => {
    const empty = baseProps.data.map((d) => ({ ...d, visitors: 0, visits: 0, pageviews: 0, bounce_rate: null, avg_duration: null }))
    const { unmount } = render(<CommandDeck {...baseProps} data={empty} metric="visitors" />)
    expect(screen.getByText(noVisits)).toBeTruthy()
    unmount()
    render(<CommandDeck {...baseProps} data={empty} metric="bounce_rate" />)
    expect(screen.getByText(noVisits)).toBeTruthy()
  })
})

describe('CommandDeck large counts compact (owner ruling D11, PULSE-190)', () => {
  it('the KPI tile shows compact text with the exact value as its accessible name', () => {
    const { container } = render(
      <CommandDeck {...baseProps} stats={{ ...stats, visitors: 4218903, pageviews: 13842117 }} />
    )
    expect(screen.getByText('4.2M')).toBeTruthy()
    expect(screen.getByText('13.8M')).toBeTruthy()
    const visitorsEl = container.querySelector('[aria-label="4,218,903"]')
    expect(visitorsEl?.textContent).toBe('4.2M')
    const pageviewsEl = container.querySelector('[aria-label="13,842,117"]')
    expect(pageviewsEl?.textContent).toBe('13.8M')
  })

  it('below the threshold the tile still renders exact, with no tooltip wrapper', () => {
    const { container } = render(<CommandDeck {...baseProps} />)
    // baseProps' stats (317 visitors) never cross 10,000.
    expect(screen.getByText('317')).toBeTruthy()
    expect(container.querySelector('[aria-label="317"]')).toBeNull()
  })

  it('leaves the ratio/rate/duration tiles exact — only the two counts compact', () => {
    render(<CommandDeck {...baseProps} stats={{ ...stats, visitors: 4218903 }} />)
    expect(screen.getByText('81%')).toBeTruthy() // bounce_rate, untouched
  })

  it('the chart Y-axis and point tooltip read compact for visitors/pageviews too', () => {
    render(<CommandDeck {...baseProps} stats={{ ...stats, visitors: 4218903 }} metric="visitors" />)
    const rows = capturedTooltip.rows as (p: Record<string, unknown>) => { value: string | number }[]
    expect(rows({ visitors: 4218903 })[0].value).toBe('4.2M')
    // A rate metric's tooltip value is unaffected by the count rule.
    render(<CommandDeck {...baseProps} stats={{ ...stats, visitors: 4218903 }} metric="bounce_rate" />)
    const rateRows = capturedTooltip.rows as (p: Record<string, unknown>) => { value: string | number }[]
    expect(rateRows({ bounce_rate: 81 })[0].value).toBe('81%')
  })
})

describe('the deck as a skeleton (look E1, the whole page with nothing to show)', () => {
  const NOTHING: Stats = { pageviews: 0, visitors: 0, bounce_rate: null, avg_duration: null, avg_scroll_depth: null, avg_visible_duration: null }
  const ghostDeck = () =>
    render(
      <EmptyFactsProvider value={{ filtered: true, neverVisited: false, canWiden: true, nobodyLive: false, look: 'ghost' }}>
        <CommandDeck {...baseProps} stats={NOTHING} data={[]} />
      </EmptyFactsProvider>,
    )

  it('draws each figure as a bar under its name and its line, with no change, and the chart as a neutral plot', () => {
    const { container } = ghostDeck()
    const rows = [...container.querySelectorAll('[data-deck-row]')]
    expect(rows.length).toBe(5)
    for (const row of rows) {
      expect(row.querySelector('[data-ghost-bar]')).not.toBeNull()
      expect(row.querySelector('[data-deck-row-label]')?.textContent).not.toBe('')
      // What a reader sees of the row (its screen-reader sentence aside): a name and a line, no figure.
      const seen = row.cloneNode(true) as HTMLElement
      seen.querySelectorAll('.sr-only').forEach((n) => n.remove())
      expect(seen.textContent).not.toMatch(/\d|\u2014/)
    }
    expect(container.querySelector('[data-deck-plot] [data-ghost-plot]')).not.toBeNull()
    expect(container.querySelector('[data-deck-plot] [data-skeleton-note-card]')).toBeNull()
    // The selected metric keeps its mark.
    expect(container.querySelector('[data-deck-active-line]')).not.toBeNull()
  })

  it('without the look, draws the figures as today', () => {
    const { container } = render(<CommandDeck {...baseProps} stats={NOTHING} data={[]} />)
    expect(container.querySelector('[data-deck-rail] [data-ghost-bar]')).toBeNull()
  })
})
