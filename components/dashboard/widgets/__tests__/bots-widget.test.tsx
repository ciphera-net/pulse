import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { ApiError } from '@/lib/api/client'
import type { BotFilterRange, BotFilterRangeRule } from '@/lib/api/botFilterRange'
import type { FrameCtx } from '../registry'

// The Bots widget (the beta bots-widget, plan Pulse/docs/plans/01-12-2026-bots-widget-plan.md): one figure in one unit
// (page views kept out), its share of all page views only where both sides cover the same page views, the change, a
// bar per day, and at Wide the four biggest reasons. A share link whose team lacks the beta draws nothing.

const hook = vi.fn()
vi.mock('@/lib/swr/site-read', () => ({ useSiteSWR: (...a: unknown[]) => hook(...a) }))
vi.mock('@/components/dashboard/Cascade', () => ({
  CascadeGroup: ({ className, children }: { className?: string; children: React.ReactNode }) => <div className={className}>{children}</div>,
  CascadeRow: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  RowBar: ({ width }: { width: number }) => <div data-testid="row-bar" data-width={width} />,
}))

const { BotsWidget, shareOf } = await import('../BotsWidget')
const { WIDGETS, botsShown } = await import('../registry')

const zero = { page_views: 0, visits: 0, visit_page_views: 0 }
// 6,385 page views kept out: 5,300 turned away as they arrived, 1,085 of filtered visits. Two rules this build does not
// know (a newer server's) add up to one "Other checks" row of 252.
const rules: BotFilterRangeRule[] = [
  { rule: 'known_bot', page_views: 4760, visits: 0, visit_page_views: 0 },
  { rule: 'automation', page_views: 40, visits: 0, visit_page_views: 0 },
  { rule: 'datacenter', page_views: 400, visits: 20, visit_page_views: 31 },
  { rule: 'no_sign_of_life', page_views: 0, visits: 339, visit_page_views: 339 },
  { rule: 'no_input_navigation', page_views: 0, visits: 200, visit_page_views: 563 },
  { rule: 'repeated_fingerprint', ...zero },
  { rule: 'a_newer_rule', page_views: 100, visits: 0, visit_page_views: 0 },
  { rule: 'another_newer_rule', page_views: 0, visits: 10, visit_page_views: 152 },
  { rule: 'manual', ...zero },
  { rule: 'earlier', ...zero },
]
const week = ['2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30']

function range(over: Partial<BotFilterRange> = {}): BotFilterRange {
  return {
    start: '2026-11-24', end: '2026-11-30', page_views: 5300, visits: 569, visit_page_views: 1085, rules, interval: 'day',
    days: week.map((date, i) => ({ date, page_views: 700 + i, visits: 80, visit_page_views: 150 })),
    previous: { page_views: 4600, visits: 500, visit_page_views: 1000 }, turned_away_since: null,
    ...over,
  }
}

// 98,290 page views counted: 6,385 kept out is 6.1% of all 104,675.
const baseCtx = {
  siteId: 'site-1', isLive: false, dateRange: { start: '2026-11-24', end: '2026-11-30' }, period: '7d',
  rangeTotals: { pageviews: 98290, visitors: 50000 }, filtersParam: '', dashboard: {}, site: { timezone: 'UTC' },
}
const ctxOf = (over: Record<string, unknown> = {}) => ({ ...baseCtx, ...over }) as unknown as FrameCtx

const answer = (data: BotFilterRange | undefined, error?: unknown) => hook.mockReturnValue({ data, error, available: true })
const q = (c: HTMLElement, sel: string) => c.querySelector(sel)

beforeEach(() => hook.mockReset())
afterEach(() => vi.useRealTimers())

describe('Small', () => {
  it('shows the page views kept out, their share of all page views, the change and a bar per day', () => {
    answer(range())
    const { container } = render(<BotsWidget ctx={ctxOf()} size="s" />)
    expect(q(container, '[data-bots-size="s"]')).toBeTruthy()
    expect(q(container, '[data-tile-value]')?.textContent).toBe('6,385')
    expect(q(container, '[data-tile-context]')?.textContent).toBe('page views kept out · 6.1% of all page views')
    // More kept out than the period before (5,600) is up 14%, in red: more bots came.
    const change = container.querySelector('.text-red-400')
    expect(change?.textContent).toContain('14%')
    expect(container.querySelectorAll('[data-bots-days] rect')).toHaveLength(7)
    // Small has no reasons.
    expect(container.querySelectorAll('[data-bots-reason]')).toHaveLength(0)
  })

  it('says nothing was kept out, with no bars, when nothing was', () => {
    answer(range({ page_views: 0, visit_page_views: 0, visits: 0, rules: rules.map((r) => ({ ...r, ...zero })), previous: null }))
    const { container } = render(<BotsWidget ctx={ctxOf()} size="s" />)
    expect(q(container, '[data-tile-value]')?.textContent).toBe('0')
    expect(q(container, '[data-tile-context]')?.textContent).toBe('Nothing was kept out in this range.')
    expect(q(container, '[data-bots-days]')).toBeNull()
  })
})

describe('Wide', () => {
  it('adds the four biggest reasons, biggest first, each bar its share of what was kept out', () => {
    answer(range())
    const { container } = render(<BotsWidget ctx={ctxOf()} size="m" />)
    const reasons = [...container.querySelectorAll('[data-bots-reason]')]
    expect(reasons.map((r) => r.getAttribute('data-bots-reason'))).toEqual(['known_bot', 'no_input_navigation', 'datacenter', 'no_sign_of_life'])
    expect(reasons[0].textContent).toContain('Known bot')
    expect(reasons[0].textContent).toContain('4,760')
    expect(Number(reasons[0].querySelector('[data-testid="row-bar"]')?.getAttribute('data-width'))).toBeCloseTo((4760 / 6385) * 75, 5)
    // The figure, its line and the bars stay on the left.
    expect(q(container, '[data-tile-value]')?.textContent).toBe('6,385')
    expect(container.querySelectorAll('[data-bots-days] rect')).toHaveLength(7)
  })
})

describe('the share of all page views is said only where both sides cover the same page views', () => {
  it('leaves it out under a filter: the page views are filtered, what was kept out never had the dimension', () => {
    answer(range())
    const { container } = render(<BotsWidget ctx={ctxOf({ filtersParam: 'country|is|DE' })} size="s" />)
    expect(q(container, '[data-tile-context]')?.textContent).toBe('page views kept out')
  })

  it('leaves it out over imported days, whose page views another tool counted', () => {
    answer(range())
    const { container } = render(<BotsWidget ctx={ctxOf({ dashboard: { imported: { included: true } } })} size="s" />)
    expect(q(container, '[data-tile-context]')?.textContent).toBe('page views kept out')
  })

  it('leaves it out, and says from when, when the turned-away page views count only from a later day', () => {
    // (October: ICU writes September "Sept" in en-GB since CLDR 38, "Sep" before, as every short date in the app.)
    answer(range({ start: '2026-08-01', turned_away_since: '2026-10-03', previous: null }))
    const { container } = render(<BotsWidget ctx={ctxOf()} size="s" />)
    expect(q(container, '[data-tile-context]')?.textContent).toBe('page views kept out')
    expect(q(container, '[data-bots-note]')?.textContent).toBe('Turned-away page views count from 3 Oct.')
  })

  it('keeps the note and does not claim "nothing was kept out" for a range the turned-away count does not reach', () => {
    answer(range({ start: '2026-03-01', end: '2026-03-31', page_views: 0, visit_page_views: 0, visits: 0, turned_away_since: '2026-09-03', previous: null }))
    const { container } = render(<BotsWidget ctx={ctxOf()} size="s" />)
    expect(q(container, '[data-tile-context]')?.textContent).toBe('page views kept out')
    expect(q(container, '[data-bots-note]')).toBeTruthy()
  })

  it('is the pure rule the widget draws from', () => {
    const plain = { rangeTotals: { pageviews: 98290, visitors: 1 }, filtersParam: '', dashboard: undefined }
    expect(shareOf(range(), plain)).toBeCloseTo(6.0998, 3)
    expect(shareOf(range({ page_views: 0, visit_page_views: 0 }), { ...plain, rangeTotals: { pageviews: 0, visitors: 0 } })).toBeNull()
  })
})

describe('no change against a period the server would not compare', () => {
  it('draws no change when the answer carries no previous', () => {
    answer(range({ previous: null }))
    const { container } = render(<BotsWidget ctx={ctxOf()} size="s" />)
    expect(q(container, '[data-tile-value]')?.textContent).toBe('6,385')
    expect(container.querySelector('.text-red-400, .text-green-400, [data-change-zero]')).toBeNull()
  })
})

describe('a single day, by the hour', () => {
  it('stops at the hour now in the site\'s own time when the day is today', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T15:30:00Z'))
    const hours = Array.from({ length: 24 }, (_, h) => ({ date: `2026-12-01T${String(h).padStart(2, '0')}`, page_views: 5, visits: 1, visit_page_views: 1 }))
    answer(range({ start: '2026-12-01', end: '2026-12-01', interval: 'hour', days: hours, previous: null }))
    const { container } = render(<BotsWidget ctx={ctxOf({ dateRange: { start: '2026-12-01', end: '2026-12-01' }, period: 'today' })} size="s" />)
    // 00:00 to 15:00, the hour now included.
    expect(container.querySelectorAll('[data-bots-days] rect')).toHaveLength(16)
  })
})

describe('what it draws when the read does not answer', () => {
  it('draws nothing at all on a 404: a share link whose team does not have the beta', () => {
    answer(undefined, new ApiError('Not found', 404))
    const { container } = render(<BotsWidget ctx={ctxOf()} size="m" />)
    expect(container.firstChild).toBeNull()
  })

  it('draws nothing when the scope may not make the read', () => {
    hook.mockReturnValue({ data: undefined, error: undefined, available: false })
    const { container } = render(<BotsWidget ctx={ctxOf()} size="s" />)
    expect(container.firstChild).toBeNull()
  })

  it('says a failed read in its line, with no figure', () => {
    answer(undefined, new ApiError('Server error', 500))
    const { container } = render(<BotsWidget ctx={ctxOf()} size="s" />)
    expect(q(container, '[data-tile-value]')?.textContent).toBe('—')
    expect(q(container, '[data-tile-context]')?.textContent).toBe("Couldn't load what was kept out.")
  })

  it('makes no read in realtime, and retries only what may pass next time', () => {
    answer(undefined)
    render(<BotsWidget ctx={ctxOf({ isLive: true })} size="s" />)
    const [, routeClass, key, , options] = hook.mock.calls[0] as [string, string, (k: string) => unknown, unknown, { shouldRetryOnError: (e: unknown) => boolean }]
    expect(routeClass).toBe('customer')
    expect(key('site-1')).toBeNull()
    expect(options.shouldRetryOnError(new ApiError('Not found', 404))).toBe(false)
    expect(options.shouldRetryOnError(new ApiError('Bad gateway', 502))).toBe(true)
    expect(options.shouldRetryOnError(new TypeError('Failed to fetch'))).toBe(true)
  })

  it('keys its read by the range and the period, so a new range is a new read', () => {
    answer(undefined)
    render(<BotsWidget ctx={ctxOf()} size="s" />)
    const key = hook.mock.calls[0][2] as (k: string) => unknown
    expect(key('site-1')).toEqual(['botFilterRange', 'site-1', '2026-11-24', '2026-11-30', '7d'])
  })
})

describe('the registry entry', () => {
  it('offers Small and Wide, places Wide, among the dashboard blocks', () => {
    const bots = WIDGETS.find((w) => w.id === 'bots')
    expect(bots).toMatchObject({ group: 'blocks', sizes: ['s', 'm'], size: 'm' })
    expect(bots?.multi).toBeFalsy()
  })

  it('is shown for a team with the beta and on a share link or the demo, never in realtime, never while /me is unanswered', () => {
    const shown = (botsWidget: boolean | null | undefined, isLive = false) => botsShown({ isLive, botsWidget } as FrameCtx)
    expect(shown(true)).toBe(true)
    expect(shown(undefined)).toBe(true)
    expect(shown(false)).toBe(false)
    expect(shown(null)).toBe(false)
    expect(shown(true, true)).toBe(false)
    expect(shown(undefined, true)).toBe(false)
  })
})
