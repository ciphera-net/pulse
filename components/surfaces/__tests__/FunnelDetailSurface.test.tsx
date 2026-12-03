import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

// One funnel's page under each scope (PUL-34 Phase 2). The funnel is the route's own
// parameter and arrives as a PROP; the site comes from the scope. What this pins:
//   - neither is read from useParams (it throws here), so the same body can sit under
//     /sites/<id>/funnels/<funnel>, /demo/funnels/<funnel> and /share/<id>/funnels/<funnel>;
//   - the way back to the list goes through the scope's base path and carries the range only;
//   - Edit and Delete are ABSENT outside a member scope, even for a signed-in visitor who
//     holds the permission in their own team;
//   - a scope that does not serve the page mounts no data hook, and says so plainly, and a
//     funnel that was never requested is "not available", never a skeleton that waits forever.
//   - under the beta new-funnels a funnel has no page of its own: its address opens the list with it open, the
//     range and filters kept and the old ?step= dropped (listAddressFor), and nothing of the funnel is read here.
// The 404-vs-error split and the delete flow are app/sites/[id]/funnels/[funnelId]/__tests__/.

const mockFunnelDetail = vi.fn()
const mockFunnelStats = vi.fn()
const mockUseSite = vi.fn()
const mockUseDataWindow = vi.fn()
const routerPush = vi.fn()
const routerReplace = vi.fn()
let mockCan = true
// The active team's answer for the beta new-funnels: false is today's page (every test above the beta block).
let mockFlag: boolean | null = false
let mockSearch = ''
let mockPeriod = '30'

vi.mock('next/navigation', () => ({
  useParams: () => {
    throw new Error('a surface reads the site from the scope and the funnel from its prop, never from useParams')
  },
  usePathname: () => '/demo/funnels/funnel-1',
  useRouter: () => ({ replace: (...a: unknown[]) => routerReplace(...a), push: (...a: unknown[]) => routerPush(...a) }),
  useSearchParams: () => new URLSearchParams(mockSearch),
}))

vi.mock('@/lib/swr/dashboard', () => ({
  useSite: (...a: unknown[]) => mockUseSite(...a),
  useDataWindow: (...a: unknown[]) => mockUseDataWindow(...a),
  useFunnelDetail: (...a: unknown[]) => mockFunnelDetail(...a),
  useFunnelStats: (...a: unknown[]) => mockFunnelStats(...a),
}))

vi.mock('@/lib/api/funnels', () => ({ deleteFunnel: vi.fn(), updateFunnel: vi.fn() }))

// The signed-in visitor's permission in THEIR team: true on purpose, in every test.
vi.mock('@/lib/auth/permissions', () => ({ useCan: () => mockCan }))

vi.mock('@/lib/features', () => ({ useFeature: (flag: string) => (flag === 'new-funnels' ? mockFlag : false) }))

vi.mock('@/lib/hooks/useUrlDateRange', () => ({
  useUrlDateRange: () => ({
    period: mockPeriod,
    dateRange: { start: '2026-07-27', end: '2026-08-26' },
    periodReady: true,
    picker: {},
  }),
}))
vi.mock('@/lib/hooks/useFilterSuggestions', () => ({ useFilterSuggestions: () => async () => [] }))
vi.mock('@/components/dashboard/filter/useFilterBuilder', () => ({ useFilterBuilder: () => ({}) }))

vi.mock('@/components/skeletons', () => ({ FunnelDetailSkeleton: () => <div data-testid="skeleton" /> }))
vi.mock('@/components/dashboard/MetricInfoTip', () => ({ TermInfoTip: () => null }))
vi.mock('@/components/dashboard/FilterButton', () => ({ default: () => null }))
vi.mock('@/components/dashboard/FilterPills', () => ({ default: () => null }))
vi.mock('@/components/dashboard/filter/FilterBuilder', () => ({ default: () => null }))
vi.mock('@/components/ui/DateRangePicker', () => ({ default: () => null }))
vi.mock('@/components/ui/compact-number', () => ({ CompactNumber: ({ value }: { value: number }) => <span>{value}</span> }))
vi.mock('@/components/funnels/FunnelModal', () => ({ default: () => <div data-testid="funnel-modal" /> }))
vi.mock('@/components/funnels/FunnelColumns', () => ({
  FunnelColumns: () => null,
  formatFunnelPct: (v: number) => `${v}%`,
}))
// The two panes and the daily chart own their own suites; here they only say which site and
// funnel they were handed.
vi.mock('@/components/funnels/FunnelStepStrip', () => ({
  FunnelStepStrip: (p: { siteId: string; funnelId: string }) => (
    <div data-testid="strip" data-site={p.siteId} data-funnel={p.funnelId} />
  ),
}))
vi.mock('@/components/funnels/FunnelDailyInstrument', () => ({
  FunnelDailyInstrument: (p: { siteId: string; funnelId: string }) => (
    <div data-testid="daily" data-site={p.siteId} data-funnel={p.funnelId} />
  ),
}))

vi.mock('framer-motion', () => ({
  motion: { div: ({ className }: { className?: string }) => <div className={className} /> },
}))

vi.mock('@ciphera-net/facet', async () => ({
  // EmptyState draws with Facet's own button classes and cn; anything stubbed below wins.
  ...(await vi.importActual<typeof import('@ciphera-net/facet')>('@ciphera-net/facet').then((f) => ({ buttonVariants: f.buttonVariants, cn: f.cn }))),
  toast: { success: () => {}, error: () => {} },
  Button: ({ children, onClick }: { children: React.ReactNode; onClick?: () => void }) => <button onClick={onClick}>{children}</button>,
  cn: (...parts: unknown[]) => parts.filter(Boolean).join(' '),
  getAuthErrorMessage: (e: Error) => e?.message ?? '',
}))

vi.mock('@ciphera-net/facet-hold', async () =>
  (await import('@/lib/hold/__tests__/facetHoldStandIn')).facetHoldStandIn())

import FunnelDetailSurface, { listAddressFor } from '../FunnelDetailSurface'
import { SITE_PAGES, SiteScopeProvider, memberScope, type SiteScope } from '@/lib/scope/SiteScope'
import { resetDeferred } from '@/lib/hold/__tests__/facetHoldStandIn'

const member = memberScope('site-1')
const demo: SiteScope = {
  siteId: 'demo-site', mode: 'public', basePath: '/demo', pages: SITE_PAGES, demo: true, fidelity: 'full',
}
const customerLink: SiteScope = {
  siteId: 'cust-site', mode: 'public', basePath: '/share/cust-site', pages: ['dashboard'], demo: false, fidelity: 'scoped',
}
// The case the design says cannot happen yet and must still be safe: a scoped link whose shared
// pages list this one. The server serves a scoped link the dashboard family only, so the page
// must not ask for what it would be refused.
const scopedLinkListingThePage: SiteScope = { ...customerLink, pages: SITE_PAGES }
const demoWithoutFunnels: SiteScope = { ...demo, pages: ['dashboard', 'journeys'] }

const FUNNEL = { id: 'funnel-1', site_id: 'demo-site', name: 'Signup flow', description: '', steps: [], created_at: '', updated_at: '' }
const STATS = {
  funnel_id: 'funnel-1',
  steps: [
    { step: { order: 0, name: 'Pricing', value: '/pricing', type: 'exact' }, visitors: 100, dropoff: null, conversion: 100, exit_pages: [] },
    { step: { order: 1, name: 'Signup', value: '/signup', type: 'exact' }, visitors: 40, dropoff: 60, conversion: 40, exit_pages: [] },
  ],
}

const funnelState = (over: Record<string, unknown> = {}) => ({
  data: FUNNEL, error: undefined, isLoading: false, mutate: vi.fn(), ...over,
})

/** Every link the page draws, as written in its href. */
const hrefsIn = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('a[href]')).map((a) => a.getAttribute('href') ?? '')

const renderUnder = (scope: SiteScope, funnelId = 'funnel-1') =>
  render(
    <SiteScopeProvider scope={scope}>
      <FunnelDetailSurface funnelId={funnelId} />
    </SiteScopeProvider>,
  )

beforeEach(() => {
  mockCan = true
  mockSearch = ''
  mockPeriod = '30'
  mockFunnelDetail.mockReset().mockReturnValue(funnelState())
  mockFunnelStats.mockReset().mockReturnValue({ data: STATS, error: undefined, isValidating: false, mutate: vi.fn() })
  mockUseSite.mockReset().mockReturnValue({ data: { id: 'x', timezone: 'Europe/Oslo' } })
  mockUseDataWindow.mockReset().mockReturnValue(null)
  routerPush.mockReset()
  routerReplace.mockReset()
  mockFlag = false
  resetDeferred()
})

describe('the period before', () => {
  // The period before's read keeps its last answer over a null key (SWR's keepPreviousData), and All time has no
  // period before. The mock answers every range with the same numbers, as that read would after a switch.
  it('compares the last 30 days with the 30 before them: the same numbers read as a grey 0', () => {
    const { container } = renderUnder(member)
    expect(container.querySelector('[data-change-zero]')).not.toBeNull()
  })

  it('compares nothing on All time, whatever the read still holds', () => {
    mockPeriod = 'all'
    const { container } = renderUnder(member)
    expect(container.querySelector('[data-change-zero]')).toBeNull()
    expect(container.textContent).not.toMatch(/[↑↓]/)
  })
})

describe('member scope: the page as it was', () => {
  it('goes back to the list under /sites/<id>/funnels, carrying the range and nothing else', () => {
    // ?step= and ?filters= are THIS funnel's state; carried back they would open the next
    // funnel with this one's filters.
    mockSearch = 'period=custom&start=2026-07-01&end=2026-07-31&step=2&filters=country%3Ais%3ANO'
    renderUnder(member)
    expect(screen.getByRole('link', { name: 'Funnels' })).toHaveAttribute(
      'href',
      '/sites/site-1/funnels?period=custom&start=2026-07-01&end=2026-07-31',
    )
  })

  it('offers Edit and Delete to a member who holds the permission, and none to one without it', () => {
    const { unmount } = renderUnder(member)
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
    unmount()

    mockCan = false
    renderUnder(member)
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
  })

  it('reads the member\'s site and the funnel it was given', () => {
    renderUnder(member, 'funnel-9')
    expect(mockFunnelDetail).toHaveBeenCalledWith('site-1', 'funnel-9')
    expect(screen.getByTestId('strip')).toHaveAttribute('data-funnel', 'funnel-9')
  })

  it('keeps the member wording of a failed request', () => {
    mockFunnelDetail.mockReturnValue(funnelState({ data: undefined, error: new Error('boom') }))
    renderUnder(member)
    expect(screen.getByText(/Your data is safe/)).toBeInTheDocument()
  })
})

describe('public full scope (the demo)', () => {
  it('takes the site from the scope and the funnel from the prop, never from the route', () => {
    renderUnder(demo, 'funnel-9')
    expect(mockFunnelDetail).toHaveBeenCalledWith('demo-site', 'funnel-9')
    expect(mockFunnelStats.mock.calls.every(([site, funnel]) => site === 'demo-site' && funnel === 'funnel-9')).toBe(true)
    expect(mockUseSite).toHaveBeenCalledWith('demo-site')
    expect(mockUseDataWindow).toHaveBeenCalledWith('demo-site', 'funnels')
    const strip = screen.getByTestId('strip')
    expect(strip).toHaveAttribute('data-site', 'demo-site')
    expect(strip).toHaveAttribute('data-funnel', 'funnel-9')
    const daily = screen.getByTestId('daily')
    expect(daily).toHaveAttribute('data-site', 'demo-site')
    expect(daily).toHaveAttribute('data-funnel', 'funnel-9')
  })

  it('goes back to the list under /demo/funnels, carrying the range and nothing else', () => {
    mockSearch = 'period=7&step=2&filters=country%3Ais%3ANO'
    renderUnder(demo)
    expect(screen.getByRole('link', { name: 'Funnels' })).toHaveAttribute('href', '/demo/funnels?period=7')
  })

  it('draws no link out of the demo: no Visitors, settings or member route', () => {
    const { container } = renderUnder(demo)
    expect(hrefsIn(container)).toEqual(['/demo/funnels'])
  })

  it('has no Edit, Delete, dialog or modal, even for a visitor who holds the permission in their own team', () => {
    renderUnder(demo)
    expect(screen.getByRole('heading', { name: 'Signup flow' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByTestId('funnel-modal')).toBeNull()
  })

  it('answers a missing funnel with a way back to the demo\'s own list', () => {
    mockFunnelDetail.mockReturnValue(funnelState({ data: undefined, error: { status: 404 } }))
    renderUnder(demo)
    expect(screen.getByText('Funnel not found')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to funnels' })).toHaveAttribute('href', '/demo/funnels')
  })

  it('words a failed request without a member\'s reassurance about their own data', () => {
    mockFunnelDetail.mockReturnValue(funnelState({ data: undefined, error: new Error('boom') }))
    renderUnder(demo)
    expect(screen.getByText('The funnel request failed. This is usually temporary.')).toBeInTheDocument()
    expect(screen.queryByText(/Your data is safe/)).toBeNull()
  })

  it('says not available, never a skeleton that waits forever, when the read was not made', () => {
    mockFunnelDetail.mockReturnValue(funnelState({ data: undefined }))
    renderUnder(demo)
    expect(screen.getByText('This page is not available')).toBeInTheDocument()
    expect(screen.queryByTestId('skeleton')).toBeNull()
  })

  it('shows the skeleton while the funnel loads', () => {
    mockFunnelDetail.mockReturnValue(funnelState({ data: undefined, isLoading: true }))
    renderUnder(demo)
    expect(screen.getByTestId('skeleton')).toBeInTheDocument()
  })
})

describe('a scope that does not serve the page', () => {
  it.each([
    ['a customer link (scoped fidelity)', customerLink],
    ['a scoped link that lists the page anyway', scopedLinkListingThePage],
    ['a scope whose owner did not share funnels', demoWithoutFunnels],
  ])('%s says so plainly and mounts no data hook', (_name, scope) => {
    renderUnder(scope)
    // The shell's one state for a page this scope does not show (components/public/states.tsx).
    expect(screen.getByRole('heading', { name: "This page isn't shared." })).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
    expect(mockFunnelDetail).not.toHaveBeenCalled()
    expect(mockFunnelStats).not.toHaveBeenCalled()
    expect(mockUseSite).not.toHaveBeenCalled()
    expect(mockUseDataWindow).not.toHaveBeenCalled()
  })
})

describe('under the beta new-funnels', () => {
  it('shows only the skeleton until /me answers, reading nothing and going nowhere', () => {
    mockFlag = null
    renderUnder(member)
    expect(screen.getByTestId('skeleton')).toBeInTheDocument()
    expect(mockFunnelDetail).not.toHaveBeenCalled()
    expect(mockFunnelStats).not.toHaveBeenCalled()
    expect(routerReplace).not.toHaveBeenCalled()
  })

  it('opens the list with this funnel open, keeping the range and filters and dropping the old step', () => {
    mockFlag = true
    mockSearch = 'period=7&step=2&filters=page%7Cis%7C%2Fcheckout'
    renderUnder(member)
    expect(screen.getByTestId('skeleton')).toBeInTheDocument()
    expect(routerReplace).toHaveBeenCalledTimes(1)
    const to = new URL(String(routerReplace.mock.calls[0]?.[0]), 'http://x.invalid')
    expect(to.pathname).toBe('/sites/site-1/funnels')
    expect(Object.fromEntries(to.searchParams)).toEqual({ period: '7', filters: 'page|is|/checkout', open: 'funnel-1' })
    expect(mockFunnelDetail).not.toHaveBeenCalled()
    expect(mockFunnelStats).not.toHaveBeenCalled()
  })

  it('answers a scope that does not serve the page before the flag, and goes nowhere', () => {
    mockFlag = true
    renderUnder(customerLink)
    expect(screen.getByRole('heading', { name: "This page isn't shared." })).toBeInTheDocument()
    expect(routerReplace).not.toHaveBeenCalled()
  })
})

describe('listAddressFor', () => {
  it('names the funnel in ?open= under the scope\'s own funnels page', () => {
    expect(listAddressFor(memberScope('s1'), 'f1', '')).toBe('/sites/s1/funnels?open=f1')
    expect(listAddressFor(demo, 'f1', '')).toBe('/demo/funnels?open=f1')
  })

  it('keeps the range and drops the old page\'s ?step=', () => {
    expect(listAddressFor(memberScope('s1'), 'f1', 'period=custom&start=2026-11-01&end=2026-11-30&step=3')).toBe(
      '/sites/s1/funnels?period=custom&start=2026-11-01&end=2026-11-30&open=f1',
    )
  })

  it('replaces an ?open= already on the address, so only one funnel is named', () => {
    const to = new URL(listAddressFor(memberScope('s1'), 'f2', 'open=f1&period=all'), 'http://x.invalid')
    expect(to.searchParams.getAll('open')).toEqual(['f2'])
    expect(to.searchParams.get('period')).toBe('all')
  })
})
