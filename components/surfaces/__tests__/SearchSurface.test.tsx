import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, waitFor, cleanup } from '@testing-library/react'
import type { ReactNode } from 'react'

// The Search page in its three scopes (PUL-34 Phase 2): a member, the sample site at
// /demo (public, read-only, full fidelity) and a share link on another site (public-scoped,
// which is not served this page). The page is rendered with its real children and its
// real data hooks; only `apiRequest` is replaced, so the reads asserted here are the
// ones that actually leave the app.

let search = new URLSearchParams()
/** Every address the page wrote (router.replace), newest last. */
let replaced: string[] = []
vi.mock('next/navigation', () => ({
  useSearchParams: () => search,
  usePathname: () => '/demo/search',
  useRouter: () => ({ replace: (url: string) => { replaced.push(url) }, push: vi.fn() }),
}))

const mockUseCan = vi.fn<(permission: string) => boolean>(() => true)
vi.mock('@/lib/auth/permissions', () => ({ useCan: (permission: string) => mockUseCan(permission) }))

let rec: Recorder
vi.mock('@/lib/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  default: (endpoint: string, options?: RequestInit) => rec.request(endpoint, options),
}))

// Not under test here: the range picker, glossary glyphs, number animation and the chart
// primitives (the instruments' own suites draw those on a real chart).
vi.mock('@/components/ui/DateRangePicker', () => ({ default: () => <div data-testid="range-picker" /> }))
vi.mock('@/components/dashboard/MetricInfoTip', () => ({ TermInfoTip: () => null }))
vi.mock('@/components/ui/UpdatingChip', () => ({ UpdatingChip: () => null }))
vi.mock('@/components/ui/animated-number', () => ({
  AnimatedNumber: ({ value, format }: { value: number; format: (v: number) => string }) => <span>{format(value)}</span>,
}))
vi.mock('@/components/ui/area-chart', async (importOriginal) => ({
  AreaChart: ({ children }: { children?: ReactNode }) => <div data-testid="strip">{children}</div>,
  Area: () => null, Grid: () => null, YAxis: () => null, ChartTooltip: () => null, ChartCrosshair: () => null,
  // The Position strip's frame uses the chart's own round steps (R175).
  niceYDomain: (await importOriginal<typeof import('@/components/ui/area-chart')>()).niceYDomain,
}))
vi.mock('@/components/ui/chart-stack', () => ({
  STRIP_INK: '#b3b1ad',
  STRIP_MARKER: '#b3b1ad',
  ChartStack: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  ChartStackAxis: () => null,
  useChartStack: () => ({
    hoverIndex: null, setHoverIndex: () => {}, innerWidth: 0,
    margin: { top: 0, right: 0, bottom: 0, left: 0 }, xScale: () => 0, resolveIndex: () => null,
  }),
}))

import SearchSurface from '../SearchSurface'
import {
  DEMO, MEMBER, SHARE_LINK, PAGE, QUERY, PUBLIC_SEARCH_ROUTES,
  recorder, renderInScope, searchRoutes, type Recorder,
} from './integrationHarness'

// The source line under the heading, on Google's main view (the bucket row this used, "Search traffic", left with R167).
const MAIN_MARKER = 'Google reports its own days, about two days late.'

beforeEach(() => {
  search = new URLSearchParams()
  replaced = []
  mockUseCan.mockReset().mockReturnValue(true)
  rec = recorder(searchRoutes())
})

afterEach(() => {
  cleanup()
})

describe('Search surface: a member (unchanged)', () => {
  it('reads the member API only, and sends nothing but GETs', async () => {
    renderInScope(<SearchSurface />, MEMBER)
    await screen.findByText(MAIN_MARKER)
    await waitFor(() => expect(rec.routes()).toContain('/gsc/top-queries'))
    expect(rec.prefixes()).toEqual(new Set(['member']))
    expect(rec.writes()).toEqual([])
  })

  it('shows a failed sync with the provider text and the way to fix it', async () => {
    rec = recorder(searchRoutes({
      '/integrations/gsc/status': { connected: true, status: 'error', error_message: 'token revoked' },
    }))
    renderInScope(<SearchSurface />, MEMBER)
    expect(await screen.findByText(/Sync failed — token revoked/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Fix in Settings' })).toHaveAttribute('href', '/settings/site/integrations')
  })

  it('offers to connect Search Console, when it is not connected and the member may', async () => {
    rec = recorder(searchRoutes({
      '/integrations/gsc/status': { connected: false },
      '/integrations/bing/status': { connected: false },
    }))
    renderInScope(<SearchSurface />, MEMBER)
    expect(await screen.findByRole('heading', { name: 'Connect Google Search Console' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Connect in Settings' })).toHaveAttribute('href', '/settings/site/integrations')
    expect(mockUseCan).toHaveBeenCalledWith('integrations.manage')
  })

  it('says who can connect it, when the member may not', async () => {
    mockUseCan.mockReturnValue(false)
    rec = recorder(searchRoutes({
      '/integrations/gsc/status': { connected: false },
      '/integrations/bing/status': { connected: false },
    }))
    renderInScope(<SearchSurface />, MEMBER)
    expect(await screen.findByText('An owner or admin can connect it.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Connect in Settings' })).toBeNull()
  })

  it('keeps the reassurance on a failed status check', async () => {
    rec = recorder(searchRoutes({ '/integrations/gsc/status': new Error('down') }))
    renderInScope(<SearchSurface />, MEMBER)
    expect(await screen.findByText(/Your data is intact\./)).toBeInTheDocument()
  })

  it('keeps the reassurance on a view that failed to load', async () => {
    rec = recorder(searchRoutes({ '/gsc/top-queries': new Error('down') }))
    renderInScope(<SearchSurface />, MEMBER)
    expect(await screen.findByText(/Your data is safe\. Only loading it failed\./)).toBeInTheDocument()
  })
})

// The fixes of 03-12-2026 (R165; S-F2 to S-F8 in Pulse/docs/plans/03-12-2026-search-page-overhaul-plan.md).
describe('Search surface: the fixes of 03-12-2026', () => {
  it('opens on Bing when Bing is the only engine connected (S-F2)', async () => {
    rec = recorder(searchRoutes({ '/integrations/gsc/status': { connected: false } }))
    renderInScope(<SearchSurface />, MEMBER)
    expect(await screen.findByText(/Bing shares totals for the whole site/)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Connect Google Search Console' })).toBeNull()
    await waitFor(() => expect(rec.routes()).toEqual(expect.arrayContaining(['/bing/overview', '/bing/daily-totals'])))
  })

  it("keeps Google's figures when the Bing check fails (S-F3)", async () => {
    rec = recorder(searchRoutes({ '/integrations/bing/status': new Error('down') }))
    renderInScope(<SearchSurface />, MEMBER)
    expect(await screen.findByText(MAIN_MARKER)).toBeInTheDocument()
    await waitFor(() => expect(rec.routes()).toContain('/gsc/top-queries'))
    expect(screen.queryByText(/check the search connections/)).toBeNull()
  })

  it('says the check failed when the Bing check fails and Google is not connected (S-F3)', async () => {
    rec = recorder(searchRoutes({ '/integrations/gsc/status': { connected: false }, '/integrations/bing/status': new Error('down') }))
    renderInScope(<SearchSurface />, MEMBER)
    expect(await screen.findByText("Couldn't check the search connections")).toBeInTheDocument()
  })

  it("says Bing's figures failed to load, with a way to try again (S-F4)", async () => {
    search = new URLSearchParams({ engine: 'bing' })
    rec = recorder(searchRoutes({ '/bing/overview': new Error('down') }))
    renderInScope(<SearchSurface />, MEMBER)
    expect(await screen.findByText("Couldn't load Bing data")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /try again|retry/i })).toBeInTheDocument()
  })

  // All four figures are drawn by default, each with its change (R168); Click rate and Position were closed.
  it('moves a count in percent, the click rate in points and the position in places (S-F8), all four by default (R168)', async () => {
    renderInScope(<SearchSurface />, MEMBER)
    await screen.findByText(MAIN_MARKER)
    // 100 to 120 clicks, 2,200 to 2,400 impressions, 4.5% to 5.0%, position 6 to 5.5 (half a place gained).
    expect(await screen.findByText('↑ 20%')).toBeInTheDocument()
    expect(screen.getByText('↑ 9%')).toBeInTheDocument()
    expect(screen.getByText('↑ 0.5pp')).toBeInTheDocument()
    expect(screen.getByText('↑ 0.5')).toHaveClass('text-green-400')
  })

  // Days for every range, as the dashboard draws them (R167): no Daily, Weekly or Monthly control, and an old link's
  // ?g=weekly changes nothing.
  it('draws days with no bucket control, whatever an old link asks (R167)', async () => {
    search = new URLSearchParams({ g: 'weekly' })
    renderInScope(<SearchSurface />, MEMBER)
    await screen.findByText(MAIN_MARKER)
    expect(screen.queryByRole('radiogroup', { name: /granularity/i })).toBeNull()
    expect(screen.queryByText('Weekly')).toBeNull()
    expect(screen.queryByText('Monthly')).toBeNull()
  })

  // Could gain at this site's click rate in the top three places (R170), the position a plain number (R169), and the
  // list pages like every other (R116).
  it('lists opportunities with Could gain, the rate it uses, plain positions and a pager (R169, R170)', async () => {
    const many = Array.from({ length: 25 }, (_, i) => ({
      query: `search ${i}`, clicks: 1, impressions: 400 - i, position: 9.4, could_gain: 99 - i,
    }))
    rec = recorder(searchRoutes({
      '/gsc/opportunities': { opportunities: many, total: 40, top_click_rate: 0.251 },
    }))
    search = new URLSearchParams({ view: 'opportunities', p: '1' })
    const { container } = renderInScope(<SearchSurface />, MEMBER)
    expect(await screen.findByText('Could gain')).toBeInTheDocument()
    expect(await screen.findByText(/in the top three places, 25\.1% in this period/)).toBeInTheDocument()
    expect(screen.getByText('99')).toBeInTheDocument()
    // A plain grey number, no chip.
    const pos = screen.getAllByText('9.4')[0]
    expect(pos.className).toContain('text-neutral-400')
    expect(pos.className).not.toMatch(/\bbg-/)
    expect(screen.queryByText('Potential')).toBeNull()
    // The second page is read by its offset, and the pager is there.
    await waitFor(() => expect(rec.reads.some((r) => r.route === '/gsc/opportunities' && r.endpoint.includes('offset=25'))).toBe(true))
    expect(container.querySelector('[aria-label="Pages of opportunities"]')).not.toBeNull()
  })

  it('says why there is no Could gain when the site has too few impressions in the top three places (R170)', async () => {
    rec = recorder(searchRoutes({
      '/gsc/opportunities': { opportunities: [{ query: 'bike lights', clicks: 4, impressions: 300, position: 11.2, could_gain: null }], total: 1, top_click_rate: null },
    }))
    search = new URLSearchParams({ view: 'opportunities' })
    renderInScope(<SearchSurface />, MEMBER)
    expect(await screen.findByText(/needs at least 100 impressions in the top three places/)).toBeInTheDocument()
    expect(screen.getByText('11.2')).toBeInTheDocument()
  })

  it('opens a picked search that is not on the page above the list (S-F6)', async () => {
    search = new URLSearchParams({ expand: 'velo shop' })
    const { container } = renderInScope(<SearchSurface />, MEMBER)
    expect(await screen.findByText('Picked search')).toBeInTheDocument()
    const picked = container.querySelector('[data-search-picked]') as HTMLElement
    expect(picked.textContent).toContain('velo shop')
    await waitFor(() => expect(rec.reads.some((r) => r.route === '/gsc/query-pages' && r.endpoint.includes('velo'))).toBe(true))
  })

  it('says a picked search failed to load, with a way to try again, instead of loading for ever', async () => {
    search = new URLSearchParams({ expand: 'velo shop' })
    rec = recorder(searchRoutes({ '/gsc/query-pages': new Error('down') }))
    renderInScope(<SearchSurface />, MEMBER)
    expect(await screen.findByText("Couldn't load this search")).toBeInTheDocument()
  })

  it('goes to the last page when the address names a page past the end (S-F7)', async () => {
    search = new URLSearchParams({ p: '9' })
    renderInScope(<SearchSurface />, MEMBER)
    await screen.findByText(MAIN_MARKER)
    await waitFor(() => expect(replaced.length).toBeGreaterThan(0))
    expect(replaced[replaced.length - 1]).not.toContain('p=')
  })
})

describe('Search surface: the sample site at /demo (public, full fidelity)', () => {
  it('draws the instrument with no link at all, so none into settings, and asks the member API nothing', async () => {
    const { container } = renderInScope(<SearchSurface />, DEMO)
    await screen.findByText(MAIN_MARKER)
    await waitFor(() => expect(rec.routes()).toContain('/gsc/top-queries'))
    expect(screen.getAllByText('Clicks').length).toBeGreaterThan(0)
    expect(container.querySelectorAll('a[href]')).toHaveLength(0)
    expect(mockUseCan).not.toHaveBeenCalled()
    expect(rec.routes()).not.toContain('/permissions')
    expect(rec.writes()).toEqual([])
  })

  it('says a sync failed, without the provider text or a link to fix it', async () => {
    rec = recorder(searchRoutes({
      '/integrations/gsc/status': { connected: true, status: 'error', error_message: 'token revoked' },
    }))
    const { container } = renderInScope(<SearchSurface />, DEMO)
    expect(await screen.findByText('Sync failed')).toBeInTheDocument()
    expect(screen.queryByText(/token revoked/)).toBeNull()
    expect(screen.queryByText('Fix in Settings')).toBeNull()
    expect(container.querySelectorAll('a[href]')).toHaveLength(0)
  })

  it('says Search Console is not connected, with nothing to click', async () => {
    rec = recorder(searchRoutes({
      '/integrations/gsc/status': { connected: false },
      '/integrations/bing/status': { connected: false },
    }))
    const { container } = renderInScope(<SearchSurface />, DEMO)
    expect(await screen.findByRole('heading', { name: 'Search Console is not connected' })).toBeInTheDocument()
    expect(screen.getByText('Nothing to show yet.')).toBeInTheDocument()
    expect(screen.queryByText(/Connect/)).toBeNull()
    expect(container.querySelectorAll('a[href], button')).toHaveLength(0)
    expect(mockUseCan).not.toHaveBeenCalled()
  })

  it('words a failed status check for a visitor, who has no data of their own to be reassured about', async () => {
    rec = recorder(searchRoutes({ '/integrations/gsc/status': new Error('down') }))
    renderInScope(<SearchSurface />, DEMO)
    expect(await screen.findByText('Pulse could not check the search connections.')).toBeInTheDocument()
    expect(screen.queryByText(/Your data/)).toBeNull()
  })

  it('words a view that failed to load for a visitor too', async () => {
    rec = recorder(searchRoutes({ '/gsc/top-queries': new Error('down') }))
    renderInScope(<SearchSurface />, DEMO)
    expect(await screen.findByText('The Search Console request failed for this period.')).toBeInTheDocument()
    expect(screen.queryByText(/Your data/)).toBeNull()
  })

  it('reads only the routes the sample site is served, in every view the page has', async () => {
    // Every view the page can show, each by its URL. One recorder across them all, so the
    // union of what the page reads is compared with the backend's list in BOTH directions:
    // a route outside the list fails it, and so does a list that has gone stale.
    const views: { params: Record<string, string>; reads: string[] }[] = [
      { params: {}, reads: ['/gsc/overview', '/gsc/daily-totals', '/gsc/top-queries', '/gsc/new-queries'] },
      { params: { view: 'queries', expand: QUERY }, reads: ['/gsc/query-pages', '/gsc/query-trend'] },
      { params: { view: 'pages' }, reads: ['/gsc/top-pages'] },
      { params: { view: 'pages', expand: PAGE }, reads: ['/gsc/page-queries'] },
      { params: { view: 'countries' }, reads: ['/gsc/top-countries'] },
      { params: { view: 'devices' }, reads: ['/gsc/top-devices'] },
      { params: { view: 'days' }, reads: ['/gsc/daily-totals'] },
      { params: { view: 'opportunities' }, reads: ['/gsc/opportunities'] },
      { params: { engine: 'bing' }, reads: ['/bing/overview', '/bing/daily-totals'] },
    ]
    for (const view of views) {
      search = new URLSearchParams(view.params)
      renderInScope(<SearchSurface />, DEMO)
      await waitFor(() => expect(rec.routes()).toEqual(expect.arrayContaining(view.reads)))
      cleanup()
    }
    expect(rec.routes()).toEqual([...PUBLIC_SEARCH_ROUTES].sort())
    expect(rec.writes()).toEqual([])
    // One API surface for the whole page: a data hook still reading the member routes
    // beside the others would show up here as a second prefix.
    expect(rec.prefixes().size).toBe(1)
  })

  it('shows Bing from its overview and its daily totals', async () => {
    search = new URLSearchParams({ engine: 'bing' })
    renderInScope(<SearchSurface />, DEMO)
    expect(await screen.findByText(/Bing shares totals for the whole site/)).toBeInTheDocument()
    await waitFor(() => expect(rec.routes()).toEqual(expect.arrayContaining(['/bing/overview', '/bing/daily-totals'])))
    // Bing's rail: three metrics, no position.
    expect(screen.getByText('Clicks')).toBeInTheDocument()
    expect(screen.queryByText('Position')).toBeNull()
  })
})

describe('Search surface: a share link on another site (public-scoped)', () => {
  it('says the page is not shared, and reads nothing', async () => {
    const { container } = renderInScope(<SearchSurface />, SHARE_LINK)
    expect(await screen.findByRole('heading', { name: "This page isn't shared." })).toBeInTheDocument()
    // The shell's one state for a page this scope does not show: no control, one way back to what IS shared.
    expect(container.querySelectorAll('button')).toHaveLength(0)
    expect([...container.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'))).toEqual([SHARE_LINK.basePath])
    // Let anything that would have fired fire.
    await new Promise((r) => setTimeout(r, 100))
    expect(rec.reads).toEqual([])
    expect(mockUseCan).not.toHaveBeenCalled()
  })
})
