import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from 'vitest'
import { render, fireEvent, within } from '@testing-library/react'

// The new Funnels page on arrival (R140: the busiest funnel is open on arrival). What this pins:
//   - the busiest is known only once the list's counts answer, so until then the page keeps its loading state and
//     opens no funnel. Measured on production 02-12-2026: the page opened the first funnel of the list while the counts
//     loaded (its stats, days and breakdown were read), then closed it for the busiest when they came;
//   - once they answer, the busiest is the one open, and no other funnel's numbers are ever asked for;
//   - a failed counts read does not hold the page in its loading state.

const CUR = { start: '2026-11-03', end: '2026-12-02' }
const idle = { data: undefined, error: undefined, isLoading: false, mutate: vi.fn() }
let counts: Record<string, unknown> = idle
const asked: string[] = []

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(''),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/sites/site-1/funnels',
}))

const step = (name: string, visitors: number, of = visitors) => ({ step: { order: 0, name, value: name, type: 'exact', category: 'page' }, visitors, dropoff: null, conversion: of ? (visitors / of) * 100 : null, exit_pages: [] })
// The list's own order puts the quieter funnel first: the busiest is the second.
const FUNNELS = [
  { id: 'f1', site_id: 'site-1', name: 'Blog to sign-up', description: '', steps: [{ order: 0, name: 'Blog', value: '/blog', type: 'exact', category: 'page' }, { order: 1, name: 'Signed up', value: '/setup/site', type: 'exact', category: 'page' }], created_at: '', updated_at: '' },
  { id: 'f2', site_id: 'site-1', name: 'Pricing to sign-up', description: '', steps: [{ order: 0, name: 'Pricing', value: '/pricing', type: 'exact', category: 'page' }, { order: 1, name: 'Signed up', value: '/setup/site', type: 'exact', category: 'page' }], created_at: '', updated_at: '' },
]
const LIST = { f1: { funnel_id: 'f1', steps: [step('/blog', 40), step('/setup/site', 2, 40)] }, f2: { funnel_id: 'f2', steps: [step('/pricing', 300), step('/setup/site', 9, 300)] } }

vi.mock('@/lib/swr/dashboard', () => ({
  useSite: () => ({ data: { id: 'site-1', domain: 'example.com', timezone: 'Europe/Brussels' } }),
  useFunnels: () => ({ data: FUNNELS, error: undefined, isLoading: false, mutate: vi.fn() }),
  useDataWindow: () => null,
  useFunnelListStats: (_site: string, start: string) => (start === CUR.start ? counts : idle),
  // Every funnel whose numbers the page asks for (an opened funnel reads its stats).
  useFunnelStats: (_site: string, funnelId: string) => { if (funnelId) asked.push(funnelId); return idle },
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

import FunnelsPage from '../FunnelsPage'
import { memberScope } from '@/lib/scope/SiteScope'
import { resetDeferred } from '@/lib/hold/__tests__/facetHoldStandIn'

const page = () => <FunnelsPage scope={memberScope('site-1')} prefill={null} createOnArrival={false} />
const opened = () => [...document.querySelectorAll('[data-funnel-open]')].map((e) => e.getAttribute('data-funnel-open'))

beforeAll(() => { vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} }) })
afterAll(() => { vi.unstubAllGlobals() })
beforeEach(() => {
  counts = idle
  asked.length = 0
  resetDeferred()
})

describe('the Funnels page on arrival', () => {
  it('while the counts load: the loading state, no funnel open, no funnel\'s numbers asked for', () => {
    render(page())
    expect(document.querySelector('[data-funnels-page]')).toBeNull()
    expect(opened()).toEqual([])
    expect(asked).toEqual([])
  })

  it('when the counts answer, the busiest opens first, and no other funnel is ever read', () => {
    const view = render(page())
    counts = { ...idle, data: LIST }
    view.rerender(page())
    expect(document.querySelector('[data-funnels-page]')).not.toBeNull()
    expect(opened()).toEqual(['f2'])
    expect(asked.length).toBeGreaterThan(0)
    expect(new Set(asked)).toEqual(new Set(['f2']))
  })

  it('a failed counts read does not hold the page in its loading state', () => {
    counts = { ...idle, error: new Error('boom') }
    render(page())
    expect(document.querySelector('[data-funnels-page]')).not.toBeNull()
    expect(document.querySelectorAll('[data-funnel-line]')).toHaveLength(2)
  })

  // 08-12-2026 (the loading shapes): another range's or filter's counts keep no old answer. While they load, the
  // strip's four figures show the loading mark, never the dash that says nothing was measured; the rows and the open
  // funnel stay (the held counts order them, drawn nowhere).
  it("while another question's counts load: the strip's figures show the loading mark, never a dash", () => {
    counts = { ...idle, data: LIST }
    const view = render(page())
    expect(opened()).toEqual(['f2'])
    counts = idle
    view.rerender(page())
    const strip = document.querySelector<HTMLElement>('[data-funnels-strip]')!
    const cells = [...strip.querySelectorAll<HTMLElement>('[data-funnel-figure]')]
    expect(cells).toHaveLength(4)
    for (const c of cells) expect(c.querySelector('.text-xl .skeleton'), c.textContent ?? '').not.toBeNull()
    expect(strip.textContent).not.toContain('—')
    expect(document.querySelectorAll('[data-funnel-line]')).toHaveLength(2)
    expect(opened()).toEqual(['f2'])
  })

  // R161 (03-12-2026): a first read that failed says so, never a loading mark that waits forever: every row in F6's
  // words with its Try again, and the strip's figures in the same words.
  it('a failed first read: "Couldn\'t load" with Try again in every row, and the strip says it too', () => {
    const retry = vi.fn()
    counts = { ...idle, error: new Error('boom'), mutate: retry }
    render(page())
    const rows = [...document.querySelectorAll<HTMLElement>('[data-funnel-line]')]
    expect(rows).toHaveLength(2)
    for (const r of rows) {
      expect(r.textContent).toContain("Couldn't load")
      expect(r.querySelector('.skeleton')).toBeNull()
    }
    fireEvent.click(within(rows[0]).getByRole('button', { name: 'Try again' }))
    expect(retry).toHaveBeenCalled()
    const strip = document.querySelector<HTMLElement>('[data-funnels-strip]')!
    expect(within(strip).getAllByText("Couldn't load")).toHaveLength(4)
    expect(strip.querySelector('.skeleton')).toBeNull()
  })
})
