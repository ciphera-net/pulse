import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'

// ---------------------------------------------------------------------------
// The Visitors page's line when a quick tab has nobody in it (components/visitors/list/VisitorsListPage.tsx). "Left
// after one page" said "Every visitor went past their first page in this period." with nobody in the period at all,
// which is false (round of 07-12-2026, section 3, fault 1). The claim is made only when the period had visitors,
// read from the strip's count (under the same filter, never the tab); with none it says "No visitor in this period."
// The reads are stood in; no request leaves the test.
// ---------------------------------------------------------------------------

const h = vi.hoisted(() => ({
  search: '',
  list: { data: undefined as unknown, error: undefined as unknown },
  summary: { data: undefined as unknown, error: undefined as unknown },
  live: false,
}))

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(h.search) }))
vi.mock('@/lib/swr/dashboard', () => ({
  // The first-visit gate's live read (components/setup-flow/first-visit.tsx): asked with the setup flow's beta only.
  useInstallStatus: () => ({ data: undefined }),
  useSite: () => ({ data: { id: 's', domain: 'example.com', timezone: 'Europe/Oslo', visitor_views_enabled: true }, mutate: vi.fn() }),
  useDataWindow: () => ({ from: '2026-01-01' }),
  useDataWindowRead: () => ({ window: { from: '2026-01-01' }, failed: false, refresh: () => Promise.resolve(undefined) }),
  useVisitorsList: () => h.list,
  useVisitorsSummary: () => h.summary,
}))
vi.mock('@/lib/hooks/useUrlDateRange', () => ({
  useUrlDateRange: () => ({ period: '30', dateRange: { start: '2026-11-07', end: '2026-12-06' }, periodReady: true, rollingMinutes: null, picker: {} }),
}))
vi.mock('@/lib/hooks/useRealtimeToggle', () => ({ useRealtimeToggle: () => ({ isLive: h.live, toggle: vi.fn() }) }))
vi.mock('@/lib/hooks/useFilterSuggestions', () => ({ useFilterSuggestions: () => vi.fn() }))
vi.mock('@/components/ui/DateRangePicker', () => ({ default: () => null }))
vi.mock('@/components/dashboard/FrameToolbar', () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }))
vi.mock('@/components/dashboard/RealtimeOrb', () => ({ default: () => null }))
vi.mock('@/components/dashboard/filter/search/SearchFilter', () => ({ default: () => null }))
vi.mock('@/components/dashboard/filter/search/FiltersBox', () => ({ default: () => null }))
vi.mock('@/components/dashboard/MetricInfoTip', () => ({ TermInfoTip: () => null }))
vi.mock('@/components/visitors/VisitorsOffRoom', () => ({ VisitorsOffRoom: () => <div data-testid="off-room" /> }))
vi.mock('../VisitorStrip', () => ({ default: () => <div data-testid="strip" /> }))
vi.mock('../VisitorsList', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../VisitorsList')>()),
  default: () => <div data-testid="list" />,
}))

import VisitorsListPage, { onePageNobodyLine } from '../VisitorsListPage'
import { SiteScopeProvider, memberScope } from '@/lib/scope/SiteScope'

const EMPTY_LIST = { visitors: [], total: 0, page: 1, page_size: 25, site_timezone: 'Europe/Oslo', active_now: 0, listOf: 'k', pageOf: 'k' }
const figures = (visitors: number) => ({ visitors, pageviews: visitors * 2, visits: visitors, seconds: null, converted: null })
const summaryOf = (visitors: number) => ({ current: figures(visitors), previous: null, named_events: 2, range_floor: '2026-01-01', site_timezone: 'Europe/Oslo' })
const show = () => render(<SiteScopeProvider scope={memberScope('s')}><VisitorsListPage siteId="s" /></SiteScopeProvider>)
const nobodyLine = () => document.querySelector('[data-visitors-nobody]')?.textContent ?? null

beforeEach(() => {
  h.search = 'show=one-page'
  h.live = false
  h.list = { data: EMPTY_LIST, error: undefined }
  h.summary = { data: summaryOf(0), error: undefined }
})

describe('"Left after one page" with nobody in it', () => {
  it('says there was nobody, when the period had no visitor', () => {
    show()
    expect(nobodyLine()).toBe('No visitor in this period.')
    expect(screen.queryByText(/Every visitor went past/)).toBeNull()
  })

  it('says every visitor went on, only when the period had visitors', () => {
    h.summary = { data: summaryOf(12), error: undefined }
    show()
    expect(nobodyLine()).toBe('Every visitor went past their first page in this period.')
  })

  it('says neither while the period\'s count is on its way: the list keeps its loading rows', () => {
    h.summary = { data: undefined, error: undefined }
    show()
    expect(nobodyLine()).toBeNull()
    expect(document.querySelector('[data-visitors-block] [data-visitors-skeleton]')).not.toBeNull()
  })

  it('says only what the empty tab shows when the count did not load', () => {
    h.summary = { data: undefined, error: new Error('boom') }
    show()
    expect(nobodyLine()).toBe('No visitor left after their first page in this period.')
  })

  it('follows the same rule in realtime', () => {
    h.live = true
    show()
    expect(nobodyLine()).toBe('No visitor in this period.')
  })
})

describe('the other tabs keep their lines', () => {
  it.each([
    ['', 'No visitors in this period.'],
    ['show=went-on', 'No visitor went past their first page in this period.'],
    ['show=converted', 'No visitor converted in this period.'],
  ])('%s', (search, line) => {
    h.search = search
    show()
    expect(nobodyLine()).toBe(line)
  })
})

describe('onePageNobodyLine', () => {
  it('is the claim with visitors, "No visitor" with none, the neutral line on a failed count, nothing while unknown', () => {
    expect(onePageNobodyLine(3)).toBe('Every visitor went past their first page in this period.')
    expect(onePageNobodyLine(0)).toBe('No visitor in this period.')
    expect(onePageNobodyLine(null)).toBe('No visitor left after their first page in this period.')
    expect(onePageNobodyLine(undefined)).toBeUndefined()
  })
})
