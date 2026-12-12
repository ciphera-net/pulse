import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'

// ---------------------------------------------------------------------------
// The Pages page with nothing to show, with the setup flow's beta (look E1, components/ui/SkeletonNote): before the
// site's first visit, and after it under a filter that matches nothing, the strip and the list are drawn as a skeleton
// with one note on the list, the board's words exactly. Without the beta, and while the flag has not answered, the
// page is as it was. The reads are stood in; no request leaves the test.
// ---------------------------------------------------------------------------

const h = vi.hoisted(() => ({
  beta: false as boolean | null,
  status: 'never_installed' as string,
  window: null as unknown,
  rows: [] as unknown[],
}))

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }))
vi.mock('@/lib/features', () => ({ useFeature: () => h.beta }))
vi.mock('@/lib/swr/dashboard', () => ({
  useSite: () => ({ data: { id: 's', domain: 'status.example.com', timezone: 'Europe/Oslo', install_status: h.status } }),
  useInstallStatus: () => ({ data: undefined }),
  useDataWindow: () => h.window,
  useDataWindowRead: () => ({ window: h.window, failed: false, refresh: () => Promise.resolve(undefined) }),
  usePagesTable: () => ({ data: { pages: h.rows }, error: undefined, isLoading: false }),
  useDashboard: (_s: string, start: string, end: string) => ({ data: { stats: { pageviews: 0 }, date_range: { start, end } } }),
  useStats: () => ({ data: undefined }),
}))
vi.mock('@/lib/hooks/useUrlDateRange', () => ({
  useUrlDateRange: () => ({ period: '30', dateRange: { start: '2026-11-08', end: '2026-12-07' }, periodReady: true, picker: {}, siteNow: new Date(2026, 11, 7, 14, 30) }),
}))
vi.mock('@/lib/hooks/useFilterSuggestions', () => ({ useFilterSuggestions: () => vi.fn() }))
vi.mock('@/lib/import/core/dates', () => ({ todayIn: () => '2026-12-07' }))
vi.mock('@/components/ui/DateRangePicker', () => ({ default: () => <span data-testid="date" /> }))
vi.mock('@/components/dashboard/FrameToolbar', () => ({ default: ({ children }: { children: ReactNode }) => <div data-testid="toolbar">{children}</div> }))
vi.mock('@/components/dashboard/filter/search/SearchFilter', () => ({ default: () => <span data-testid="filter" /> }))
vi.mock('@/components/dashboard/filter/search/FiltersBox', () => ({ default: () => null }))
vi.mock('@/components/dashboard/MetricInfoTip', () => ({ TermInfoTip: () => null }))
vi.mock('../PagesStrip', () => ({ default: () => <div data-testid="strip" /> }))
vi.mock('../PageHours', () => ({ default: () => null }))
vi.mock('../ScrollWho', () => ({ default: () => null }))

import PagesListPage from '../PagesListPage'
import { SiteScopeProvider, memberScope } from '@/lib/scope/SiteScope'

const LINE = 'status.example.com has not sent its first visit. Your pages are listed here by how often they are viewed.'
const FILTER = 'v2:page|is|/no-page-has-this-address'
const show = () => render(<SiteScopeProvider scope={memberScope('s')}><PagesListPage siteId="s" /></SiteScopeProvider>)
const card = () => document.querySelector('[data-skeleton-note-card]') as HTMLElement | null
const actions = () => [...(card()?.querySelectorAll('a, button') ?? [])]

beforeEach(() => {
  window.history.replaceState({}, '', '/sites/s/pages')
  h.beta = false
  h.status = 'never_installed'
  h.window = null
  h.rows = []
})

describe('before the first visit', () => {
  it('with the beta draws the strip and the list as a skeleton, and one note on the list', () => {
    h.beta = true
    show()
    expect(card()?.querySelector('h3')?.textContent).toBe('No visits yet')
    expect(card()?.querySelector('p')?.textContent).toBe(LINE)
    expect(actions()).toHaveLength(1)
    expect(actions()[0].textContent).toBe('Add the script')
    expect(actions()[0].getAttribute('href')).toBe('/sites/s')
    // The note stands on the list: the list's skeleton is the block it speaks for.
    expect(document.querySelector('[data-skeleton-note] [data-pages-list-ghost]')).not.toBeNull()
    const names = [...document.querySelectorAll('[data-pages-empty] [data-figure-name]')].map((n) => n.textContent)
    expect(names).toEqual(['Pageviews', 'Views per visit', 'Time on page', 'Scroll depth', 'Bounce rate'])
    const list = document.querySelector('[data-pages-list-ghost]') as HTMLElement
    for (const head of ['Pages', 'Page', 'Views', 'Change', 'Visitors', 'Bounce', 'Time on page', 'Exit rate', 'Scroll']) expect(list.textContent).toContain(head)
    expect(list.querySelectorAll('[data-ghost-row]')).toHaveLength(7)
    expect(list.querySelectorAll('[data-ghost-row]')[0].querySelectorAll('[data-ghost-cell]')).toHaveLength(7)
    // The filter and date bar stay as the page draws them; today's empty list is gone.
    expect(screen.getByTestId('toolbar')).toBeInTheDocument()
    expect(screen.queryByText('No page was viewed')).toBeNull()
    expect(screen.queryByTestId('strip')).toBeNull()
  })

  it.each([[false], [null]])('without the beta (flag %s) draws today\'s page', (beta) => {
    h.beta = beta
    show()
    expect(card()).toBeNull()
    expect(screen.getByText('No page was viewed')).toBeInTheDocument()
    expect(screen.getByTestId('strip')).toBeInTheDocument()
  })

  it('with the beta, a site with history imported from another tool is not "before the first visit"', () => {
    h.beta = true
    h.window = { from: '2025-01-01', to: '2026-12-07' }
    show()
    expect(card()).toBeNull()
  })
})

describe('after the first visit, under a filter that matches nothing', () => {
  beforeEach(() => {
    h.status = 'active'
    // The first visit is stored: the dashboard's window has its day (R295).
    h.window = { from: '2026-12-07', through: '2026-12-07', from_reason: 'first_data' }
    window.history.replaceState({}, '', `/sites/s/pages?filters=${encodeURIComponent(FILTER)}`)
  })

  it('with the beta draws the same skeleton with the way out in the note', () => {
    h.beta = true
    show()
    expect(card()?.querySelector('h3')?.textContent).toBe('Nothing matches this filter')
    expect(card()?.querySelector('p')?.textContent).toBe('Change the filter or clear it to see your pages again.')
    expect(actions().map((a) => a.textContent)).toEqual(['Clear filter'])
    expect(screen.getByTestId('toolbar')).toBeInTheDocument()
    fireEvent.click(actions()[0])
    expect(new URL(window.location.href).searchParams.get('filters')).toBeNull()
  })

  it('without the beta draws today\'s empty list', () => {
    show()
    expect(card()).toBeNull()
    expect(screen.getByText('No page was viewed')).toBeInTheDocument()
  })

  it('with the beta and no filter, a range with nothing keeps today\'s state (no note was drawn for it)', () => {
    h.beta = true
    window.history.replaceState({}, '', '/sites/s/pages')
    show()
    expect(card()).toBeNull()
    expect(screen.getByText('No page was viewed')).toBeInTheDocument()
  })
})
