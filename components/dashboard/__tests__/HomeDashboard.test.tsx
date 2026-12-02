import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { SWRConfig, useSWRConfig } from 'swr'
import { useState, type ReactNode } from 'react'

// Every render gets its OWN SWR cache (a fresh Map provider): the module-level
// default cache would otherwise carry a site list or a deleted list from one
// test's final state into the next test's initial render, serving stale data
// instead of calling the (per-test) mocked fetcher.
function withFreshCache(children: ReactNode) {
  return <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>
}

// --- Mocks ---------------------------------------------------------------

const push = vi.fn()
const replace = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace }),
}))

// The entry redirect's decision, set per test (null: the session has entered, or nothing is remembered).
const lastSite = vi.hoisted(() => ({ target: null as string | null }))
vi.mock('@/lib/last-site', () => ({
  getLastSiteId: () => null,
  markSessionEntered: () => true,
  entryRedirectTarget: () => lastSite.target,
}))

const listSites = vi.fn()
const listDeletedSites = vi.fn()
const restoreSite = vi.fn().mockResolvedValue(undefined)
const deleteSite = vi.fn().mockResolvedValue(undefined)
const permanentDeleteSite = vi.fn().mockResolvedValue(undefined)
// Real lib/swr/sites.tsx and lib/hold/pending.ts run underneath (PUL-28): only
// the API layer is stubbed, so pending-key hiding and the SWR revalidation
// this page's own change relies on are genuinely exercised.
vi.mock('@/lib/api/sites', () => ({
  listSites: (...a: unknown[]) => listSites(...a),
  getSitesOverview: vi.fn().mockResolvedValue([]),
  listDeletedSites: (...a: unknown[]) => listDeletedSites(...a),
  restoreSite: (...a: unknown[]) => restoreSite(...a),
  deleteSite: (...a: unknown[]) => deleteSite(...a),
  permanentDeleteSite: (...a: unknown[]) => permanentDeleteSite(...a),
}))

// The plan and the header's count are HomeDashboard.team-switch.test.tsx's (the real header and hooks run there).
vi.mock('@/lib/swr/dashboard', () => ({
  useSubscription: () => ({ data: { plan_id: 'free' }, error: undefined }),
}))

vi.mock('@/components/sites/FleetHeader', () => ({
  default: () => <div data-testid="fleet-header" />,
}))
vi.mock('@/components/sites/SitesDeck', () => ({
  default: ({ sites }: { sites: Array<{ id: string }> }) => (
    <div data-testid="sites-deck">{sites.map((s) => s.id).join(',')}</div>
  ),
}))

vi.mock('@/lib/auth/permissions', () => ({ useCan: () => true }))
vi.mock('@/lib/plans', () => ({ getSitesLimitForPlan: () => null }))
vi.mock('@/components/skeletons', () => ({
  SitesListSkeleton: () => <div data-testid="skeleton" />,
  useMinimumLoading: (loading: boolean) => loading,
  useSkeletonFade: () => '',
}))

// The hold dialog and the Undo window are facet-hold's own suite (PUL-28).
vi.mock('@ciphera-net/facet-hold', async () =>
  (await import('@/lib/hold/__tests__/facetHoldStandIn')).facetHoldStandIn())

vi.mock('@ciphera-net/facet', () => ({
  cn: (...args: any[]) => args.flat().filter(Boolean).join(' '),
  Button: ({ children, ...props }: any) => <button {...props}>{children}</button>,
  AlertTriangleIcon: () => <svg aria-hidden="true" />,
  Badge: ({ children }: any) => <span>{children}</span>,
  toast: { success: vi.fn(), error: vi.fn() },
  getAuthErrorMessage: (e: Error) => e?.message ?? '',
}))

import HomeDashboard from '../HomeDashboard'
import { beginTeamSwitch } from '@/lib/auth/teamSwitchPending'
import { useSites, useDeletedSites } from '@/lib/swr/sites'
import { toast } from '@ciphera-net/facet'
import { resetDeferred, commitLast, undoLast } from '@/lib/hold/__tests__/facetHoldStandIn'

const activeSite = { id: 's1', name: 'Acme', domain: 'acme.com' }
const scheduled = { id: 's2', name: 'Old Co', domain: 'old.co', deleted_at: '2026-10-07T00:00:00Z' }

beforeEach(() => {
  push.mockClear()
  replace.mockClear()
  lastSite.target = null
  listSites.mockReset().mockResolvedValue([activeSite])
  listDeletedSites.mockReset().mockResolvedValue([scheduled])
  restoreSite.mockClear().mockResolvedValue(undefined)
  deleteSite.mockClear().mockResolvedValue(undefined)
  permanentDeleteSite.mockClear().mockResolvedValue(undefined)
  vi.mocked(toast.success).mockClear()
  vi.mocked(toast.error).mockClear()
  resetDeferred()
})

describe('HomeDashboard, Scheduled for deletion (PUL-28)', () => {
  it('lists a site pending deletion and opens the permanent-only hold dialog from Delete now', async () => {
    render(withFreshCache(<HomeDashboard />))
    await screen.findByText('Old Co')
    fireEvent.click(screen.getByRole('button', { name: 'Delete now' }))
    expect(screen.getByRole('dialog', { name: 'Delete Old Co now?' })).toBeInTheDocument()
    // permanentOnly: no secondary toggle to the soft variant.
    expect(screen.queryByRole('button', { name: 'Delete now, without the 7 days' })).toBeNull()
  })

  it('confirming Delete now hides the row at once and sends nothing until the window runs out', async () => {
    render(withFreshCache(<HomeDashboard />))
    await screen.findByText('Old Co')
    fireEvent.click(screen.getByRole('button', { name: 'Delete now' }))
    fireEvent.click(screen.getByRole('button', { name: 'Hold to delete now' }))

    await waitFor(() => expect(screen.queryByText('Old Co')).toBeNull())
    expect(permanentDeleteSite).not.toHaveBeenCalled()

    await commitLast()
    expect(permanentDeleteSite).toHaveBeenCalledWith('s2', { keepalive: false })
  })

  it('commitLast({ keepalive: true }) passes keepalive through', async () => {
    render(withFreshCache(<HomeDashboard />))
    await screen.findByText('Old Co')
    fireEvent.click(screen.getByRole('button', { name: 'Delete now' }))
    fireEvent.click(screen.getByRole('button', { name: 'Hold to delete now' }))
    await commitLast({ keepalive: true })
    expect(permanentDeleteSite).toHaveBeenCalledWith('s2', { keepalive: true })
  })

  it('Undo restores the row and sends nothing', async () => {
    render(withFreshCache(<HomeDashboard />))
    await screen.findByText('Old Co')
    fireEvent.click(screen.getByRole('button', { name: 'Delete now' }))
    fireEvent.click(screen.getByRole('button', { name: 'Hold to delete now' }))
    await waitFor(() => expect(screen.queryByText('Old Co')).toBeNull())

    undoLast()
    expect(await screen.findByText('Old Co')).toBeInTheDocument()
    expect(permanentDeleteSite).not.toHaveBeenCalled()
  })

  it('a rejected permanent delete restores the row and reports the failure', async () => {
    permanentDeleteSite.mockRejectedValueOnce(new Error('Server error'))
    render(withFreshCache(<HomeDashboard />))
    await screen.findByText('Old Co')
    fireEvent.click(screen.getByRole('button', { name: 'Delete now' }))
    fireEvent.click(screen.getByRole('button', { name: 'Hold to delete now' }))
    await waitFor(() => expect(screen.queryByText('Old Co')).toBeNull())

    await commitLast()
    expect(toast.error).toHaveBeenCalledWith("Couldn't delete Old Co. Try again.")
    expect(await screen.findByText('Old Co')).toBeInTheDocument()
  })

  it('Restore stays one click: no dialog, an immediate request, and a refresh of both lists', async () => {
    listDeletedSites.mockResolvedValueOnce([scheduled]).mockResolvedValueOnce([])
    render(withFreshCache(<HomeDashboard />))
    await screen.findByText('Old Co')
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }))

    await waitFor(() => expect(restoreSite).toHaveBeenCalledWith('s2'))
    expect(toast.success).toHaveBeenCalledWith('Site restored')
    // The refresh re-reads the deleted list; it no longer carries this site.
    await waitFor(() => expect(screen.queryByText('Old Co')).toBeNull())
  })

  it('a soft delete confirmed elsewhere is reachable here: refreshing the SWR keys shows the newly scheduled site', async () => {
    // Two sites, so the page stays (a team with one site and nothing scheduled opens that site instead, R124).
    listSites.mockReset().mockResolvedValue([activeSite, { id: 's3', name: 'Beta', domain: 'beta.io' }])
    // Nothing scheduled yet when the page first loads.
    listDeletedSites.mockResolvedValueOnce([]).mockResolvedValueOnce([scheduled])
    const { useRefreshSiteLists } = await import('@/lib/swr/sites')

    // Stands in for another page's DeleteSiteModal calling useRefreshSiteLists
    // after its own commit (lib/swr/sites.tsx): mounted alongside HomeDashboard,
    // sharing SWR's default cache, exactly as production does inside one
    // SWRProvider with no mounted useDeletedSites() required on its side.
    function Elsewhere() {
      const refresh = useRefreshSiteLists()
      return <button onClick={refresh}>refresh elsewhere</button>
    }

    render(withFreshCache(
      <>
        <Elsewhere />
        <HomeDashboard />
      </>,
    ))
    await waitFor(() => expect(listDeletedSites).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('Old Co')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'refresh elsewhere' }))
    await waitFor(() => expect(screen.getByText('Old Co')).toBeInTheDocument())
  })
})

describe('HomeDashboard, Your Sites (R124, 24-11-2026; every team since 30-11-2026)', () => {
  it('sends a team with one site straight to its dashboard, and never shows the list', async () => {
    listDeletedSites.mockReset().mockResolvedValue([])
    render(withFreshCache(<HomeDashboard />))
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/sites/s1'))
    expect(screen.queryByTestId('sites-deck')).toBeNull()
  })

  it('keeps the page while a site waits to be deleted, with its rows and buttons', async () => {
    render(withFreshCache(<HomeDashboard />))
    await screen.findByTestId('sites-deck')
    expect(replace).not.toHaveBeenCalled()
    expect(screen.getByText('Scheduled for deletion')).toBeInTheDocument()
    expect(screen.getByText('Old Co')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete now' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }))
    await waitFor(() => expect(restoreSite).toHaveBeenCalledWith('s2'))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Site restored'))
  })

  it('shows two sites as cards and sends nobody anywhere', async () => {
    listSites.mockReset().mockResolvedValue([activeSite, { id: 's3', name: 'Beta', domain: 'beta.io' }])
    listDeletedSites.mockReset().mockResolvedValue([])
    render(withFreshCache(<HomeDashboard />))
    expect((await screen.findByTestId('sites-deck')).textContent).toBe('s1,s3')
    expect(replace).not.toHaveBeenCalled()
  })

  it('holds its skeleton until both lists are in, so a one-site team never sees the list flash', async () => {
    // The sites list answers; the deleted list has not yet.
    listDeletedSites.mockReset().mockReturnValue(new Promise(() => {}))
    render(withFreshCache(<HomeDashboard />))
    await waitFor(() => expect(listSites).toHaveBeenCalled())
    expect(screen.getByTestId('skeleton')).toBeInTheDocument()
    expect(screen.queryByTestId('sites-deck')).toBeNull()
    expect(replace).not.toHaveBeenCalled()
  })
})

/** Stands in for AuthProvider.refresh's purge inside a switch: every key cleared, the mounted ones refetched. */
function Purge() {
  const { mutate } = useSWRConfig()
  return <button onClick={() => void mutate(() => true, undefined, { revalidate: true })}>purge</button>
}

/**
 * The menu's path: a site page whose sidebar has read both lists (so they are cached), then Your Sites, opened by the
 * menu before it switches (pulse#1154).
 */
function SitePageThenYourSites() {
  const [home, setHome] = useState(false)
  useSites()
  useDeletedSites()
  return (
    <>
      <button onClick={() => setHome(true)}>your sites</button>
      <Purge />
      {home && <HomeDashboard />}
    </>
  )
}

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)) })

// The signal is module state: every switch a case starts is ended after it, even when an expectation failed first.
const started: Array<() => void> = []
const startSwitch = () => { const end = beginTeamSwitch(); started.push(end); return end }
afterEach(() => { started.splice(0).forEach((end) => end()) })

/** On the site page with both lists read, start the menu's switch and open Your Sites. Returns the switch's end. */
async function switchFromSitePage() {
  render(withFreshCache(<SitePageThenYourSites />))
  await waitFor(() => expect(listDeletedSites).toHaveBeenCalled())
  await settle()
  const end = startSwitch()
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'your sites' })) })
  return end
}

const sitesOfB = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `b${i + 1}`, name: `B ${i + 1}`, domain: `b${i + 1}.io` }))

// 02-12-2026: the account menu passes through this page before it switches (pulse#1154), so the page renders under the
// team being LEFT, its lists still cached. The one-site rule opened that team's only site, the switch landed on it,
// and the reader got "This site is in <team>" with the dashboard's toast (measured on production; audit
// Pulse/docs/audits/01-12-2026-dashboard-error-after-team-switch.md, "02-12"). Each case below fails without the gate.
describe('HomeDashboard while the account menu switches teams (02-12-2026)', () => {
  it('opens no site from the lists of the team being left', async () => {
    listDeletedSites.mockReset().mockResolvedValue([])
    const end = await switchFromSitePage()
    expect(screen.getByTestId('sites-deck').textContent).toBe('s1')
    await settle()
    expect(replace).not.toHaveBeenCalled()

    // Control: the same lists with no switch under way are a one-site team's, sent to its site.
    act(() => end())
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/sites/s1'))
  })

  it('lands on the new team\'s list: the switch clears the old lists before it ends', async () => {
    listDeletedSites.mockReset().mockResolvedValue([])
    const end = await switchFromSitePage()

    listSites.mockReset().mockResolvedValue(sitesOfB(2))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'purge' })) })
    act(() => end())

    await waitFor(() => expect(screen.getByTestId('sites-deck').textContent).toBe('b1,b2'))
    await settle()
    expect(replace).not.toHaveBeenCalled()
  })

  it('a new team with one site still opens it, once its own lists are in', async () => {
    listSites.mockReset().mockResolvedValue([activeSite, { id: 's3', name: 'Beta', domain: 'beta.io' }])
    listDeletedSites.mockReset().mockResolvedValue([])
    const end = await switchFromSitePage()

    listSites.mockReset().mockResolvedValue(sitesOfB(1))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'purge' })) })
    act(() => end())

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/sites/b1'))
    expect(replace).toHaveBeenCalledTimes(1)
  })

  it('makes no entry redirect from the team being left either; it decides once the switch has ended', async () => {
    listSites.mockReset().mockResolvedValue([activeSite, { id: 's3', name: 'Beta', domain: 'beta.io' }])
    listDeletedSites.mockReset().mockResolvedValue([])
    lastSite.target = 's1'
    const end = await switchFromSitePage()
    await settle()
    expect(replace).not.toHaveBeenCalled()

    // Control: decided when the switch ends (in the app the cache is cleared first, so on the new team's list).
    act(() => end())
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/sites/s1'))
  })

  it('opened before any list was read, it holds its skeleton through the switch and then shows the list', async () => {
    listSites.mockReset().mockResolvedValue([activeSite, { id: 's3', name: 'Beta', domain: 'beta.io' }])
    listDeletedSites.mockReset().mockResolvedValue([])
    const end = startSwitch()
    render(withFreshCache(<HomeDashboard />))
    await waitFor(() => expect(listDeletedSites).toHaveBeenCalled())
    await settle()
    expect(screen.getByTestId('skeleton')).toBeInTheDocument()

    // A switch that ends without clearing anything (it failed) must not leave the skeleton behind.
    act(() => end())
    expect((await screen.findByTestId('sites-deck')).textContent).toBe('s1,s3')
    expect(replace).not.toHaveBeenCalled()
  })
})
