import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

// The new Funnels page and the period before (01-12-2026), kept as the Pages page keeps it (components/pages/list/
// before.ts). What this pins:
//   - while the period before loads, each Change cell and the strip's lines under Entered and Completed show the
//     loading mark: never the dash, which says there is nothing to compare, and never the figure's own words
//     ("across 2 funnels"), which say there is no period before. Measured on production the same day: nine new
//     funnels' first period before took seconds, and every Change cell read "—" until it came;
//   - a failed read says so in words, and the cells keep the dash (nothing to compare is then true);
//   - in hand, the lines name the period before and the cells draw the change;
//   - with no period before (All time), the figures' own words, and no loading mark anywhere.

let mockPeriod = '30'
let prevState: Record<string, unknown> = {}
const CUR = { start: '2026-11-03', end: '2026-12-02' }

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams('open=none'),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/sites/site-1/funnels',
}))

const step = (name: string, visitors: number, of = visitors) => ({ step: { order: 0, name, value: name, type: 'exact', category: 'page' }, visitors, dropoff: null, conversion: of ? (visitors / of) * 100 : null, exit_pages: [] })
const FUNNELS = [
  { id: 'f1', site_id: 'site-1', name: 'Pricing to sign-up', description: '', steps: [{ order: 0, name: 'Pricing', value: '/pricing', type: 'exact', category: 'page' }, { order: 1, name: 'Signed up', value: '/setup/site', type: 'exact', category: 'page' }], created_at: '', updated_at: '' },
  { id: 'f2', site_id: 'site-1', name: 'Blog to sign-up', description: '', steps: [{ order: 0, name: 'Blog', value: '/blog', type: 'exact', category: 'page' }, { order: 1, name: 'Signed up', value: '/setup/site', type: 'exact', category: 'page' }], created_at: '', updated_at: '' },
]
const LIST = { f1: { funnel_id: 'f1', steps: [step('/pricing', 300), step('/setup/site', 9, 300)] }, f2: { funnel_id: 'f2', steps: [step('/blog', 40), step('/setup/site', 2, 40)] } }
const PREV = { f1: { funnel_id: 'f1', steps: [step('/pricing', 280), step('/setup/site', 14, 280)] }, f2: { funnel_id: 'f2', steps: [step('/blog', 30), step('/setup/site', 1, 30)] } }

vi.mock('@/lib/swr/dashboard', () => ({
  useSite: () => ({ data: { id: 'site-1', domain: 'example.com', timezone: 'Europe/Brussels' } }),
  useFunnels: () => ({ data: FUNNELS, error: undefined, isLoading: false, mutate: vi.fn() }),
  useDataWindow: () => null,
  // The page asks once for its range and once for the period before (a blank range is the read it does not make).
  useFunnelListStats: (_site: string, start: string) => (start === CUR.start ? { data: LIST, error: undefined, mutate: vi.fn() } : start === '' ? { data: undefined, error: undefined, mutate: vi.fn() } : prevState),
  useFunnelStats: () => ({ data: undefined, error: undefined, mutate: vi.fn() }),
  useFunnelTrends: () => ({ data: undefined, error: undefined, mutate: vi.fn() }),
  useFunnelBreakdown: () => ({ data: undefined, error: undefined, mutate: vi.fn() }),
}))
vi.mock('@/lib/swr/sites', () => ({ useSites: () => ({ sites: [] }) }))
vi.mock('@/lib/hooks/useUrlDateRange', () => ({
  useUrlDateRange: () => ({ period: mockPeriod, dateRange: CUR, periodReady: true, picker: {} }),
}))
vi.mock('@/lib/hooks/useFilterSuggestions', () => ({ useFilterSuggestions: () => async () => [] }))
vi.mock('@/lib/auth/permissions', () => ({ useCan: () => true }))
vi.mock('@/components/dashboard/FrameToolbar', () => ({ default: ({ children }: { children?: React.ReactNode }) => <div>{children}</div> }))
vi.mock('@/components/dashboard/filter/search/SearchFilter', () => ({ default: () => null }))
vi.mock('@/components/dashboard/filter/search/FiltersBox', () => ({ default: () => null }))
vi.mock('@/components/ui/DateRangePicker', () => ({ default: () => null }))
vi.mock('@/components/dashboard/MetricInfoTip', () => ({ TermInfoTip: () => null }))
vi.mock('@/components/funnels/FunnelModal', () => ({ default: () => null }))
vi.mock('../FunnelEditor', () => ({ default: () => null }))
vi.mock('@ciphera-net/facet-hold', async () => (await import('@/lib/hold/__tests__/facetHoldStandIn')).facetHoldStandIn())

import FunnelsPage from '../FunnelsPage'
import { memberScope } from '@/lib/scope/SiteScope'
import { resetDeferred } from '@/lib/hold/__tests__/facetHoldStandIn'

const renderPage = () => render(<FunnelsPage scope={memberScope('site-1')} prefill={null} createOnArrival={false} />)
const cells = () => [...document.querySelectorAll<HTMLElement>('[data-funnel-change]')]
const strip = () => document.querySelector<HTMLElement>('[data-funnels-strip]')!

beforeEach(() => {
  mockPeriod = '30'
  prevState = { data: undefined, error: undefined, mutate: vi.fn() }
  resetDeferred()
})

describe('the Funnels page and the period before', () => {
  it('while it loads: the loading mark in every Change cell and under Entered and Completed, never a dash or "across"', () => {
    renderPage()
    expect(cells()).toHaveLength(2)
    for (const c of cells()) {
      expect(c.querySelector('.skeleton'), c.textContent ?? '').not.toBeNull()
      expect(c.textContent).not.toContain('—')
    }
    expect(strip().textContent).not.toMatch(/across 2 funnels|the period before/)
    expect(strip().querySelectorAll('.skeleton').length).toBeGreaterThanOrEqual(2)
  })

  it('a failed read says so, and the cells keep the dash', () => {
    prevState = { data: undefined, error: new Error('boom'), mutate: vi.fn() }
    renderPage()
    expect(screen.getAllByText('the period before did not load')).toHaveLength(2)
    for (const c of cells()) {
      expect(c.querySelector('.skeleton')).toBeNull()
      expect(c.textContent).toContain('—')
    }
  })

  it('in hand: the lines name the period before and the cells draw the change', () => {
    prevState = { data: PREV, error: undefined, mutate: vi.fn() }
    renderPage()
    expect(strip().textContent).toContain('310 the period before')
    expect(strip().textContent).toContain('15 the period before')
    expect(document.querySelectorAll('[data-funnels-page] .skeleton')).toHaveLength(0)
    // Pricing: 3.0% now against 5.0% then, a fall of 2pp; the cell draws it, not a dash.
    const pricing = document.querySelector('[data-funnel-change="f1"]')!
    expect(pricing.textContent).toMatch(/2\s*pp/)
  })

  it('with no period before (All time): the figures\' own words, and no loading mark', () => {
    mockPeriod = 'all'
    renderPage()
    expect(strip().textContent).toContain('across 2 funnels')
    expect(strip().textContent).toContain('the funnels completed')
    for (const c of cells()) expect(c.querySelector('.skeleton')).toBeNull()
  })
})

describe('the strip (R147)', () => {
  it('holds four figures, Entered, Completed, Conversion and Best funnel, and no Biggest drop', () => {
    prevState = { data: PREV, error: undefined, mutate: vi.fn() }
    renderPage()
    expect(strip().children).toHaveLength(4)
    expect(strip().textContent).toMatch(/Entered.*Completed.*Conversion.*Best funnel/)
    expect(document.body.textContent).not.toContain('Biggest drop')
  })
})
