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
  DEMO, MEMBER, SHARE_LINK,
  recorder, renderInScope, searchRoutes, type Recorder,
} from './integrationHarness'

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
  // Days for every range, as the dashboard draws them (R167): no Daily, Weekly or Monthly control, and an old link's
  // ?g=weekly changes nothing.
  // Could gain at this site's click rate in the top three places (R170), the position a plain number (R169), and the
  // list pages like every other (R116).
})

describe('Search surface: the sample site at /demo (public, full fidelity)', () => {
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
