// PUL-34 Phase 2 — the ONE dashboard surface under its three scopes.
//
// The product's dashboard, the demo and a customer's share link render the same
// component (components/surfaces/DashboardSurface.tsx); the scope decides what it shows
// (lib/dashboard/capabilities.ts). This file pins the three readers:
//
//   member            the product, unchanged (today-single-fetch.test.tsx pins its requests)
//   public, full      the demo site: the whole member dashboard, minus the member's own
//                     affordances (install banner, socket, links to settings)
//   public, scoped    a customer's share link: the share page's rules INSIDE the surface
//                     (four fixed windows, a period token alone, no filters, no comparison,
//                     no hourly buckets, no Outbound tab, no heat map)
//
// All three draw the new dashboard's frame since 15-11-2026 (components/surfaces/DashboardFrame.tsx): no section
// titles, the Search filter, Outbound as the Pages block's tab. dashboard-frame.test.tsx pins the frame itself.
//
// The real DateRangePicker and RealtimeOrb render (what a reader SEES is the subject, as in
// the share page's own tests it replaces); the data hooks are spies, so every read the page
// makes is on the record; the cards are prop-capturing stubs (their own files test them,
// components/dashboard/__tests__/public-scope-cards.test.tsx renders the real ones).
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest'
import { render, act, screen, fireEvent, within } from '@testing-library/react'
import React from 'react'
import type { DashboardData } from '@/lib/api/stats'
import type { SiteScope } from '@/lib/scope/SiteScope'
import { SiteScopeProvider, memberScope, SITE_PAGES } from '@/lib/scope/SiteScope'
import { SHARE_FIXED_RANGES_REASON } from '@/lib/view/view'
import { serializeFilters } from '@/lib/filters'

// ─── The seams ───────────────────────────────────────────────────────────────────
let mockSearchParams = new URLSearchParams()
const mockReplace = vi.fn()
// Today's frame, which a share link of a site its team never arranged still draws: the widgets are off here, and
// components/dashboard/widgets tests them.
vi.mock('@/components/dashboard/widgets/store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/dashboard/widgets/store')>()),
  useDashboardWidgets: () => ({ on: false, ready: true, layout: [], canCustomize: false, done: async () => {}, readError: null }),
}))
vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'site-1' }),
  usePathname: () => '/scope-under-test',
  useRouter: () => ({ replace: mockReplace, push: vi.fn() }),
  useSearchParams: () => mockSearchParams,
}))

const h = vi.hoisted(() => ({
  useSite: vi.fn(),
  useDataWindow: vi.fn(),
  useDashboard: vi.fn(),
  useRealtime: vi.fn(),
  useStats: vi.fn(),
  useDailyStats: vi.fn(),
  useInstallStatus: vi.fn(),
  useRealtimeSync: vi.fn(),
  postEmbedReady: vi.fn(),
  mutateLive: vi.fn(),
  captured: {} as Record<string, Record<string, unknown>>,
}))

vi.mock('@/lib/swr/dashboard', async (importOriginal) => ({
  // The real isLiveListKey: the page's live-list matcher is under test.
  ...(await importOriginal<typeof import('@/lib/swr/dashboard')>()),
  useSite: (...a: unknown[]) => h.useSite(...a),
  useDataWindow: (...a: unknown[]) => h.useDataWindow(...a),
  // The surface reads the window with its failure bit (first-visit.tsx); the same stand-in answers both.
  useDataWindowRead: (...a: unknown[]) => ({ window: h.useDataWindow(...a), failed: false, refresh: () => Promise.resolve(undefined) }),
  useDashboard: (...a: unknown[]) => h.useDashboard(...a),
  useRealtime: (...a: unknown[]) => h.useRealtime(...a),
  useStats: (...a: unknown[]) => h.useStats(...a),
  useDailyStats: (...a: unknown[]) => h.useDailyStats(...a),
  // The empty blocks' facts read the install status (the banner's own entry): nothing to fetch here.
  useInstallStatus: (...a: unknown[]) => h.useInstallStatus(...a),
}))
vi.mock('swr', async (importOriginal) => ({
  ...(await importOriginal<typeof import('swr')>()),
  useSWRConfig: () => ({ mutate: h.mutateLive }),
}))
vi.mock('@/lib/hooks/useRealtimeSync', () => ({ useRealtimeSync: (...a: unknown[]) => h.useRealtimeSync(...a) }))
// The dashboard as it is drawn whenever the setup does not stand in its place: a site with visits, and a never-visited
// site once its member has pressed "Show the dashboard" (useDashboardSetup's done). Since the setup flow is released
// (lib/features.ts, RELEASED_FLAGS) a never-visited site would draw the setup here instead; its own rule is tested with
// it (components/setup-flow/__tests__/DashboardSetup.test.tsx).
vi.mock('@/components/setup-flow/DashboardSetup', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/setup-flow/DashboardSetup')>()),
  useDashboardSetup: () => ({ show: false, done: () => {}, leaving: false }),
}))
vi.mock('@/lib/scope/embed', () => ({ postEmbedReady: () => h.postEmbedReady() }))
vi.mock('@ciphera-net/facet', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@ciphera-net/facet')>()),
  toast: { error: vi.fn(), success: vi.fn() },
}))
vi.mock('@/components/skeletons', () => ({
  // Records the props it was handed: the whole skeleton takes none, and the cards' part alone takes `cardsOnly` (under
  // the real toolbar, while the server prepares the range).
  DashboardSkeleton: (props: Record<string, unknown>) => <div data-testid="skeleton" data-props={Object.keys(props).join(',')} />,
  useMinimumLoading: (v: boolean) => v,
  useSkeletonFade: () => '',
}))

// Cards and controls: stubs that record the props the page hands them.
vi.mock('@/components/dashboard/CommandDeck', () => ({
  default: (p: Record<string, unknown>) => { h.captured.CommandDeck = p; return <div data-testid="deck" /> },
}))
vi.mock('@/components/dashboard/Sources', () => ({
  default: (p: Record<string, unknown>) => { h.captured.Sources = p; return <div data-testid="card-sources" /> },
}))
vi.mock('@/components/dashboard/Locations', () => ({
  default: (p: Record<string, unknown>) => { h.captured.Audience = p; return <div data-testid="card-audience" /> },
}))
vi.mock('@/components/dashboard/TechSpecs', () => ({
  default: (p: Record<string, unknown>) => { h.captured.TechSpecs = p; return <div data-testid="card-techspecs" /> },
}))
vi.mock('@/components/dashboard/ContentStats', () => ({
  default: (p: Record<string, unknown>) => { h.captured.ContentStats = p; return <div data-testid="card-content-stats" /> },
}))
vi.mock('@/components/dashboard/ContentSignals', () => ({
  default: (p: Record<string, unknown>) => { h.captured.ContentSignals = p; return <div data-testid="card-content-signals" /> },
}))
// The frame's bottom (what converts, the week, the three tiles): today's heat map is today's arrangement's alone.
vi.mock('@/components/dashboard/DashboardBottom', () => ({
  default: (p: Record<string, unknown>) => { h.captured.DashboardBottom = p; return <div data-testid="dashboard-bottom" /> },
}))
vi.mock('@/components/dashboard/SectionHeader', () => ({
  default: ({ title }: { title: string }) => <h2 data-testid="section">{title}</h2>,
}))
// Today's filter controls: still imported by the surface, never drawn in the frame.
vi.mock('@/components/dashboard/FilterButton', () => ({ default: () => <button data-testid="filter-button" /> }))
vi.mock('@/components/dashboard/FilterPills', () => ({ default: () => <div data-testid="filter-pills" /> }))
vi.mock('@/components/dashboard/filter/FilterBuilder', () => ({ default: () => <div data-testid="filter-builder" /> }))
// The frame's: the Search filter's button and the box of filters on (their own files test what they do).
vi.mock('@/components/dashboard/filter/search/SearchFilter', () => ({
  default: (p: Record<string, unknown>) => { h.captured.SearchFilter = p; return <button data-testid="search-filter" /> },
}))
vi.mock('@/components/dashboard/filter/search/FiltersBox', () => ({
  default: (p: Record<string, unknown>) => { h.captured.FiltersBox = p; return <div data-testid="filters-box" /> },
}))
vi.mock('@/components/dashboard/InstallBanner', () => ({ default: () => <div data-testid="install-banner" /> }))

import DashboardSurface from '@/components/surfaces/DashboardSurface'
import { toast } from '@ciphera-net/facet'

// ─── Fixtures ─────────────────────────────────────────────────────────────────────
const SITE = {
  id: 'site-1',
  user_id: 'u1',
  domain: 'haldencycles.example',
  name: 'Halden Cycles',
  timezone: 'Europe/Oslo',
  is_public: true,
  collect_referrers: true,
  show_referrer_domains: false,
  collect_geo_data: 'city',
  collect_audience_data: true,
  collect_device_info: true,
  collect_screen_resolution: true,
  collect_page_paths: true,
}

const demoScope: SiteScope = { siteId: 'site-1', mode: 'public', basePath: '/demo', pages: SITE_PAGES, demo: true, fidelity: 'full' }
const shareScope: SiteScope = { siteId: 'site-1', mode: 'public', basePath: '/share/site-1', pages: ['dashboard'], demo: false, fidelity: 'scoped' }

type Extra = Partial<DashboardData> & Record<string, unknown>
function payload(range: { start: string; end: string }, extra: Extra = {}): DashboardData {
  return {
    site: SITE,
    date_range: range,
    stats: { pageviews: 1234, visitors: 567, bounce_rate: 40, avg_duration: 30, avg_scroll_depth: 50, avg_visible_duration: 20 },
    realtime_visitors: 4,
    daily_stats: [],
    top_pages: [], entry_pages: [], exit_pages: [], top_referrers: [], channels: [],
    countries: [], cities: [], regions: [], languages: [], timezones: [],
    browsers: [], os: [], devices: [], screen_resolutions: [],
    goal_counts: [],
    campaigns: [{ source: 'newsletter', medium: 'email', campaign: 'spring', term: '', content: '', visitors: 9, pageviews: 12, bounce_rate: null, avg_duration: null }],
    ...extra,
  } as unknown as DashboardData
}

type DashboardCall = { siteId: string; start: string; end: string; interval?: string; filters?: string; period?: string; minutes?: number }
let dashboardCalls: DashboardCall[] = []
let refetchDashboard = vi.fn()
/** What the useDashboard spy answers: data, an error, or still loading. */
let dashboardState: { data?: DashboardData; error?: unknown } = {}

// The deck and two cards are next/dynamic. Their first import takes real I/O time,
// which fake timers and act() cannot wait for: load them once, up front, so every test finds
// them settled after the same two flushes.
beforeAll(async () => {
  await Promise.all([
    import('@/components/dashboard/CommandDeck'),
    import('@/components/dashboard/ContentSignals'),
    import('@/components/dashboard/DashboardBottom'),
  ])
})

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-10-20T12:00:00Z'))
  vi.clearAllMocks()
  mockSearchParams = new URLSearchParams()
  dashboardCalls = []
  h.captured = {}
  refetchDashboard = vi.fn()
  dashboardState = { data: payload({ start: '2026-09-21', end: '2026-10-20' }) }

  h.useSite.mockImplementation(() => ({ data: SITE, error: undefined, mutate: vi.fn() }))
  h.useDataWindow.mockImplementation(() => null)
  h.useRealtime.mockImplementation(() => ({ data: { visitors: 4 } }))
  h.useStats.mockImplementation(() => ({ data: undefined }))
  h.useDailyStats.mockImplementation(() => ({ data: undefined }))
  h.useInstallStatus.mockImplementation(() => ({ data: { install_status: 'active' } }))
  h.useDashboard.mockImplementation((siteId: string, start: string, end: string, interval?: string, filters?: string, period?: string, minutes?: number) => {
    dashboardCalls.push({ siteId, start, end, interval, filters, period, minutes })
    return {
      data: dashboardState.data,
      isLoading: !dashboardState.data && !dashboardState.error,
      error: dashboardState.error,
      mutate: refetchDashboard,
    }
  })
})

afterEach(() => {
  vi.useRealTimers()
})

async function mount(scope: SiteScope) {
  const view = render(
    <SiteScopeProvider scope={scope}>
      <DashboardSurface />
    </SiteScopeProvider>,
  )
  // The deck and two cards are next/dynamic: let them settle.
  await act(async () => {})
  await act(async () => {})
  return view
}
const last = () => dashboardCalls[dashboardCalls.length - 1]
const sectionTitles = () => screen.queryAllByTestId('section').map((n) => n.textContent)
const openSwitcher = () => fireEvent.click(screen.getByRole('button', { name: /^Date range:/ }))

// ═══════════════════════════════════════════════════════════════════════════════
// R159 (b), audit 25-11-2026-dashboard-chart-empty-beside-numbers: the previous period's series is asked once the answer
// it pairs with is in, in THAT answer's bucket; never first in the bucket the page asked for while the answer loads.
describe('the previous period\'s series waits for the answer it pairs with (R159)', () => {
  const prevSeriesCalls = () => h.useDailyStats.mock.calls.filter((c) => c[1] && c[2])

  it('asks nothing while the dashboard answer loads, then only in the answer\'s own bucket', async () => {
    mockSearchParams = new URLSearchParams('period=custom&start=2026-10-12&end=2026-10-14')
    dashboardState = {}
    const view = await mount(memberScope('site-1'))
    expect(prevSeriesCalls()).toEqual([])
    // The server answers in another bucket than the page asked for (it may: "All time" past a year, a young Today).
    const answered = last().interval === 'hour' ? 'day' : 'hour'
    dashboardState = { data: payload({ start: '2026-10-12', end: '2026-10-14' }, { interval: answered }) }
    view.rerender(<SiteScopeProvider scope={memberScope('site-1')}><DashboardSurface /></SiteScopeProvider>)
    await act(async () => {})
    const calls = prevSeriesCalls()
    expect(calls.length).toBeGreaterThan(0)
    expect(calls.every((c) => c[3] === answered)).toBe(true)
    expect([calls[0][1], calls[0][2]]).toEqual(['2026-10-09', '2026-10-11'])
  })
})

describe('the member dashboard is the product, with the member\'s own affordances', () => {
  it('mounts the install banner and the controls a member filters with', async () => {
    await mount(memberScope('site-1'))
    expect(screen.getByTestId('install-banner')).toBeTruthy()
    expect(screen.getByTestId('search-filter')).toBeTruthy()
    expect(screen.getByTestId('filters-box')).toBeTruthy()
    // The frame, and none of today's arrangement: no section title, no filter button or builder, no heat map.
    expect(document.querySelector('[data-dashboard-frame]')).toBeTruthy()
    expect(screen.getByTestId('dashboard-bottom')).toBeTruthy()
    expect(sectionTitles()).toEqual([])
    expect(screen.queryByTestId('filter-button')).toBeNull()
    expect(screen.queryByTestId('filter-builder')).toBeNull()
  })

  it('stays silent to the hero: a member page is never framed by it', async () => {
    await mount(memberScope('site-1'))
    expect(h.postEmbedReady).not.toHaveBeenCalled()
  })

  it('learns of live changes from the realtime socket, never from a timer', async () => {
    mockSearchParams = new URLSearchParams('period=realtime')
    await mount(memberScope('site-1'))
    expect(h.useRealtimeSync).toHaveBeenCalledWith(expect.objectContaining({ enabled: true, siteId: 'site-1' }))
    await act(async () => { vi.advanceTimersByTime(60_000) })
    expect(refetchDashboard).not.toHaveBeenCalled()
    // …and the socket's signal does the one refresh, dashboard and live lists together.
    const { onChanged } = h.useRealtimeSync.mock.calls[0][0] as { onChanged: () => void }
    act(() => onChanged())
    expect(refetchDashboard).toHaveBeenCalledTimes(1)
    expect(h.mutateLive).toHaveBeenCalledTimes(1)
  })
})

// ═══════════════════════════════════════════════════════════════════════════════
describe('the demo (public, full): the whole member dashboard without the member\'s affordances', () => {
  it('shows no install banner, and nothing that leads to Visitors or settings', async () => {
    await mount(demoScope)
    expect(screen.queryByTestId('install-banner')).toBeNull()
    expect(document.querySelector('a[href*="/settings"]')).toBeNull()
    expect(document.querySelector('a[href*="/visitors"]')).toBeNull()
  })

  it('keeps every block a member has, the Pages block\'s Outbound tab and the bottom included', async () => {
    await mount(demoScope)
    expect(document.querySelector('[data-dashboard-frame]')).toBeTruthy()
    expect(sectionTitles()).toEqual([])
    for (const id of ['card-sources', 'card-content-stats', 'card-audience', 'card-techspecs', 'card-content-signals', 'dashboard-bottom']) {
      expect(screen.getByTestId(id), id).toBeTruthy()
    }
    expect(h.captured.ContentStats.outbound).toBeDefined()
    expect(h.captured.DashboardBottom.siteId).toBe('site-1')
  })

  it('filters like a member: the controls are there, the rows filter, a filtered URL is read and sent', async () => {
    const filter = { dimension: 'country', operator: 'is' as const, values: ['NO'] }
    mockSearchParams = new URLSearchParams({ filters: serializeFilters([filter]) })
    await mount(demoScope)
    expect(screen.getByTestId('search-filter')).toBeTruthy()
    expect(screen.getByTestId('filters-box')).toBeTruthy()
    expect(h.captured.FiltersBox.filters).toEqual([expect.objectContaining(filter)])
    expect(typeof h.captured.Sources.onFilter).toBe('function')
    expect(typeof h.captured.ContentStats.onFilter).toBe('function')
    expect(last().filters).toBe(serializeFilters([filter]))
  })

  it('offers the whole menu: a custom range, the arrows, every row served', async () => {
    await mount(demoScope)
    openSwitcher()
    expect((document.querySelector('[data-row="custom"]') as HTMLButtonElement).disabled).toBe(false)
    expect((document.querySelector('[data-row="3m"]') as HTMLButtonElement).disabled).toBe(false)
    expect(screen.getByRole('button', { name: 'Shift range back' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Shift range forward' })).toBeTruthy()
  })

  it('serves the full lists and the drill-downs the demo is served, and asks the site record for its timezone', async () => {
    await mount(demoScope)
    for (const card of ['Sources', 'Audience', 'TechSpecs', 'ContentStats', 'ContentSignals']) {
      expect(h.captured[card].memberFeatures, card).toBe(true)
    }
    // The campaigns read is served to the demo: the card fetches its own rows.
    expect(h.captured.Sources.campaigns).toBeUndefined()
    expect(h.useSite).toHaveBeenCalledWith('site-1')
    expect(h.useDataWindow).toHaveBeenCalledWith('site-1', 'dashboard')
  })

  it('compares with the previous period, as a member does', async () => {
    await mount(demoScope)
    const ranges = h.useStats.mock.calls.filter((c) => c[1] && c[2])
    expect(ranges.length).toBeGreaterThan(0)
  })

  it('opens no realtime socket, even in realtime mode: it refreshes the dashboard and the live lists every 15 s', async () => {
    mockSearchParams = new URLSearchParams('period=realtime')
    await mount(demoScope)
    expect(h.useRealtimeSync).not.toHaveBeenCalled()
    // The live fan-out asks for the live window, not for dates.
    expect(last().minutes).toBe(5)

    await act(async () => { vi.advanceTimersByTime(14_999) })
    expect(refetchDashboard).not.toHaveBeenCalled()
    await act(async () => { vi.advanceTimersByTime(1) })
    expect(refetchDashboard).toHaveBeenCalledTimes(1)
    expect(h.mutateLive).toHaveBeenCalledTimes(1)
    await act(async () => { vi.advanceTimersByTime(15_000) })
    expect(refetchDashboard).toHaveBeenCalledTimes(2)
  })

  it('refreshes every live list of THIS site, whichever way its key was written, and no other site\'s', async () => {
    mockSearchParams = new URLSearchParams('period=realtime')
    await mount(demoScope)
    await act(async () => { vi.advanceTimersByTime(15_000) })
    const matches = h.mutateLive.mock.calls[0][0] as (key: unknown) => boolean
    expect(matches(['fullList', 'countries', 'site-1', '__live__', 5, 100, undefined])).toBe(true)
    expect(matches(['outboundUrls', 'public:site-1', '__live__', 5, undefined])).toBe(true)
    expect(matches(['campaignsList', 'public:site-1', '__live__', 5, 10, undefined])).toBe(true)
    expect(matches(['fullList', 'countries', 'site-2', '__live__', 5, 100, undefined])).toBe(false)
    expect(matches(['dashboard', 'site-1', '__live__'])).toBe(false)
  })

  it('does not poll when it is not live', async () => {
    await mount(demoScope)
    await act(async () => { vi.advanceTimersByTime(120_000) })
    expect(refetchDashboard).not.toHaveBeenCalled()
  })

  it.each([
    ['the demo', demoScope],
    ['a share link', shareScope],
    ['a member\'s page', memberScope('site-1')],
  ])('%s draws the frame\'s skeleton, the one every reader gets', async (_name, scope) => {
    dashboardState = {}
    await mount(scope)
    // One skeleton with no shape to choose: nothing in its markup for a class on <html> to hide.
    expect(screen.getByTestId('skeleton').getAttribute('data-props')).toBe('')
  })

  it('tells the hero its page has drawn, once, when the payload first renders — never on the skeleton, never again', async () => {
    dashboardState = {}
    const view = await mount(demoScope)
    expect(screen.getByTestId('skeleton')).toBeTruthy()
    expect(h.postEmbedReady).not.toHaveBeenCalled()

    dashboardState = { data: payload({ start: '2026-09-21', end: '2026-10-20' }) }
    view.rerender(<SiteScopeProvider scope={demoScope}><DashboardSurface /></SiteScopeProvider>)
    await act(async () => {})
    expect(h.postEmbedReady).toHaveBeenCalledTimes(1)

    // A period change sends the page back through the skeleton and out again.
    dashboardState = {}
    view.rerender(<SiteScopeProvider scope={demoScope}><DashboardSurface /></SiteScopeProvider>)
    await act(async () => {})
    dashboardState = { data: payload({ start: '2026-10-14', end: '2026-10-20' }) }
    view.rerender(<SiteScopeProvider scope={demoScope}><DashboardSurface /></SiteScopeProvider>)
    await act(async () => {})
    expect(h.postEmbedReady).toHaveBeenCalledTimes(1)
  })
})

// ═══════════════════════════════════════════════════════════════════════════════
describe('a share link (public, scoped): the share page\'s rules, inside the surface', () => {
  it('asks only what a share link is served: no site record, no data window', async () => {
    await mount(shareScope)
    expect(h.useSite).not.toHaveBeenCalled()
    expect(h.useDataWindow).not.toHaveBeenCalled()
  })

  it('sends the period token alone: day buckets, no dates, no filters, no live window', async () => {
    await mount(shareScope)
    expect(last()).toEqual({ siteId: 'site-1', start: '', end: '', interval: 'day', filters: undefined, period: '30d', minutes: undefined })
  })

  it('reads ?period= only as one of the four windows, and anything else as 30 days', async () => {
    const cases: Array<[string, string]> = [
      ['period=today', 'today'],
      ['period=yesterday', 'yesterday'],
      ['period=7', '7d'],
      ['period=30', '30d'],
      ['period=3m', '30d'],
      ['period=all', '30d'],
      ['period=1h', '30d'],
      ['period=realtime', '30d'],
      ['period=custom&start=2026-10-01&end=2026-10-05', '30d'],
      ['period=nonsense', '30d'],
    ]
    for (const [query, token] of cases) {
      dashboardCalls = []
      mockSearchParams = new URLSearchParams(query)
      const view = await mount(shareScope)
      expect(last().period, query).toBe(token)
      expect(last().minutes, query).toBeUndefined()
      view.unmount()
    }
  })

  it('asks for day buckets in every window, a single day included', async () => {
    for (const query of ['period=today', 'period=yesterday', 'period=7', 'period=30']) {
      dashboardCalls = []
      mockSearchParams = new URLSearchParams(query)
      const view = await mount(shareScope)
      expect(dashboardCalls.length, query).toBeGreaterThan(0)
      expect(dashboardCalls.every((c) => c.interval === 'day'), query).toBe(true)
      view.unmount()
    }
  })

  it('never reads a filter from the URL, whatever the link carries', async () => {
    mockSearchParams = new URLSearchParams({ filters: serializeFilters([{ dimension: 'country', operator: 'is', values: ['NO'] }]) })
    await mount(shareScope)
    expect(dashboardCalls.every((c) => c.filters === undefined)).toBe(true)
  })

  it('asks for no previous period, whichever window is chosen', async () => {
    for (const query of ['', 'period=today', 'period=7', 'period=yesterday']) {
      h.useStats.mockClear()
      h.useDailyStats.mockClear()
      mockSearchParams = new URLSearchParams(query)
      const view = await mount(shareScope)
      for (const c of [...h.useStats.mock.calls, ...h.useDailyStats.mock.calls]) {
        expect(c[1], query).toBe('')
        expect(c[2], query).toBe('')
      }
      view.unmount()
    }
  })

  it('shows the same menu as every page with only the four fixed windows available, "Custom range…" included in the greyed', async () => {
    await mount(shareScope)
    openSwitcher()
    const all = ['today', 'yesterday', '7', '30', '3m', '12m', 'all', 'month', 'last-month', 'year', 'last-year']
    const enabled = ['today', 'yesterday', '7', '30']
    expect(document.querySelectorAll('[data-row]')).toHaveLength(all.length + 1)
    for (const key of all) {
      const row = document.querySelector(`[data-row="${key}"]`) as HTMLButtonElement
      expect(row, key).toBeTruthy()
      expect(row.disabled, key).toBe(!enabled.includes(key))
      if (!enabled.includes(key)) expect(row.title, key).toBe(SHARE_FIXED_RANGES_REASON)
    }
    const custom = document.querySelector('[data-row="custom"]') as HTMLButtonElement
    expect(custom.disabled).toBe(true)
    expect(custom.title).toBe(SHARE_FIXED_RANGES_REASON)
    expect(screen.getByText(SHARE_FIXED_RANGES_REASON)).toBeTruthy()
  })

  it('has no arrows: nothing here can ask for a window outside the four', async () => {
    await mount(shareScope)
    expect(screen.queryByRole('button', { name: /shift range/i })).toBeNull()
  })

  it('writes a pick to ?period= and never touches the reader\'s view memory', async () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem')
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    await mount(shareScope)
    openSwitcher()
    fireEvent.click(document.querySelector('[data-row="7"]') as HTMLButtonElement)
    expect(mockReplace).toHaveBeenCalledWith('/scope-under-test?period=7', { scroll: false })
    const touched = [...getItem.mock.calls, ...setItem.mock.calls].map((c) => String(c[0]))
    expect(touched).not.toContain('pulse_view')
    expect(touched).not.toContain('pulse_view_range')
    getItem.mockRestore()
    setItem.mockRestore()
  })

  it('renders the orb for display only: the count, no toggle, no way into realtime', async () => {
    await mount(shareScope)
    const orb = document.querySelector('[data-live-orb]')
    expect(orb?.tagName).toBe('SPAN')
    expect(orb?.getAttribute('data-live-orb')).toBe('display')
    expect(orb?.getAttribute('role')).toBe('status')
    expect(orb?.textContent).toContain('4')
    expect(screen.queryByRole('button', { name: /realtime/i })).toBeNull()
    expect(h.useRealtimeSync).not.toHaveBeenCalled()
  })

  it('offers no filter control and hands no card a way to filter', async () => {
    await mount(shareScope)
    for (const id of ['search-filter', 'filters-box', 'filter-button', 'filter-pills', 'filter-builder']) {
      expect(screen.queryByTestId(id), id).toBeNull()
    }
    for (const card of ['Sources', 'Audience', 'TechSpecs', 'ContentStats']) {
      expect(h.captured[card].onFilter, card).toBeUndefined()
      expect(h.captured[card].filters, card).toBeUndefined()
    }
  })

  it('shows no Outbound tab and no bottom, and no member affordance', async () => {
    await mount(shareScope)
    expect(document.querySelector('[data-dashboard-frame]')).toBeTruthy()
    expect(sectionTitles()).toEqual([])
    // The Pages block is drawn, without the Outbound tab: a share link is not served its read.
    expect(screen.getByTestId('card-content-stats')).toBeTruthy()
    expect(h.captured.ContentStats.outbound).toBeUndefined()
    // Nor the bottom's reads (funnels, journeys, hour buckets, search, uptime, performance).
    expect(screen.queryByTestId('dashboard-bottom')).toBeNull()
    expect(screen.queryByTestId('install-banner')).toBeNull()
  })

  it('turns the full lists and drill-downs off, and pages the campaign rows its own payload carries', async () => {
    await mount(shareScope)
    for (const card of ['Sources', 'Audience', 'TechSpecs', 'ContentStats', 'ContentSignals']) {
      expect(h.captured[card].memberFeatures, card).toBe(false)
    }
    expect(h.captured.Sources.campaigns).toEqual(dashboardState.data?.campaigns)
  })

  it('draws the deck without an interval picker and without a comparison', async () => {
    await mount(shareScope)
    expect(h.captured.CommandDeck).not.toHaveProperty('intervalPicker')
    expect(h.captured.CommandDeck.interval).toBe('day')
    expect(h.captured.CommandDeck.prevStats).toBeUndefined()
    expect(h.captured.CommandDeck.prevData).toBeNull()
    expect(h.captured.CommandDeck.identityWindowDays).toBeUndefined()
  })

  it('takes the range from the server\'s echo of the window, not from a clock of its own', async () => {
    dashboardState = { data: payload({ start: '2026-10-14', end: '2026-10-20' }) }
    mockSearchParams = new URLSearchParams('period=7')
    await mount(shareScope)
    expect(h.captured.CommandDeck.dateRange).toEqual({ start: '2026-10-14', end: '2026-10-20' })
    expect(h.captured.Sources.dateRange).toEqual({ start: '2026-10-14', end: '2026-10-20' })
  })

  it('hands the Languages tab the grouped rows beside the per-locale list, and the per-locale list alone from an older backend (PULSE-173)', async () => {
    const range = { start: '2026-09-21', end: '2026-10-20' }
    const groups = [{ language: 'en', pageviews: 283, visitors: 144, bounce_rate: null, avg_duration: null, flag_region: 'US' }]
    dashboardState = { data: payload(range, { languages: [], language_groups: groups }) }
    const grouped = await mount(shareScope)
    expect(h.captured.Audience.languageGroups).toEqual(groups)
    expect(h.captured.Audience.languages).toEqual([])
    grouped.unmount()

    const languages = [
      { language: 'en-US', pageviews: 189, visitors: 110, bounce_rate: null, avg_duration: null },
      { language: 'en-GB', pageviews: 59, visitors: 21, bounce_rate: null, avg_duration: null },
    ]
    dashboardState = { data: payload(range, { languages }) }
    await mount(shareScope)
    expect(h.captured.Audience.languageGroups).toBeUndefined()
    expect(h.captured.Audience.languages).toEqual(languages)
  })

  it('tells the hero when its page has drawn, so the fallback demo can be framed too', async () => {
    await mount(shareScope)
    expect(h.postEmbedReady).toHaveBeenCalledTimes(1)
  })

  it('says a lapsed password plainly and offers no retry that cannot work', async () => {
    dashboardState = { error: Object.assign(new Error('locked'), { status: 401, data: { error: 'password required', is_protected: true } }) }
    await mount(shareScope)
    expect(screen.getByText('This dashboard is password protected')).toBeTruthy()
    expect(screen.getByText('Reload the page and enter the password again.')).toBeTruthy()
    expect(screen.queryByText('Retry')).toBeNull()
  })

  it('stops painting hour-old numbers when a protected share\'s unlock lapses mid-session (SWR keeps the stale payload beside the error)', async () => {
    const view = await mount(shareScope)
    expect(screen.getByTestId('deck')).toBeTruthy()

    dashboardState = {
      data: payload({ start: '2026-09-21', end: '2026-10-20' }),
      error: Object.assign(new Error('locked'), { status: 401, data: { error: 'password required', is_protected: true } }),
    }
    view.rerender(<SiteScopeProvider scope={shareScope}><DashboardSurface /></SiteScopeProvider>)
    await act(async () => {})
    expect(screen.getByText('This dashboard is password protected')).toBeTruthy()
    expect(screen.queryByTestId('deck')).toBeNull()
    expect(screen.queryByTestId('card-sources')).toBeNull()

    // Entered again elsewhere, the next refresh succeeds and the numbers come back.
    dashboardState = { data: payload({ start: '2026-09-21', end: '2026-10-20' }) }
    view.rerender(<SiteScopeProvider scope={shareScope}><DashboardSurface /></SiteScopeProvider>)
    await act(async () => {})
    expect(screen.getByTestId('deck')).toBeTruthy()
    expect(screen.queryByText('This dashboard is password protected')).toBeNull()
  })

  it('keeps showing a member the numbers they have when a refresh fails: only a lapsed share lock replaces them', async () => {
    const view = await mount(memberScope('site-1'))
    dashboardState = {
      data: payload({ start: '2026-09-21', end: '2026-10-20' }),
      error: Object.assign(new Error('locked'), { status: 401, data: { is_protected: true } }),
    }
    view.rerender(<SiteScopeProvider scope={memberScope('site-1')}><DashboardSurface /></SiteScopeProvider>)
    await act(async () => {})
    expect(screen.getByTestId('deck')).toBeTruthy()
    expect(screen.queryByText('This dashboard is password protected')).toBeNull()
  })

  it('does not tell a public reader that "your data is intact"', async () => {
    dashboardState = { error: Object.assign(new Error('boom'), { status: 500 }) }
    await mount(shareScope)
    expect(screen.getByText("Couldn't load the dashboard")).toBeTruthy()
    expect(screen.getByText('The analytics request failed (HTTP 500).')).toBeTruthy()
    expect(screen.getByText('Retry')).toBeTruthy()
    // The toolbar stays, so the reader can choose another window (pulse#893).
    expect(document.querySelector('[data-live-orb]')).toBeTruthy()
  })
})

describe('the member keeps the reassurance on a failed load', () => {
  it('says the data is intact', async () => {
    dashboardState = { error: Object.assign(new Error('boom'), { status: 500 }) }
    await mount(memberScope('site-1'))
    expect(
      screen.getByText('The analytics request failed (HTTP 500). Your data is intact.'),
    ).toBeTruthy()
  })
})

// Ask 35 (owner's ruling 15-12-2026, option C): the card says why in the server's own words (lib/dashboard/failure-card.ts),
// and for a refused range longer than 30 days its button shows the last 30 days, which the server always builds, where
// Retry would only be refused again. A temporary failure keeps Retry.
describe('the error card says why the read failed, and offers a way out that can work', () => {
  const REFUSED = "This view can't be built for this range. Choose a shorter range."
  const BUSY = 'Analytics are temporarily unavailable. Try again in a moment.'
  const refused = () => Object.assign(new Error('Unprocessable Entity'), { status: 422, data: { error: REFUSED } })
  /** A site measured since January 2025: All time is its whole window. */
  const longHistory = () =>
    h.useDataWindow.mockImplementation(() => ({ from: '2025-01-01', through: '2026-10-20', from_reason: 'first_data' }))

  it("shows a member the server's reason for a refused All time and offers the last 30 days instead of Retry", async () => {
    longHistory()
    mockSearchParams = new URLSearchParams('period=all')
    dashboardState = { error: refused() }
    await mount(memberScope('site-1'))
    expect(screen.getByText("Couldn't load the dashboard")).toBeTruthy()
    expect(screen.getByText(`${REFUSED} Your data is intact.`)).toBeTruthy()
    expect(screen.queryByText(/HTTP 422/)).toBeNull()
    expect(screen.queryByText('Retry')).toBeNull()
    // The toolbar's own pick: 30 days is the default view, so it leaves the URL and becomes the remembered view.
    fireEvent.click(screen.getByRole('button', { name: 'Show the last 30 days' }))
    expect(mockReplace).toHaveBeenCalledWith('/scope-under-test', { scroll: false })
    expect(refetchDashboard).not.toHaveBeenCalled()
  })

  it('keeps Retry for a refused range of 30 days or less, which the last 30 days would not narrow', async () => {
    mockSearchParams = new URLSearchParams('period=7')
    dashboardState = { error: refused() }
    await mount(memberScope('site-1'))
    expect(screen.getByText(`${REFUSED} Your data is intact.`)).toBeTruthy()
    expect(screen.queryByText('Show the last 30 days')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(refetchDashboard).toHaveBeenCalledTimes(1)
    expect(mockReplace).not.toHaveBeenCalled()
  })

  it("keeps Retry for a temporary failure, however long the range, with the server's sentence", async () => {
    longHistory()
    mockSearchParams = new URLSearchParams('period=all')
    dashboardState = { error: Object.assign(new Error('Service Unavailable'), { status: 503, data: { error: BUSY } }) }
    await mount(memberScope('site-1'))
    expect(screen.getByText(`${BUSY} Your data is intact.`)).toBeTruthy()
    expect(screen.queryByText('Show the last 30 days')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(refetchDashboard).toHaveBeenCalledTimes(1)
  })

  it('keeps the status line for an answer the server words for a developer, not for the reader', async () => {
    dashboardState = {
      error: Object.assign(new Error('Bad Request'), {
        status: 400,
        data: { error: 'interval=hour supports a maximum range of 31 days (requested 400)' },
      }),
    }
    await mount(memberScope('site-1'))
    expect(screen.getByText('The analytics request failed (HTTP 400). Your data is intact.')).toBeTruthy()
    expect(screen.queryByText(/interval=hour/)).toBeNull()
  })

  it('gives a public reader the same reason, without the reassurance', async () => {
    dashboardState = { error: refused() }
    await mount(shareScope)
    expect(screen.getByText(REFUSED)).toBeTruthy()
    expect(screen.queryByText(/Your data is intact/)).toBeNull()
  })
})

// A new site's longer range in its first minutes: the server answers 503 range_preparing while it prepares it
// (lib/api/rangePreparing.ts). The page keeps its toolbar, says what it waits for, and fills in by itself; after ten
// minutes of those answers for one read it stops asking and says the read failed (lib/swr/dashboard-range-wait.ts).
describe('a range the server is still preparing', () => {
  const preparing = () =>
    Object.assign(new Error('Service unavailable'), {
      status: 503,
      data: { error: 'This range is still being prepared. Try again in a moment.', code: 'range_preparing', retryAfter: 15 },
    })
  const line = () => document.querySelector('[data-range-preparing]')
  const toolbar = () => screen.getByTestId('frame-toolbar')
  const rangeButton = () => within(toolbar()).getByRole('button', { name: /^Date range:/ })
  const rerender = (view: Awaited<ReturnType<typeof mount>>) =>
    view.rerender(<SiteScopeProvider scope={memberScope('site-1')}><DashboardSurface /></SiteScopeProvider>)
  const TEN_MINUTES = 10 * 60 * 1000
  const advance = async (ms: number) => {
    await act(async () => {
      vi.advanceTimersByTime(ms)
    })
  }
  /** Whether a useDashboard call asks anything: a read handed no range has a null key and sends nothing. */
  const asks = (c: DashboardCall) => Boolean(c.period || (c.start && c.end) || c.minutes != null)

  beforeEach(() => {
    // As SWR answers: a read with a null key has no data and no error.
    h.useDashboard.mockImplementation((siteId: string, start: string, end: string, interval?: string, filters?: string, period?: string, minutes?: number) => {
      const call = { siteId, start, end, interval, filters, period, minutes }
      dashboardCalls.push(call)
      if (!asks(call)) return { data: undefined, isLoading: false, error: undefined, mutate: refetchDashboard }
      return {
        data: dashboardState.data,
        isLoading: !dashboardState.data && !dashboardState.error,
        error: dashboardState.error,
        mutate: refetchDashboard,
      }
    })
  })

  it.each([
    ['12m', 'the last 12 months'],
    ['3m', 'the last 3 months'],
    ['all', "all of this site's history"],
    ['30', 'this range'],
  ])('keeps the toolbar, with the line under it and the cards\' skeleton below, for period=%s, and no error card or toast', async (period, words) => {
    mockSearchParams = new URLSearchParams(`period=${period}`)
    dashboardState = { error: preparing() }
    await mount(memberScope('site-1'))
    // The real controls, not their placeholders: the range, the filters, the live count.
    expect(rangeButton()).toBeTruthy()
    expect(within(toolbar()).getByTestId('search-filter')).toBeTruthy()
    expect(within(toolbar()).getByTestId('filters-box')).toBeTruthy()
    expect(toolbar().querySelector('[data-live-orb]')).not.toBeNull()
    expect(line()).toHaveTextContent(`Getting ${words} ready. On a new site this takes about two minutes, and the page fills in by itself.`)
    expect(line()?.getAttribute('role')).toBe('status')
    expect(line()?.querySelector('.bg-brand-orange')).not.toBeNull()
    // The cards' skeleton alone: the whole one would draw its toolbar's placeholders under the real toolbar.
    const skeleton = screen.getByTestId('skeleton')
    expect(skeleton.getAttribute('data-props')).toBe('cardsOnly')
    expect(screen.getAllByTestId('skeleton')).toHaveLength(1)
    // In that order: the toolbar, the line, the skeleton.
    expect(toolbar().compareDocumentPosition(line()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(line()!.compareDocumentPosition(skeleton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.queryByText("Couldn't load the dashboard")).toBeNull()
    expect(screen.queryByText('Retry')).toBeNull()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('lets another range be picked while it waits: the picker writes it, and the page reads the new range', async () => {
    mockSearchParams = new URLSearchParams('period=12m')
    dashboardState = { error: preparing() }
    const view = await mount(memberScope('site-1'))
    fireEvent.click(rangeButton())
    fireEvent.click(document.querySelector('[data-row="7"]') as HTMLButtonElement)
    expect(mockReplace).toHaveBeenCalledWith('/scope-under-test?period=7', { scroll: false })
    // The address moves, and the new range answers.
    mockSearchParams = new URLSearchParams('period=7')
    dashboardState = { data: payload({ start: '2026-10-14', end: '2026-10-20' }) }
    rerender(view)
    await act(async () => {})
    expect(last().period).toBe('7d')
    expect(screen.getByTestId('deck')).toBeTruthy()
    expect(line()).toBeNull()
  })

  it('fills in when the data arrives, and the line goes', async () => {
    mockSearchParams = new URLSearchParams('period=12m')
    dashboardState = { error: preparing() }
    const view = await mount(memberScope('site-1'))
    expect(line()).not.toBeNull()
    dashboardState = { data: payload({ start: '2025-10-21', end: '2026-10-20' }) }
    rerender(view)
    await act(async () => {})
    expect(screen.getByTestId('deck')).toBeTruthy()
    expect(line()).toBeNull()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('keeps the line while the read is asked again, and says a different failure as one', async () => {
    mockSearchParams = new URLSearchParams('period=12m')
    dashboardState = { error: preparing() }
    const view = await mount(memberScope('site-1'))
    // SWR keeps the error beside a retry in flight: the page is loading and still says why.
    h.useDashboard.mockImplementation(() => ({ data: undefined, isLoading: true, error: preparing(), mutate: refetchDashboard }))
    rerender(view)
    await act(async () => {})
    expect(line()).not.toBeNull()
    h.useDashboard.mockImplementation(() => ({ data: undefined, isLoading: false, error: Object.assign(new Error('boom'), { status: 500 }), mutate: refetchDashboard }))
    rerender(view)
    await act(async () => {})
    expect(line()).toBeNull()
    expect(screen.getByText("Couldn't load the dashboard")).toBeTruthy()
    expect(toast.error).toHaveBeenCalledWith('Failed to load dashboard analytics')
  })

  // The last 12 months is read by its dates, All time by its period token: the page stops asking either way.
  it.each([['12m'], ['all']])('stops after ten minutes of those answers (period=%s): it asks no more, and says the read failed with Retry, under the toolbar', async (period) => {
    mockSearchParams = new URLSearchParams(`period=${period}`)
    dashboardState = { error: preparing() }
    await mount(memberScope('site-1'))
    expect(asks(last())).toBe(true)
    expect(period === 'all' ? last().period : last().start).toBeTruthy()
    await advance(TEN_MINUTES - 1)
    expect(line()).not.toBeNull()
    expect(asks(last())).toBe(true)
    expect(screen.queryByText("Couldn't load the dashboard")).toBeNull()

    await advance(1)
    expect(line()).toBeNull()
    expect(screen.queryByTestId('skeleton')).toBeNull()
    // The error card for that read, in the server's own words (ask 35), and the toolbar, so another range is one pick
    // away.
    expect(screen.getByText("Couldn't load the dashboard")).toBeTruthy()
    expect(screen.getByText('This range is still being prepared. Try again in a moment. Your data is intact.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy()
    expect(rangeButton()).toBeTruthy()
    expect(toolbar().compareDocumentPosition(screen.getByText("Couldn't load the dashboard")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // It asks no more: the read is handed no range, so its key is null and nothing is sent.
    expect(asks(last())).toBe(false)
    const calls = dashboardCalls.length
    await advance(TEN_MINUTES)
    expect(dashboardCalls.slice(calls).every((c) => !asks(c))).toBe(true)
    expect(screen.getByText("Couldn't load the dashboard")).toBeTruthy()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('starts over on Retry: it asks again, says what it waits for, and waits another ten minutes', async () => {
    mockSearchParams = new URLSearchParams('period=12m')
    dashboardState = { error: preparing() }
    await mount(memberScope('site-1'))
    const first = last()
    await advance(TEN_MINUTES)
    expect(screen.getByText("Couldn't load the dashboard")).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await act(async () => {})
    expect(last()).toEqual(first)
    expect(line()).toHaveTextContent('Getting the last 12 months ready.')
    expect(screen.queryByText("Couldn't load the dashboard")).toBeNull()
    await advance(TEN_MINUTES - 1)
    expect(line()).not.toBeNull()
    await advance(1)
    expect(screen.getByText("Couldn't load the dashboard")).toBeTruthy()
    expect(asks(last())).toBe(false)
  })

  it('starts over on another range, and on coming back to the one it stopped on', async () => {
    mockSearchParams = new URLSearchParams('period=12m')
    dashboardState = { error: preparing() }
    const view = await mount(memberScope('site-1'))
    await advance(TEN_MINUTES)
    expect(screen.getByText("Couldn't load the dashboard")).toBeTruthy()

    mockSearchParams = new URLSearchParams('period=3m')
    rerender(view)
    await act(async () => {})
    expect(asks(last())).toBe(true)
    expect(line()).toHaveTextContent('Getting the last 3 months ready.')
    expect(screen.queryByText("Couldn't load the dashboard")).toBeNull()

    mockSearchParams = new URLSearchParams('period=12m')
    rerender(view)
    await act(async () => {})
    expect(asks(last())).toBe(true)
    expect(line()).toHaveTextContent('Getting the last 12 months ready.')
    expect(screen.queryByText("Couldn't load the dashboard")).toBeNull()
  })

  it('counts answers in a row only: another answer in between starts the ten minutes again', async () => {
    mockSearchParams = new URLSearchParams('period=12m')
    dashboardState = { error: preparing() }
    const view = await mount(memberScope('site-1'))
    await advance(6 * 60 * 1000)
    // Another answer: a failure, stated as one.
    dashboardState = { error: Object.assign(new Error('boom'), { status: 500 }) }
    rerender(view)
    await act(async () => {})
    expect(screen.getByText('The analytics request failed (HTTP 500). Your data is intact.')).toBeTruthy()
    // Then the range is being prepared again: ten minutes from here, not from the first answer.
    dashboardState = { error: preparing() }
    rerender(view)
    await act(async () => {})
    await advance(6 * 60 * 1000)
    expect(line()).not.toBeNull()
    expect(screen.queryByText("Couldn't load the dashboard")).toBeNull()
    await advance(4 * 60 * 1000)
    expect(screen.getByText('This range is still being prepared. Try again in a moment. Your data is intact.')).toBeTruthy()
  })
})
