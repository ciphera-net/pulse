import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from 'vitest'
import { render, fireEvent, screen } from '@testing-library/react'

// The open funnel stays in view when its counts move it to another page (16-12-2026). A funnel opened before its
// counts exist sorts last until they come, so the list turns to the last page; when they come it can sort onto another
// page, and the list turns again. Measured on production 16-12-2026: a funnel just saved was opened on page 2 while it
// had no counts, then its counts sorted it onto page 1, and the list stayed on page 2, so the funnel just made was
// neither in view nor open. The same holds for an old ?open= link whose counts come after the list.

const CUR = { start: '2026-11-17', end: '2026-12-16' }
const idle = { data: undefined, error: undefined, isLoading: false, mutate: vi.fn() }
let funnels: unknown[] = []
let counts: Record<string, unknown> = idle

vi.mock('next/navigation', () => ({
  // The save opens the new funnel by its id (FunnelsPage's setOpen); a link carries the same.
  useSearchParams: () => new URLSearchParams('open=f-new'),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/sites/site-1/funnels',
}))

const step = (name: string, visitors: number, of = visitors) => ({ step: { order: 0, name, value: name, type: 'exact', category: 'page' }, visitors, dropoff: null, conversion: of ? (visitors / of) * 100 : null, exit_pages: [] })
const funnel = (id: string, name: string) => ({
  id, site_id: 'site-1', name, description: '', created_at: '', updated_at: '',
  steps: [{ order: 0, name: 'Home', value: '/', type: 'exact', category: 'page' }, { order: 1, name: 'Pricing', value: '/pricing', type: 'exact', category: 'page' }],
})
const countsOf = (id: string, entered: number) => ({ funnel_id: id, steps: [step('/', entered), step('/pricing', Math.round(entered / 10), entered)] })

// Eleven funnels the site had, busiest first (f0 1,100 visitors down to f10 100): two pages of ten.
const OLD = Array.from({ length: 11 }, (_, i) => funnel(`f${i}`, `Funnel ${i}`))
const OLD_COUNTS = Object.fromEntries(OLD.map((f, i) => [f.id, countsOf(f.id, 1100 - i * 100)]))
const NEW = funnel('f-new', 'Just saved')

vi.mock('@/lib/swr/dashboard', () => ({
  useSite: () => ({ data: { id: 'site-1', domain: 'example.com', timezone: 'Europe/Brussels' } }),
  useFunnels: () => ({ data: funnels, error: undefined, isLoading: false, mutate: vi.fn() }),
  useDataWindow: () => null,
  useFunnelListStats: (_site: string, start: string) => (start === CUR.start ? counts : idle),
  useFunnelStats: () => idle,
  useFunnelTrends: () => idle,
  useFunnelBreakdown: () => idle,
}))
vi.mock('@/lib/swr/sites', () => ({ useSites: () => ({ sites: [] }) }))
vi.mock('@/lib/hooks/useUrlDateRange', () => ({
  useUrlDateRange: () => ({ period: '30', dateRange: CUR, periodReady: true, picker: {} }),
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
// Without motion: the list's page change (AnimatePresence, mode "wait") then shows the new page's rows at once.
vi.mock('framer-motion', async (importOriginal) => ({ ...(await importOriginal<typeof import('framer-motion')>()), useReducedMotion: () => true }))

import FunnelsPage from '../FunnelsPage'
import { memberScope } from '@/lib/scope/SiteScope'
import { resetDeferred } from '@/lib/hold/__tests__/facetHoldStandIn'

const page = () => <FunnelsPage scope={memberScope('site-1')} prefill={null} createOnArrival={false} />
const currentPage = () => document.querySelector('[aria-current="page"]')?.textContent?.trim()
const rowsInView = () => [...document.querySelectorAll('[data-funnel-line]')].map((e) => e.getAttribute('data-funnel-line'))

beforeAll(() => { vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} }) })
afterAll(() => { vi.unstubAllGlobals() })
beforeEach(() => {
  funnels = OLD
  counts = { ...idle, data: OLD_COUNTS }
  resetDeferred()
  try { sessionStorage.clear(); localStorage.clear() } catch { /* no storage */ }
})

describe('the open funnel stays in view when its counts move it', () => {
  it('turns to the page a just-saved funnel lands on once its counts come', () => {
    const view = render(page())
    expect(currentPage()).toBe('1')

    // The save is in: the list holds the new funnel, its counts do not yet, so it sorts last, on page 2.
    funnels = [...OLD, NEW]
    view.rerender(page())
    expect(currentPage()).toBe('2')
    expect(rowsInView()).toContain('f-new')

    // Its counts come and make it the busiest: it sorts onto page 1, and the list follows it there.
    counts = { ...idle, data: { ...OLD_COUNTS, 'f-new': countsOf('f-new', 5000) } }
    view.rerender(page())
    expect(currentPage()).toBe('1')
    expect(rowsInView()[0]).toBe('f-new')
  })

  it('then leaves the reader to page as they like: a later answer does not turn the page back', () => {
    funnels = [...OLD, NEW]
    counts = { ...idle, data: { ...OLD_COUNTS, 'f-new': countsOf('f-new', 5000) } }
    const view = render(page())
    expect(currentPage()).toBe('1')
    fireEvent.click(screen.getByRole('button', { name: 'Page 2' }))
    expect(currentPage()).toBe('2')
    // A refresh answers the same counts again (a new object): the list stays where the reader put it.
    counts = { ...idle, data: { ...OLD_COUNTS, 'f-new': countsOf('f-new', 5000) } }
    view.rerender(page())
    expect(currentPage()).toBe('2')
  })
})
