import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react'
import { SWRConfig, useSWRConfig } from 'swr'

/**
 * Your Sites' header around a team switch (01-12-2026). The real FleetHeader, the real site-list hooks
 * (lib/swr/sites) and the real plan hook (useSubscription) run; only the API is stubbed. A switch clears every
 * SWR key and refetches the mounted ones (AuthProvider.refresh), and the account menu's switch goes through this
 * page since pulse#1154. Three things went wrong there, each asserted below on what the header SAYS, so the same
 * cases fail against the code before the fix:
 *  - "0/5" (the cap of that day's plan): the sites list was cleared while the previous team's plan stayed;
 *  - after the switch the cap stayed the previous team's: the plan was read once, when the page mounted;
 *  - "4 of 1 sites used": sites that arrived before the plan were counted against the free plan's limit (one site
 *    then, five since 02-12-2026), and a plan that could not be read was counted the same way for good.
 */

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('@/lib/last-site', () => ({
  getLastSiteId: () => null,
  markSessionEntered: () => true,
  entryRedirectTarget: () => null,
}))

const api = vi.hoisted(() => ({ listSites: vi.fn(), getSubscription: vi.fn() }))
vi.mock('@/lib/api/sites', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/sites')>()),
  listSites: (...a: unknown[]) => api.listSites(...a),
  getSitesOverview: vi.fn().mockResolvedValue([]),
  listDeletedSites: vi.fn().mockResolvedValue([]),
}))
vi.mock('@/lib/api/billing', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/billing')>()),
  getSubscription: (...a: unknown[]) => api.getSubscription(...a),
}))
vi.mock('@/lib/auth/context', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth/context')>()),
  useAuth: () => ({ user: { id: 'u' } }),
}))
vi.mock('@/lib/auth/permissions', () => ({ useCan: () => true }))
vi.mock('@/components/sites/SitesDeck', () => ({ default: () => <div data-testid="sites-deck" /> }))
vi.mock('@/components/skeletons', () => ({
  SitesListSkeleton: () => <div data-testid="skeleton" />,
  useMinimumLoading: (loading: boolean) => loading,
  useSkeletonFade: () => '',
}))
vi.mock('@ciphera-net/facet-hold', async () =>
  (await import('@/lib/hold/__tests__/facetHoldStandIn')).facetHoldStandIn())

import HomeDashboard from '../HomeDashboard'

const sitesOf = (team: string, n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `${team}-${i}`, name: `${team} ${i}`, domain: `${team}${i}.example`, organization_id: team }))

/** Stands in for AuthProvider.refresh's purge: every key cleared, the mounted ones refetched. */
function SwitchTeam() {
  const { mutate } = useSWRConfig()
  return <button onClick={() => void mutate(() => true, undefined, { revalidate: true })}>switch team</button>
}

function renderPage() {
  return render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <SwitchTeam />
      <HomeDashboard />
    </SWRConfig>,
  )
}

/** Everything the header row says: the heading, then the control's words and count, if any. */
const header = () => screen.getByRole('heading', { name: 'Your Sites' }).parentElement!.textContent

beforeEach(() => {
  api.listSites.mockReset()
  api.getSubscription.mockReset()
})

describe('Your Sites header around a team switch (01-12-2026)', () => {
  it('a switch on this page shows no count until the new team\'s sites and plan are both in, then the new team\'s cap', async () => {
    api.listSites.mockResolvedValue(sitesOf('a', 3))
    api.getSubscription.mockResolvedValue({ plan_id: 'team' }) // 25 sites
    renderPage()
    await waitFor(() => expect(header()).toBe('Your SitesAdd site3/25'))

    const sitesB = deferred<unknown[]>()
    const planB = deferred<unknown>()
    api.listSites.mockReturnValue(sitesB.promise)
    api.getSubscription.mockReturnValue(planB.promise)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'switch team' }))
    })
    // Both cleared: nothing counted (this read "0/25", the old team's cap).
    expect(header()).toBe('Your Sites')

    await act(async () => {
      sitesB.resolve(sitesOf('b', 2))
    })
    await waitFor(() => expect(screen.getByTestId('sites-deck')).toBeTruthy())
    // The new team's sites, the plan still on its way: still nothing counted (this read "2/25", the old cap).
    expect(header()).toBe('Your Sites')

    await act(async () => {
      planB.resolve({ plan_id: 'free' }) // 5 sites
    })
    await waitFor(() => expect(header()).toBe('Your SitesAdd site2/5'))
  })

  it('sites that arrive before the plan are not counted against the free plan', async () => {
    const plan = deferred<unknown>()
    // Six sites: more than the free plan's five, so counting them against it would offer an upgrade.
    api.listSites.mockResolvedValue(sitesOf('a', 6))
    api.getSubscription.mockReturnValue(plan.promise)
    renderPage()
    await waitFor(() => expect(screen.getByTestId('sites-deck')).toBeTruthy())
    // This read "4 of 1 sites used — upgrade for more" until the plan arrived (the free plan allowed one site then).
    expect(header()).toBe('Your Sites')
    expect(screen.queryByRole('link', { name: /upgrade/ })).toBeNull()

    await act(async () => {
      plan.resolve({ plan_id: 'business' }) // 25 sites
    })
    await waitFor(() => expect(header()).toBe('Your SitesAdd site6/25'))
  })

  it('a plan that cannot be read leaves a plain count, never the free plan\'s cap', async () => {
    api.listSites.mockResolvedValue(sitesOf('a', 4))
    api.getSubscription.mockRejectedValue(Object.assign(new Error('Service unavailable'), { status: 503 }))
    renderPage()
    await waitFor(() => expect(header()).toBe('Your SitesAdd site4 sites'))
    expect(screen.queryByRole('link', { name: /upgrade/ })).toBeNull()
  })
})
