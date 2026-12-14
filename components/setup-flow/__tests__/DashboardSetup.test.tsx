import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { SWRConfig } from 'swr'
import type { ReactNode } from 'react'

// The dashboard with the setup inside (R42; the flow plan, section 7.2): when a site's dashboard shows the setup in
// its place, and what that setup draws from the app's reads. The routes and the check rows are stand-ins that keep the
// props they are given; routes.test and screens.test draw them.
let search = new URLSearchParams()
const replace = vi.fn((to: string) => {
  search = new URLSearchParams(to.split('?')[1] ?? '')
})
const push = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push }),
  useSearchParams: () => search,
  usePathname: () => '/sites/s1',
}))

let flag: boolean | null = true
vi.mock('@/lib/features', () => ({ useFeature: (f: string) => (f === 'setup-flow' ? flag : false) }))
let canEdit = true
// The permission answer is stood in for; the plan step's gate is the real useIsOwner, on the role of `user` below
// (R146), so a test can hand `billing.manage` to an admin, as the server's role answer could, and see the step stay the
// owner's.
let canBilling = false
vi.mock('@/lib/auth/permissions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth/permissions')>()),
  useCan: (p: string) => (p === 'sites.edit' ? canEdit : p === 'billing.manage' ? canBilling : false),
}))
// A signed-in person only where a test of the plan step needs /me; everywhere else nobody, as before.
let user: { id: string; org_id: string; role: string } | null = null
vi.mock('@/lib/auth/context', () => ({ useAuth: () => ({ user }) }))
let meTeam: Record<string, unknown> = { id: 'o1', features: ['setup-flow'] }
vi.mock('@/lib/api/me', () => ({ getMe: () => Promise.resolve({ user_id: 'u1', teams: [meTeam], default_team_id: 'o1' }) }))
vi.mock('@/lib/api/organization', () => ({ completeOnboarding: vi.fn(), completeSetup: vi.fn() }))

let status: { install_status: string } = { install_status: 'never_installed' }
let preview: { screenshot: string } | null = null
const siteMutate = vi.fn()
const previewMutate = vi.fn()
// The team's plan: unknown (still on its way) until a test says otherwise.
let subscription: { subscription_status: string } | undefined
// The dashboard's data window (R295): a day of history once the first visit is stored. `stored = false` stands for the
// seconds between the first visit's stamp, which turns the status active, and the stored visit.
let stored = true
const windowRefresh = vi.fn()
vi.mock('@/lib/swr/dashboard', () => ({
  useInstallStatus: () => ({ data: status, mutate: vi.fn() }),
  useDataWindowRead: () => ({
    window: status.install_status === 'active' && stored ? { from: '2026-12-12', through: '2026-12-12', from_reason: 'first_data' } : null,
    failed: false,
    refresh: windowRefresh,
  }),
  usePagePreview: () => ({ data: preview, mutate: previewMutate }),
  useSite: () => ({ data: undefined, mutate: siteMutate }),
  useSubscription: () => ({ data: subscription }),
}))
vi.mock('@/lib/swr/install-check', () => ({ useInstallCheck: () => ({ check: undefined }) }))
vi.mock('@/lib/swr/sites', () => ({ useSitesCache: () => ({ addSite: vi.fn() }) }))

const getSiteFresh = vi.fn()
vi.mock('@/lib/api/sites', () => ({
  detectFramework: () => Promise.resolve({ framework: null }),
  getSiteFresh: (...a: unknown[]) => getSiteFresh(...a),
  setSiteFramework: () => Promise.resolve({ detected_framework: null }),
  verifySite: () => Promise.resolve(undefined),
}))
const startInstallCheck = vi.fn()
vi.mock('@/lib/api/install-check', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/install-check')>()),
  startInstallCheck: (...a: unknown[]) => startInstallCheck(...a),
}))
vi.mock('@/lib/welcomeAnalytics', () => ({ trackWelcomePlatformPicked: vi.fn() }))
vi.mock('@ciphera-net/facet', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@ciphera-net/facet')>()),
  toast: { success: vi.fn(), error: vi.fn() },
}))
vi.mock('@/components/sites/SiteFavicon', () => ({ SiteFavicon: () => <span data-testid="favicon" /> }))

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let routeProps: any = null
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let seenProps: any = null
vi.mock('../routes', async (importOriginal) => ({
  // The phone tabs are the real classes: the test below holds the switcher to them.
  PHONE_TABS: (await importOriginal<typeof import('../routes')>()).PHONE_TABS,
  RouteBody: (p: { route: string }) => {
    routeProps = p
    return <div data-testid="route-body" data-route={p.route} />
  },
  RouteLabel: ({ route }: { route: string }) => <span>{route}</span>,
  CheckRows: () => <div data-testid="check-rows" />,
  useCheckView: () => null,
  Seen: (p: unknown) => {
    seenProps = p
    return <div data-testid="seen" />
  },
}))

import { DashboardSetup, SetupInPlace, nextVisitPlanStep, setupWantedFor, useDashboardSetup } from '../DashboardSetup'
import { InstallCheckLimitError } from '@/lib/api/install-check'
import type { Site } from '@/lib/api/sites'

const SITE = { id: 's1', domain: 'example.com', name: 'Example', site_key: '0123456789abcdef', detected_framework: 'nextjs' } as unknown as Site
const fresh = ({ children }: { children: ReactNode }) => <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>

beforeEach(() => {
  vi.useFakeTimers()
  search = new URLSearchParams()
  flag = true
  canEdit = true
  status = { install_status: 'never_installed' }
  stored = true
  windowRefresh.mockClear()
  preview = null
  routeProps = null
  seenProps = null
  canBilling = false
  user = null
  subscription = undefined
  meTeam = { id: 'o1', features: ['setup-flow'] }
  for (const f of [replace, push, siteMutate, previewMutate, getSiteFresh, startInstallCheck]) f.mockClear()
  startInstallCheck.mockResolvedValue({ status: 'running' })
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('setupWantedFor', () => {
  it.each([
    [{ member: true, flag: true, neverVisited: true }, true],
    [{ member: true, flag: false, neverVisited: true }, false],
    // A flag on its way, or a failed read of the flags: the page is today's, never a setup that could hide it.
    [{ member: true, flag: null, neverVisited: true }, false],
    [{ member: false, flag: true, neverVisited: true }, false],
    // A site with a visit, or with imported history (a data window): its dashboard.
    [{ member: true, flag: true, neverVisited: false }, false],
  ])('%o: %s', (input, want) => {
    expect(setupWantedFor(input)).toBe(want)
  })
})

describe('useDashboardSetup', () => {
  type P = { member: boolean; neverVisited: boolean; hasSite: boolean }
  const hook = (p: P) => renderHook((q: P) => useDashboardSetup(q), { initialProps: p })

  it('shows the setup for a member, with the beta, before the first visit', () => {
    expect(hook({ member: true, neverVisited: true, hasSite: true }).result.current.show).toBe(true)
  })
  it('never without the site record, and never without the beta', () => {
    expect(hook({ member: true, neverVisited: true, hasSite: false }).result.current.show).toBe(false)
    flag = false
    expect(hook({ member: true, neverVisited: true, hasSite: true }).result.current.show).toBe(false)
  })
  it('stays through the first visit until it is put away, and stays away', () => {
    const { result, rerender } = hook({ member: true, neverVisited: true, hasSite: true })
    rerender({ member: true, neverVisited: false, hasSite: true })
    expect(result.current.show).toBe(true)
    act(() => result.current.done())
    expect(result.current.show).toBe(false)
    rerender({ member: true, neverVisited: true, hasSite: true })
    expect(result.current.show).toBe(false)
  })
  it('is not held for a site that had its visit before the page opened', () => {
    const { result, rerender } = hook({ member: true, neverVisited: false, hasSite: true })
    rerender({ member: true, neverVisited: false, hasSite: true })
    expect(result.current.show).toBe(false)
  })
})

const draw = (onShow = vi.fn()) =>
  render(
    <DashboardSetup site={SITE} onShow={onShow}>
      <div data-testid="the-dashboard" />
    </DashboardSetup>,
    { wrapper: fresh },
  )

describe('DashboardSetup, before the first visit', () => {
  it('says the dashboard starts with the first visit, and draws the steps and the watch, not the page', () => {
    draw()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Your dashboard starts with the first visit')
    expect(document.querySelector('[data-setup-status]')?.textContent).toBe('Waiting for the first visitor')
    expect(screen.getByTestId('route-body')).toBeTruthy()
    expect(document.querySelector('[data-site-watch]')).toBeTruthy()
    expect(screen.queryByTestId('the-dashboard')).toBeNull()
    expect(document.querySelector('[data-show-dashboard]')).toBeNull()
  })
  it('lights the head with the soft tint across its top, and no blur (R100)', () => {
    draw()
    const head = document.querySelector('[data-setup-head]') as HTMLElement
    const tint = head.querySelector(':scope > [data-setup-tint]') as HTMLElement
    expect(tint).toBeTruthy()
    expect(tint.getAttribute('aria-hidden')).not.toBeNull()
    for (const c of ['absolute', 'inset-0', 'bg-gradient-to-b', 'from-brand-orange/[0.07]', 'to-brand-orange/0', 'to-70%']) expect(tint.classList.contains(c), c).toBe(true)
    expect(head.querySelector('[class*="blur-"]')).toBeNull()
  })
  it('starts on "I add it myself" with no question, and keeps another answer in the address', () => {
    draw()
    expect(routeProps.route).toBe('self')
    search = new URLSearchParams('route=assistant')
    draw()
    expect(routeProps.route).toBe('assistant')
  })
  it('looks by itself on arrival, with no question asked first', () => {
    draw()
    act(() => void vi.advanceTimersByTime(0))
    expect(startInstallCheck).toHaveBeenCalledTimes(1)
    expect(startInstallCheck).toHaveBeenCalledWith('s1')
  })
  it('shows the site\'s own page once a capture exists, and its icon and name until then', () => {
    draw()
    expect(document.querySelector('[data-site-picture]')?.getAttribute('data-site-picture')).toBe('none')
    expect(screen.getByText('Example')).toBeTruthy()
    preview = { screenshot: 'data:image/webp;base64,AAAA' }
    draw()
    const img = screen.getByAltText('The home page of example.com') as HTMLImageElement
    expect(img.getAttribute('src')).toBe('data:image/webp;base64,AAAA')
  })
  it('gives an editor "Look now" and the countdown, and someone who may not start a check neither', () => {
    draw()
    act(() => void vi.advanceTimersByTime(0))
    expect(document.querySelector('[data-look-now]')).toBeTruthy()
    expect(document.querySelector('[data-next-look]')).toBeTruthy()
    canEdit = false
    const { container } = draw()
    expect(container.querySelector('[data-look-now]')).toBeNull()
    expect(container.textContent).toContain('Pulse shows the first visit here as soon as it arrives.')
  })
  it('gives the route switcher the setup screen\'s phone tabs, in a head that wraps, never in a scroll box (R120)', async () => {
    const { PHONE_TABS } = await vi.importActual<typeof import('../routes')>('../routes')
    draw()
    const tabs = screen.getByLabelText('Who adds the script')
    for (const c of PHONE_TABS.split(' ')) expect(tabs.classList.contains(c), c).toBe(true)
    const head = tabs.parentElement as HTMLElement
    expect(head.hasAttribute('data-setup-route-head')).toBe(true)
    for (const c of ['flex', 'flex-wrap', 'gap-x-4', 'gap-y-3']) expect(head.classList.contains(c), c).toBe(true)
    const block = document.querySelector('section[data-setup-route]') as HTMLElement
    expect(block.querySelector('.overflow-x-auto, .scrollbar-hide')).toBeNull()
  })
  it('puts the dashboard\'s own copy of the site in step after a change of address', async () => {
    const changed = { ...SITE, domain: 'www.example.com' }
    getSiteFresh.mockResolvedValue(changed)
    draw()
    await act(async () => {
      await seenProps.onAddressChanged('www.example.com')
    })
    expect(getSiteFresh).toHaveBeenCalledWith('s1')
    expect(siteMutate).toHaveBeenCalledWith(changed, { revalidate: false })
    // The server deleted the old address's picture: the panel asks for the new one.
    expect(previewMutate).toHaveBeenCalled()
  })
})

describe('DashboardSetup, at the first visit', () => {
  it('says the first visit is in, draws the page under it, and "Show the dashboard" puts it away', () => {
    status = { install_status: 'active' }
    const onShow = vi.fn()
    draw(onShow)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('The first visit is in')
    expect(document.querySelector('[data-setup-status]')?.textContent).toBe('First visit received')
    expect(screen.getByTestId('the-dashboard')).toBeTruthy()
    expect(screen.queryByTestId('route-body')).toBeNull()
    expect(document.querySelector('[data-site-watch]')).toBeNull()
    fireEvent.click(document.querySelector('[data-show-dashboard]') as HTMLElement)
    expect(onShow).toHaveBeenCalledTimes(1)
  })
  it('looks no more once the first visit is in', () => {
    status = { install_status: 'active' }
    draw()
    act(() => void vi.advanceTimersByTime(5 * 60 * 1000))
    expect(startInstallCheck).not.toHaveBeenCalled()
  })
  // R295: the status turns active at the first visit's stamp, which the server writes before the visit is stored.
  it('says the first visit is in only once the window shows it, and asks for the window again meanwhile', () => {
    status = { install_status: 'active' }
    stored = false
    const view = draw()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Your dashboard starts with the first visit')
    expect(document.querySelector('[data-setup-status]')?.textContent).toBe('Waiting for the first visitor')
    expect(screen.queryByTestId('the-dashboard')).toBeNull()
    act(() => void vi.advanceTimersByTime(3000))
    expect(windowRefresh).toHaveBeenCalledTimes(1)

    // The visit is stored and the window shows it.
    stored = true
    view.rerender(
      <DashboardSetup site={SITE} onShow={vi.fn()}>
        <div data-testid="the-dashboard" />
      </DashboardSetup>,
    )
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('The first visit is in')
    expect(screen.getByTestId('the-dashboard')).toBeTruthy()
    act(() => void vi.advanceTimersByTime(60_000))
    expect(windowRefresh).toHaveBeenCalledTimes(1)
  })
})

// R294: a site starts at most 30 checks an hour. Past it a look is refused with the time to wait: a wait, never a
// failure.
describe('DashboardSetup, past the limit on checks', () => {
  it('keeps the latest look, holds "Look now" and says when a look can start again', async () => {
    startInstallCheck.mockRejectedValue(new InstallCheckLimitError(1441))
    draw()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(startInstallCheck).toHaveBeenCalledTimes(1)
    const watch = document.querySelector('[data-site-watch]') as HTMLElement
    expect(watch.querySelector('[data-check-limit]')?.textContent).toBe('You can check again in 25 minutes.')
    expect((watch.querySelector('[data-look-now]') as HTMLButtonElement).disabled).toBe(true)
    // No failure is said, and no countdown to a look that will not go out.
    expect(watch.textContent).not.toContain("couldn't start")
    expect(watch.querySelector('[data-next-look]')?.textContent).toBe('')
    expect(screen.getByTestId('check-rows')).toBeTruthy()
    fireEvent.click(watch.querySelector('[data-look-now]') as HTMLElement)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3 * 60_000)
    })
    expect(startInstallCheck).toHaveBeenCalledTimes(1)
  })
})

describe('SetupInPlace', () => {
  const page = <div data-testid="the-dashboard" />
  it('is the page when the setup is not shown', () => {
    render(<SetupInPlace setup={{ show: false, done: vi.fn() }} site={SITE}>{page}</SetupInPlace>, { wrapper: fresh })
    expect(screen.getByTestId('the-dashboard')).toBeTruthy()
    expect(document.querySelector('[data-setup-takeover]')).toBeNull()
  })
  it('is the setup when it is shown', () => {
    render(<SetupInPlace setup={{ show: true, done: vi.fn() }} site={SITE}>{page}</SetupInPlace>, { wrapper: fresh })
    expect(document.querySelector('[data-setup-takeover]')).toBeTruthy()
    expect(screen.queryByTestId('the-dashboard')).toBeNull()
  })
  it('is the page while the site record is missing', () => {
    render(<SetupInPlace setup={{ show: true, done: vi.fn() }} site={undefined}>{page}</SetupInPlace>, { wrapper: fresh })
    expect(screen.getByTestId('the-dashboard')).toBeTruthy()
  })
})

// The plan step (R146): the second way in is the dashboard's own setup at the first visit, the third the owner's next
// visit after it. Both lead to the plan sheet, which rises back into this site's dashboard.
describe('the plan step from the dashboard', () => {
  it('at the first visit here, the owner whose step is still to come opens the dashboard by the plan sheet; the page is not interrupted', () => {
    status = { install_status: 'active' }
    user = { id: 'u1', org_id: 'o1', role: 'owner' }
    draw()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('The first visit is in')
    expect(screen.getByTestId('the-dashboard')).toBeTruthy()
    expect(document.querySelector('[data-show-dashboard]')).toBeNull()
    const open = document.querySelector('[data-open-plan]') as HTMLElement
    expect(open.textContent).toBe('Open the dashboard')
    fireEvent.click(open)
    expect(push).toHaveBeenCalledWith('/setup/plan?site=s1')
  })
  it('the owner of a team that pays has chosen already: the setup is put away, as today', () => {
    status = { install_status: 'active' }
    user = { id: 'u1', org_id: 'o1', role: 'owner' }
    subscription = { subscription_status: 'active' }
    draw()
    expect(document.querySelector('[data-open-plan]')).toBeNull()
    expect(document.querySelector('[data-show-dashboard]')?.textContent).toBe('Show the dashboard')
  })
  it.each([
    ['an admin, even with billing.manage', 'admin', true],
    ['a member', 'member', false],
  ])('%s puts the setup away, as today (R146)', (_who, role, billing) => {
    status = { install_status: 'active' }
    user = { id: 'u2', org_id: 'o1', role }
    canBilling = billing
    draw()
    expect(document.querySelector('[data-open-plan]')).toBeNull()
    expect(document.querySelector('[data-show-dashboard]')?.textContent).toBe('Show the dashboard')
  })

  describe('nextVisitPlanStep', () => {
    const base = { member: true, firstVisit: true, setupShown: false, setupDone: false as boolean | null, due: true as boolean | null }
    it('opens the sheet when the server says the step was not passed and it is the owner\'s', () => {
      expect(nextVisitPlanStep(base)).toBe('go')
    })
    it('waits while the step\'s facts are on their way, so the dashboard is not drawn and taken away', () => {
      expect(nextVisitPlanStep({ ...base, due: null })).toBe('wait')
    })
    it('stays for anyone else, before the first visit, while the setup is on the page, once passed, or on a server that cannot say', () => {
      expect(nextVisitPlanStep({ ...base, due: false })).toBe('stay')
      expect(nextVisitPlanStep({ ...base, member: false })).toBe('stay')
      expect(nextVisitPlanStep({ ...base, firstVisit: false })).toBe('stay')
      expect(nextVisitPlanStep({ ...base, setupShown: true })).toBe('stay')
      expect(nextVisitPlanStep({ ...base, setupDone: true })).toBe('stay')
      expect(nextVisitPlanStep({ ...base, setupDone: null })).toBe('stay')
    })
  })

  type P = { member: boolean; neverVisited: boolean; hasSite: boolean; siteId?: string; firstVisit?: boolean }
  const nextVisit: P = { member: true, neverVisited: false, hasSite: true, siteId: 's1', firstVisit: true }
  const hook = (p: P) => renderHook((q: P) => useDashboardSetup(q), { initialProps: p, wrapper: fresh })

  it('on the owner\'s next visit, the page gives way to the plan sheet, which leads back to it', async () => {
    vi.useRealTimers()
    user = { id: 'u1', org_id: 'o1', role: 'owner' }
    canBilling = true
    meTeam = { id: 'o1', features: ['setup-flow'], setup_completed_at: null }
    const { result } = hook(nextVisit)
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/setup/plan?site=s1'))
    expect(result.current.leaving).toBe(true)
  })
  it('never once the server says the step was passed, nor on a server that does not publish it', async () => {
    vi.useRealTimers()
    user = { id: 'u1', org_id: 'o1', role: 'owner' }
    canBilling = true
    meTeam = { id: 'o1', features: ['setup-flow'], setup_completed_at: '2026-12-07T09:00:00Z' }
    const passed = hook(nextVisit)
    await act(async () => new Promise((r) => setTimeout(r, 30)))
    expect(passed.result.current.leaving).toBe(false)
    meTeam = { id: 'o1', features: ['setup-flow'] }
    const unknown = hook(nextVisit)
    await act(async () => new Promise((r) => setTimeout(r, 30)))
    expect(unknown.result.current.leaving).toBe(false)
    expect(replace).not.toHaveBeenCalled()
  })
  it('never for a team that pays, even when the server has not recorded the step', async () => {
    vi.useRealTimers()
    user = { id: 'u1', org_id: 'o1', role: 'owner' }
    subscription = { subscription_status: 'active' }
    meTeam = { id: 'o1', features: ['setup-flow'], setup_completed_at: null }
    const { result } = hook(nextVisit)
    await act(async () => new Promise((r) => setTimeout(r, 30)))
    expect(result.current.leaving).toBe(false)
    expect(replace).not.toHaveBeenCalled()
  })
  it.each([
    ['an admin, even with billing.manage', 'admin', true],
    ['a member', 'member', false],
  ])('never for %s (R146)', async (_who, role, billing) => {
    vi.useRealTimers()
    user = { id: 'u2', org_id: 'o1', role }
    canBilling = billing
    meTeam = { id: 'o1', features: ['setup-flow'], setup_completed_at: null }
    const { result } = hook(nextVisit)
    await act(async () => new Promise((r) => setTimeout(r, 30)))
    expect(result.current.leaving).toBe(false)
    expect(replace).not.toHaveBeenCalled()
  })
  it('draws nothing of the page while it gives way', () => {
    render(<SetupInPlace setup={{ show: false, done: vi.fn(), leaving: true }} site={SITE}><div data-testid="the-dashboard" /></SetupInPlace>, { wrapper: fresh })
    expect(screen.queryByTestId('the-dashboard')).toBeNull()
    expect(document.querySelector('[data-setup-takeover]')).toBeNull()
  })
})
