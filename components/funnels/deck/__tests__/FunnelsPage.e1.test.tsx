import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

// ---------------------------------------------------------------------------
// The Funnels page with no funnel yet, with the setup flow's beta (look E1, components/ui/SkeletonNote): the strip and
// the list as a skeleton, one note on the list with the page's own words and its one action ("Create funnel"), and the
// filter and date bar kept. Without the beta, and while the flag has not answered, the page is as it was. A reader who
// cannot make a funnel gets the page's own line for them, without the button. No request leaves the test.
// ---------------------------------------------------------------------------

const h = vi.hoisted(() => ({ beta: false as boolean | null, can: true, created: 0 }))

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(''),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/sites/site-1/funnels',
}))
vi.mock('@/lib/features', () => ({ useFeature: (flag: string) => (flag === 'setup-flow' ? h.beta : false) }))
vi.mock('@/lib/swr/dashboard', () => ({
  useSite: () => ({ data: { id: 'site-1', domain: 'status.example.com', timezone: 'Europe/Brussels' } }),
  useFunnels: () => ({ data: [], error: undefined, isLoading: false, mutate: vi.fn() }),
  useDataWindow: () => null,
  useFunnelListStats: () => ({ data: undefined, error: undefined, mutate: vi.fn() }),
  useFunnelStats: () => ({ data: undefined, error: undefined, mutate: vi.fn() }),
  useFunnelTrends: () => ({ data: undefined, error: undefined, mutate: vi.fn() }),
  useFunnelBreakdown: () => ({ data: undefined, error: undefined, mutate: vi.fn() }),
}))
vi.mock('@/lib/swr/sites', () => ({ useSites: () => ({ sites: [] }) }))
vi.mock('@/lib/hooks/useUrlDateRange', () => ({
  useUrlDateRange: () => ({ period: '30', dateRange: { start: '2026-11-08', end: '2026-12-07' }, periodReady: true, picker: {} }),
}))
vi.mock('@/lib/hooks/useFilterSuggestions', () => ({ useFilterSuggestions: () => async () => [] }))
vi.mock('@/lib/auth/permissions', () => ({ useCan: () => h.can }))
vi.mock('@/components/dashboard/FrameToolbar', () => ({ default: ({ children }: { children?: React.ReactNode }) => <div data-testid="toolbar">{children}</div> }))
vi.mock('@/components/dashboard/filter/search/SearchFilter', () => ({ default: () => null }))
vi.mock('@/components/dashboard/filter/search/FiltersBox', () => ({ default: () => null }))
vi.mock('@/components/ui/DateRangePicker', () => ({ default: () => null }))
vi.mock('@/components/dashboard/MetricInfoTip', () => ({ TermInfoTip: () => null }))
vi.mock('@/components/funnels/FunnelModal', () => ({ default: () => null }))
vi.mock('../FunnelEditor', () => ({ default: () => { h.created += 1; return <div data-testid="editor" /> } }))
vi.mock('@ciphera-net/facet-hold', async () => (await import('@/lib/hold/__tests__/facetHoldStandIn')).facetHoldStandIn())

import FunnelsPage from '../FunnelsPage'
import { memberScope } from '@/lib/scope/SiteScope'
import { resetDeferred } from '@/lib/hold/__tests__/facetHoldStandIn'

const LINE = 'Create a funnel to see how visitors move through your site and where they leave.'
const renderPage = () => render(<FunnelsPage scope={memberScope('site-1')} prefill={null} createOnArrival={false} />)
const card = () => document.querySelector('[data-skeleton-note-card]') as HTMLElement | null

beforeEach(() => {
  h.beta = false
  h.can = true
  h.created = 0
  resetDeferred()
})

describe('the Funnels page with no funnel yet', () => {
  it('with the beta draws the strip and the list as a skeleton and its one note, whose button opens the editor', () => {
    h.beta = true
    renderPage()
    expect(card()?.querySelector('h3')?.textContent).toBe('No funnels yet')
    expect(card()?.querySelector('p')?.textContent).toBe(LINE)
    const actions = [...(card()?.querySelectorAll('a, button') ?? [])]
    expect(actions.map((a) => a.textContent)).toEqual(['Create funnel'])
    const names = [...document.querySelectorAll('[data-funnels-empty] [data-figure-name]')].map((n) => n.textContent)
    expect(names).toEqual(['Entered', 'Completed', 'Conversion', 'Best funnel'])
    const list = document.querySelector('[data-skeleton-note] [data-funnels-list-ghost]') as HTMLElement
    for (const word of ['Funnels', 'Funnel', 'Steps', 'Entered', 'Completed', 'Conversion', 'Change']) expect(list.textContent).toContain(word)
    expect(list.querySelectorAll('[data-ghost-row]')).toHaveLength(7)
    // The list's own "Create funnel" is left out: the note carries the one.
    expect(screen.getAllByRole('button', { name: 'Create funnel' })).toHaveLength(1)
    expect(screen.getByTestId('toolbar')).toBeInTheDocument()
    fireEvent.click(actions[0])
    expect(screen.getByTestId('editor')).toBeInTheDocument()
  })

  it('with the beta, a reader who cannot make a funnel gets the page\'s own line for them and no button', () => {
    h.beta = true
    h.can = false
    renderPage()
    expect(card()?.querySelector('h3')?.textContent).toBe('No funnels yet')
    expect(card()?.querySelector('p')?.textContent).toBe('Funnels show how visitors move through your site. Teammates with the analytics permission set them up.')
    expect(card()?.querySelectorAll('a, button')).toHaveLength(0)
  })

  it.each([[false], [null]])('without the beta (flag %s) draws today\'s empty state in its panel', (beta) => {
    h.beta = beta
    renderPage()
    expect(card()).toBeNull()
    expect(screen.getByText('No funnels yet')).toBeInTheDocument()
    expect(screen.getByText(LINE)).toBeInTheDocument()
    expect(document.querySelector('[data-funnels-empty]')).toBeNull()
  })
})
