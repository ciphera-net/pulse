import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'

// ---------------------------------------------------------------------------
// The Visitors page before the site's first visit, with the setup flow's beta (look E1, components/ui/SkeletonNote):
// the strip and the Visitors block as a skeleton, one note on the block, the board's words exactly; with visitor views
// off no bar is drawn (the page draws none there today), with them on the filter and date bar stay. Without the beta,
// and while the flag has not answered, the page is as it was: the room that turns visitor views on. No request
// leaves the test.
// ---------------------------------------------------------------------------

const h = vi.hoisted(() => ({
  beta: false as boolean | null,
  status: 'never_installed' as string,
  window: null as unknown,
  views: false,
}))

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams('') }))
vi.mock('@/lib/features', () => ({ useFeature: () => h.beta }))
vi.mock('@/lib/swr/dashboard', () => ({
  useSite: () => ({ data: { id: 's', domain: 'status.example.com', timezone: 'Europe/Oslo', visitor_views_enabled: h.views, install_status: h.status }, mutate: vi.fn() }),
  useInstallStatus: () => ({ data: undefined }),
  useDataWindow: () => h.window,
  useDataWindowRead: () => ({ window: h.window, failed: false, refresh: () => Promise.resolve(undefined) }),
  useVisitorsList: () => ({ data: { visitors: [], total: 0, page: 1, page_size: 25, site_timezone: 'Europe/Oslo', active_now: 0, listOf: 'k', pageOf: 'k' }, error: undefined }),
  useVisitorsSummary: () => ({ data: undefined, error: undefined }),
}))
vi.mock('@/lib/hooks/useUrlDateRange', () => ({
  useUrlDateRange: () => ({ period: '30', dateRange: { start: '2026-11-08', end: '2026-12-07' }, periodReady: true, rollingMinutes: null, picker: {} }),
}))
vi.mock('@/lib/hooks/useRealtimeToggle', () => ({ useRealtimeToggle: () => ({ isLive: false, toggle: vi.fn() }) }))
vi.mock('@/lib/hooks/useFilterSuggestions', () => ({ useFilterSuggestions: () => vi.fn() }))
vi.mock('@/components/ui/DateRangePicker', () => ({ default: () => null }))
vi.mock('@/components/dashboard/FrameToolbar', () => ({ default: ({ children }: { children: ReactNode }) => <div data-testid="toolbar">{children}</div> }))
vi.mock('@/components/dashboard/RealtimeOrb', () => ({ default: () => null }))
vi.mock('@/components/dashboard/filter/search/SearchFilter', () => ({ default: () => null }))
vi.mock('@/components/dashboard/filter/search/FiltersBox', () => ({ default: () => null }))
vi.mock('@/components/dashboard/MetricInfoTip', () => ({ TermInfoTip: () => null }))
vi.mock('@/components/visitors/VisitorsOffRoom', () => ({ VisitorsOffRoom: () => <div data-testid="off-room" /> }))
vi.mock('../VisitorStrip', () => ({ default: () => <div data-testid="strip" /> }))

import VisitorsListPage from '../VisitorsListPage'
import { SiteScopeProvider, memberScope } from '@/lib/scope/SiteScope'

const LINE = 'status.example.com has not sent its first visit. After it, you can choose whether visitors are listed here.'
const show = () => render(<SiteScopeProvider scope={memberScope('s')}><VisitorsListPage siteId="s" /></SiteScopeProvider>)
const card = () => document.querySelector('[data-skeleton-note-card]') as HTMLElement | null

beforeEach(() => {
  h.beta = false
  h.status = 'never_installed'
  h.window = null
  h.views = false
})

describe('before the first visit', () => {
  it('with the beta draws the strip and the block as a skeleton with one note on the block', () => {
    h.beta = true
    show()
    expect(card()?.querySelector('h3')?.textContent).toBe('No visits yet')
    expect(card()?.querySelector('p')?.textContent).toBe(LINE)
    const actions = card()?.querySelectorAll('a, button') ?? []
    expect(actions).toHaveLength(1)
    expect(actions[0]).toHaveTextContent('Add the script')
    expect(actions[0]).toHaveAttribute('href', '/sites/s')
    const names = [...document.querySelectorAll('[data-visitors-empty] [data-figure-name]')].map((n) => n.textContent)
    expect(names).toEqual(['Visitors', 'Pages per visitor', 'Time on site', 'Converted'])
    const block = document.querySelector('[data-skeleton-note] [data-visitors-block-ghost]') as HTMLElement
    for (const word of ['Visitors', 'All', 'Converted', 'Went on', 'Visitor', 'Place', 'Device', 'Source', 'Their day', 'Last seen']) expect(block.textContent).toContain(word)
    expect(block.querySelectorAll('[data-ghost-row]')).toHaveLength(7)
    // No pager and no panel in the skeleton.
    expect(block.querySelector('[data-visitors-pager]')).toBeNull()
    // Visitor views are off: no bar, as the page draws none there today, and not the room that turns them on.
    expect(screen.queryByTestId('toolbar')).toBeNull()
    expect(screen.queryByTestId('off-room')).toBeNull()
  })

  it('with the beta and visitor views on, keeps the filter and date bar above the skeleton', () => {
    h.beta = true
    h.views = true
    show()
    expect(card()?.querySelector('h3')?.textContent).toBe('No visits yet')
    expect(screen.getByTestId('toolbar')).toBeInTheDocument()
    expect(screen.queryByTestId('strip')).toBeNull()
  })

  it.each([[false], [null]])('without the beta (flag %s) draws today\'s room', (beta) => {
    h.beta = beta
    show()
    expect(card()).toBeNull()
    expect(screen.getByTestId('off-room')).toBeInTheDocument()
  })

  it('with the beta, after the first visit draws today\'s page', () => {
    h.beta = true
    h.status = 'active'
    // The first visit is stored: the dashboard's window has its day (R295).
    h.window = { from: '2026-12-07', through: '2026-12-07', from_reason: 'first_data' }
    show()
    expect(card()).toBeNull()
    expect(screen.getByTestId('off-room')).toBeInTheDocument()
  })
})
