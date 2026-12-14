import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, waitFor } from '@testing-library/react'
import { SWRConfig } from 'swr'
import type { ReactNode } from 'react'

// The setup flow's entry (the flow plan, section 7.1): when /setup/install draws it, and how it feeds the two screens
// from the app's reads. The screens are stand-ins that keep the props they are given; their own tests draw them.
const push = vi.fn()
const prefetch = vi.fn()
const replaced = vi.fn()
let search = new URLSearchParams()
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push,
    prefetch,
    replace: (to: string) => {
      replaced(to)
      search = new URLSearchParams(to.split('?')[1] ?? '')
    },
  }),
  useSearchParams: () => search,
  usePathname: () => '/setup/install',
}))

type TestSite = { id: string; domain: string; name: string; site_key?: string; detected_framework?: string | null; created_at: string; uptime_enabled: boolean }
const SITE: TestSite = { id: 's1', domain: 'example.com', name: 'Example', site_key: '0123456789abcdef', detected_framework: 'nextjs', created_at: '2026-12-04T00:00:00Z', uptime_enabled: false }
let site: TestSite | null = SITE
let pendingPlan: { planId: string; interval: string; limit: number } | null = null
// The steps this visit's setup has passed (the plan step: a choice on the sheet, or a confirmed payment).
let passed: string[] = []
const setSite = vi.fn()
const completeStep = vi.fn()
vi.mock('@/lib/setup/context', () => ({ useSetup: () => ({ site, setSite, pendingPlan, completeStep, completedSteps: new Set(passed) }) }))

let sitesLoading = false
// The team's sites as the list read answers them (the setup adopts the newest; lib/setup/context.tsx).
let teamSites: { id: string }[] = []
const addSite = vi.fn()
vi.mock('@/lib/swr/sites', () => ({ useSites: () => ({ sites: teamSites, isLoading: sitesLoading }), useSitesCache: () => ({ addSite }) }))

let canEdit = true
// The permission answer is stood in for; the plan step's gate is the real useIsOwner, on the role below (R146), so a
// test can hand `billing.manage` to an admin, as the server's role answer could, and see the step stay the owner's.
let canBilling = true
vi.mock('@/lib/auth/permissions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth/permissions')>()),
  useCan: (p: string) => (p === 'sites.edit' ? canEdit : p === 'billing.manage' ? canBilling : false),
}))

let status: { install_status: string } = { install_status: 'never_installed' }
const statusMutate = vi.fn()
const previewMutate = vi.fn()
// The team's plan: unknown (still on its way) until a test says otherwise.
let subscription: { subscription_status: string } | undefined
// The dashboard's data window (R295): a day of history once the first visit is stored. `stored = false` stands for the
// seconds between the first visit's stamp, which turns the status active, and the stored visit.
let stored = true
const windowRefresh = vi.fn()
vi.mock('@/lib/swr/dashboard', () => ({
  useInstallStatus: () => ({ data: status, mutate: statusMutate }),
  useDataWindowRead: () => ({
    window: status.install_status === 'active' && stored ? { from: '2026-12-12', through: '2026-12-12', from_reason: 'first_data' } : null,
    failed: false,
    refresh: windowRefresh,
  }),
  usePagePreview: () => ({ data: null, mutate: previewMutate }),
  useSubscription: () => ({ data: subscription }),
}))
// /me as the server answers it today: no `setup_completed_at` yet (the plan step's own fact is not published).
let meTeam: Record<string, unknown> = { id: 'o1', features: [] }
vi.mock('@/lib/api/me', () => ({ getMe: () => Promise.resolve({ user_id: 'u1', teams: [meTeam], default_team_id: 'o1' }) }))
vi.mock('@/lib/swr/install-check', () => ({ useInstallCheck: () => ({ check: undefined }) }))

const detectFramework = vi.fn()
const getSiteFresh = vi.fn()
const setSiteFramework = vi.fn()
const verifySite = vi.fn()
vi.mock('@/lib/api/sites', () => ({
  detectFramework: (...a: unknown[]) => detectFramework(...a),
  getSiteFresh: (...a: unknown[]) => getSiteFresh(...a),
  setSiteFramework: (...a: unknown[]) => setSiteFramework(...a),
  verifySite: (...a: unknown[]) => verifySite(...a),
}))
const startInstallCheck = vi.fn()
vi.mock('@/lib/api/install-check', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/install-check')>()),
  startInstallCheck: (...a: unknown[]) => startInstallCheck(...a),
}))
const tracked = {
  copied: vi.fn(),
  picked: vi.fn(),
  continued: vi.fn(),
  completed: vi.fn(),
  emailed: vi.fn(),
  heardShown: vi.fn(),
  heardAnswered: vi.fn(),
  heardSkipped: vi.fn(),
}
vi.mock('@/lib/welcomeAnalytics', () => ({
  trackWelcomeScriptCopied: () => tracked.copied(),
  trackWelcomePlatformPicked: (p: string) => tracked.picked(p),
  trackWelcomeInstallContinued: (i: boolean) => tracked.continued(i),
  trackWelcomeCompleted: (a: boolean) => tracked.completed(a),
  trackWelcomeSetupLinkEmailed: () => tracked.emailed(),
  // Each is counted with whatever it is handed, so a test can see that nothing is (R168: the answer is no event property).
  trackWelcomeHeardFromShown: (...a: unknown[]) => tracked.heardShown(...a),
  trackWelcomeHeardFromAnswered: (...a: unknown[]) => tracked.heardAnswered(...a),
  trackWelcomeHeardFromSkipped: (...a: unknown[]) => tracked.heardSkipped(...a),
}))
let role = 'owner'
vi.mock('@/lib/auth/context', () => ({ useAuth: () => ({ user: { id: 'u1', org_id: 'o1', role } }) }))
const completeOnboarding = vi.fn()
const saveHeardFrom = vi.fn()
vi.mock('@/lib/api/organization', () => ({
  completeOnboarding: (...a: unknown[]) => completeOnboarding(...a),
  completeSetup: vi.fn(),
  saveHeardFrom: (...a: unknown[]) => saveHeardFrom(...a),
}))
const reported = vi.fn()
vi.mock('@/lib/utils/clientEvents', () => ({ reportClientEvent: (...a: unknown[]) => reported(...a) }))
vi.mock('@ciphera-net/facet', () => ({ toast: { success: vi.fn(), error: vi.fn() }, LoadingOverlay: () => <div data-testid="loading" /> }))

// The two screens keep what they were given.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let question: any = null
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let setupScreen: any = null
vi.mock('../screens', () => ({
  QuestionScreen: (p: unknown) => {
    question = p
    return <div data-testid="question" />
  },
  SetupScreen: (p: unknown) => {
    setupScreen = p
    return <div data-testid="setup" />
  },
}))
// "How did you hear about Pulse?" keeps what it was given too; its own test draws it.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let heard: any = null
vi.mock('../HeardFrom', () => ({
  HeardFromScreen: (p: unknown) => {
    heard = p
    return <div data-testid="heard" />
  },
}))

import { ApiError } from '@/lib/api/client'
import { InstallCheckLimitError } from '@/lib/api/install-check'
import { SetupFlowPage } from '../SetupFlowPage'

// A fresh SWR cache for every render, so one test's detection answer is never another's.
const fresh = ({ children }: { children: ReactNode }) => <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>
const draw = () => render(<SetupFlowPage />, { wrapper: fresh })
// The setup as the app opens it: /me is in hand already, so the page reads it at once.
const withMe = ({ children }: { children: ReactNode }) => (
  <SWRConfig value={{ provider: () => new Map(), fallback: { '/api/v1/me': { user_id: 'u1', teams: [meTeam], default_team_id: 'o1' } } }}>{children}</SWRConfig>
)
const openSetup = () => render(<SetupFlowPage />, { wrapper: withMe })

beforeEach(() => {
  search = new URLSearchParams()
  site = { ...SITE }
  pendingPlan = null
  passed = []
  sitesLoading = false
  teamSites = []
  canEdit = true
  canBilling = true
  role = 'owner'
  subscription = undefined
  meTeam = { id: 'o1', features: [] }
  status = { install_status: 'never_installed' }
  question = null
  setupScreen = null
  heard = null
  for (const f of [push, prefetch, replaced, setSite, completeStep, addSite, statusMutate, previewMutate, detectFramework, getSiteFresh, setSiteFramework, verifySite, startInstallCheck, completeOnboarding, saveHeardFrom, reported, windowRefresh, ...Object.values(tracked)]) f.mockReset()
  stored = true
  completeOnboarding.mockResolvedValue(undefined)
  saveHeardFrom.mockResolvedValue(undefined)
  detectFramework.mockResolvedValue({ framework: 'wordpress' })
  setSiteFramework.mockImplementation((_id: string, f: string) => Promise.resolve({ detected_framework: f }))
  verifySite.mockResolvedValue(undefined)
  startInstallCheck.mockResolvedValue({ status: 'running' })
})

describe('SetupFlowPage before the setup has its site', () => {
  it('shows the loading screen while the sites are on their way, and while the newest is being adopted', () => {
    site = null
    sitesLoading = true
    const first = draw()
    expect(first.getByTestId('loading')).toBeTruthy()
    first.unmount()
    sitesLoading = false
    teamSites = [{ id: 's1' }]
    expect(draw().getByTestId('loading')).toBeTruthy()
  })
  it('sends a team with no site to the site step, with the plan kept, and never draws a blank page', () => {
    site = null
    sitesLoading = false
    teamSites = []
    search = new URLSearchParams('plan=business&interval=year&limit=100000&from=elsewhere')
    const view = draw()
    expect(view.getByTestId('loading')).toBeTruthy()
    expect(replaced).toHaveBeenCalledWith('/setup/site?plan=business&interval=year&limit=100000')
  })
  it('waits for the sites before sending anyone to the site step', () => {
    site = null
    sitesLoading = true
    teamSites = []
    draw()
    expect(replaced).not.toHaveBeenCalledWith(expect.stringContaining('/setup/site'))
  })
})

describe('SetupFlowPage', () => {
  it('asks the question until there is an answer in the address, then shows the setup screen', () => {
    const { getByTestId, rerender } = draw()
    expect(getByTestId('question')).toBeTruthy()
    expect(question.site).toEqual({ id: 's1', domain: 'example.com', name: 'Example', siteKey: '0123456789abcdef' })
    search = new URLSearchParams('route=assistant')
    rerender(<SetupFlowPage />)
    expect(getByTestId('setup')).toBeTruthy()
    expect(setupScreen.flow.route).toBe('assistant')
  })
  it('counts a link the phone\'s question emailed, and nothing before', () => {
    draw()
    expect(tracked.emailed).not.toHaveBeenCalled()
    act(() => question.onLinkEmailed())
    expect(tracked.emailed).toHaveBeenCalledTimes(1)
  })
  it('leaves for the dashboard as today\'s Continue does, and counts it as not installed', () => {
    draw()
    expect(question.leaveLabel).toBe('Go to the dashboard')
    act(() => question.leave())
    expect(tracked.continued).toHaveBeenCalledWith(false)
    expect(completeStep).toHaveBeenCalledWith('install')
    expect(push).toHaveBeenCalledWith('/setup/done')
  })
  it('leaves for the checkout a person came for, with the plan kept, when they are not the team\'s owner', () => {
    // The team's owner pays before the setup (R251, below); an admin keeps today's way, and the sheet sends them on.
    role = 'admin'
    pendingPlan = { planId: 'business', interval: 'year', limit: 100000 }
    search = new URLSearchParams('plan=business&interval=year&limit=100000&route=self')
    draw()
    expect(replaced).not.toHaveBeenCalled()
    expect(setupScreen.leaveLabel).toBe('Continue to checkout')
    expect(setupScreen.openLabel).toBe('Continue to checkout')
    act(() => setupScreen.leave())
    expect(push).toHaveBeenCalledWith(expect.stringMatching(/^\/setup\/plan\?.*plan=business/))
  })
  it('marks the site verified once at the first visit, and counts leaving after it as installed', async () => {
    status = { install_status: 'active' }
    search = new URLSearchParams('route=self')
    const { rerender } = draw()
    rerender(<SetupFlowPage />)
    await waitFor(() => expect(verifySite).toHaveBeenCalledTimes(1))
    expect(verifySite).toHaveBeenCalledWith('s1')
    expect(setupScreen.flow.live).toBe(true)
    act(() => setupScreen.leave())
    expect(tracked.continued).toHaveBeenCalledWith(true)
  })
  it('opens the plan step at the first visit (R130, R146), which leads back to this site and finishes the setup there', async () => {
    status = { install_status: 'active' }
    search = new URLSearchParams('route=self')
    draw()
    await waitFor(() => expect(setupScreen.flow.live).toBe(true))
    // The plan sheet's code is fetched as soon as the first visit is in.
    expect(prefetch).toHaveBeenCalledWith('/setup/plan')
    expect(setupScreen.openLabel).toBe('Open the dashboard')
    expect(setupScreen.peekRef).toBeTruthy()
    await act(async () => setupScreen.open())
    expect(tracked.continued).toHaveBeenCalledWith(true)
    expect(completeStep).toHaveBeenCalledWith('install')
    // The setup's own answer (`route`) stays behind; the sheet learns the site whose dashboard comes next.
    expect(push).toHaveBeenCalledWith('/setup/plan?site=s1')
    // The sheet finishes the setup (Personal) or the payment's return does (Business): nothing is counted here yet.
    expect(completeStep).not.toHaveBeenCalledWith('done')
    expect(tracked.completed).not.toHaveBeenCalled()
    expect(completeOnboarding).not.toHaveBeenCalled()
    expect(push).not.toHaveBeenCalledWith('/sites/s1')
  })
  const risesStraight = async () => {
    status = { install_status: 'active' }
    search = new URLSearchParams('route=self')
    draw()
    await waitFor(() => expect(setupScreen.flow.live).toBe(true))
    await waitFor(() => expect(prefetch).toHaveBeenCalledWith('/sites/s1'))
    await act(async () => setupScreen.open())
    // No plan step left: the setup ends here as /setup/done ends it, and the dashboard rises (a plain move in jsdom).
    expect(completeStep).toHaveBeenCalledWith('done')
    expect(tracked.completed).toHaveBeenCalledWith(true)
    expect(completeOnboarding).toHaveBeenCalledWith('o1')
    expect(push).toHaveBeenCalledWith('/sites/s1')
    expect(push).not.toHaveBeenCalledWith(expect.stringMatching(/^\/setup\/plan/))
  }
  it('an admin never meets the plan step, even with billing.manage: the dashboard rises at once (R146)', async () => {
    role = 'admin'
    await risesStraight()
  })
  it('a member never meets the plan step: the dashboard rises at once (R146)', async () => {
    role = 'member'
    canBilling = false
    await risesStraight()
  })
  it('a team that pays already has chosen: the dashboard rises at once', async () => {
    subscription = { subscription_status: 'active' }
    await risesStraight()
  })
  it('a team whose server says the plan step was passed: the dashboard rises at once', async () => {
    meTeam = { id: 'o1', features: [], setup_completed_at: '2026-12-07T09:00:00Z' }
    await risesStraight()
  })
  it('a failed onboarding write does not stop the rise: the site\'s creation wrote it already', async () => {
    role = 'admin'
    completeOnboarding.mockRejectedValue(new Error('403'))
    status = { install_status: 'active' }
    search = new URLSearchParams('route=self')
    draw()
    await waitFor(() => expect(setupScreen.flow.live).toBe(true))
    await act(async () => setupScreen.open())
    expect(push).toHaveBeenCalledWith('/sites/s1')
  })
  it('does not ask a person who may not edit the site to verify it', async () => {
    canEdit = false
    status = { install_status: 'active' }
    draw()
    await act(async () => {})
    expect(verifySite).not.toHaveBeenCalled()
  })
  it('saves a picked platform to the site and counts the pick', async () => {
    search = new URLSearchParams('route=self')
    draw()
    act(() => setupScreen.flow.setPlatform('wordpress'))
    await waitFor(() => expect(addSite).toHaveBeenCalled())
    expect(setSiteFramework).toHaveBeenCalledWith('s1', 'wordpress')
    expect(addSite.mock.calls[0][0].detected_framework).toBe('wordpress')
    expect(tracked.picked).toHaveBeenCalledWith('wordpress')
    // The context's site keeps what was found, so the screen still tells found from picked.
    expect(setSite).not.toHaveBeenCalled()
  })
  it('counts the pick of a person who may not edit the site, and saves nothing', () => {
    canEdit = false
    search = new URLSearchParams('route=self')
    draw()
    act(() => setupScreen.flow.setPlatform('wordpress'))
    expect(tracked.picked).toHaveBeenCalledWith('wordpress')
    expect(setSiteFramework).not.toHaveBeenCalled()
  })
  it('uses the platform stored on the site and asks no detection', async () => {
    search = new URLSearchParams('route=self')
    draw()
    await act(async () => {})
    expect(detectFramework).not.toHaveBeenCalled()
    expect(setupScreen.flow.detected?.id).toBe('nextjs')
  })
  it('asks detection once for a site with no platform stored', async () => {
    site = { ...SITE, detected_framework: null }
    search = new URLSearchParams('route=self')
    draw()
    await waitFor(() => expect(setupScreen.flow.detected?.id).toBe('wordpress'))
    expect(detectFramework).toHaveBeenCalledTimes(1)
    expect(detectFramework).toHaveBeenCalledWith('example.com')
  })
  // R295: the status turns active at the first visit's stamp, which the server writes before the visit is stored.
  it('says the first visit is in, and marks the site verified, only once the window shows the visit', async () => {
    status = { install_status: 'active' }
    stored = false
    search = new URLSearchParams('route=self')
    const { rerender } = draw()
    await act(async () => new Promise((r) => setTimeout(r, 20)))
    expect(setupScreen.flow.live).toBe(false)
    expect(verifySite).not.toHaveBeenCalled()
    stored = true
    rerender(<SetupFlowPage />)
    await waitFor(() => expect(setupScreen.flow.live).toBe(true))
    await waitFor(() => expect(verifySite).toHaveBeenCalledTimes(1))
  })
  // R294: a site starts at most 30 checks an hour. Past it a look is refused with the time to wait.
  it('reads a look past the limit as a wait, never as a look that could not start', async () => {
    startInstallCheck.mockRejectedValue(new InstallCheckLimitError(600))
    search = new URLSearchParams('route=self')
    draw()
    await waitFor(() => expect(startInstallCheck).toHaveBeenCalledWith('s1'))
    await waitFor(() => expect(setupScreen.flow.limit).toBe(600))
    expect(setupScreen.lookFailed).toBe(false)
  })
  it('starts the looks by itself on the setup screen, and says so when a look could not start', async () => {
    startInstallCheck.mockRejectedValue(new Error('busy'))
    search = new URLSearchParams('route=self')
    draw()
    await waitFor(() => expect(startInstallCheck).toHaveBeenCalledWith('s1'))
    await waitFor(() => expect(setupScreen.lookFailed).toBe(true))
  })
  it('asks no look on the question', async () => {
    draw()
    await act(async () => new Promise((r) => setTimeout(r, 20)))
    expect(startInstallCheck).not.toHaveBeenCalled()
  })
  it('reads the site again after a change of address, and asks its status again', async () => {
    const changed = { ...SITE, domain: 'other.example', name: 'other.example', detected_framework: null }
    getSiteFresh.mockResolvedValue(changed)
    search = new URLSearchParams('route=self')
    draw()
    await act(async () => setupScreen.onAddressChanged('other.example'))
    expect(getSiteFresh).toHaveBeenCalledWith('s1')
    expect(addSite).toHaveBeenCalledWith(changed)
    expect(setSite).toHaveBeenCalledWith(changed)
    expect(statusMutate).toHaveBeenCalled()
    expect(previewMutate).toHaveBeenCalled()
  })
})

// "How did you hear about Pulse?" (R166, R172 to R176): one screen before the setup's first, for the team's owner the
// server says has not been asked; the answer is written once, counted with nothing about it, and never holds the setup.
describe('SetupFlowPage: how did you hear about Pulse?', () => {
  const notAsked = () => (meTeam = { id: 'o1', features: [], heard_from_asked: false })

  it('asks the team\'s owner first, once, and counts that it was shown', async () => {
    notAsked()
    const { getByTestId, queryByTestId, rerender } = openSetup()
    expect(getByTestId('heard')).toBeTruthy()
    expect(queryByTestId('question')).toBeNull()
    expect(heard.site).toEqual({ id: 's1', domain: 'example.com', name: 'Example', siteKey: '0123456789abcdef' })
    await waitFor(() => expect(tracked.heardShown).toHaveBeenCalledTimes(1))
    rerender(<SetupFlowPage />)
    expect(tracked.heardShown).toHaveBeenCalledTimes(1)
    expect(tracked.heardShown).toHaveBeenCalledWith()
    // Nothing is written by looking.
    expect(saveHeardFrom).not.toHaveBeenCalled()
  })
  it('writes each answer for the team, counts it without the answer, and goes on to the setup\'s question', async () => {
    for (const answer of ['google_search', 'google_ad', 'x', 'linkedin', 'friend', 'directory', 'ai_assistant']) {
      notAsked()
      saveHeardFrom.mockClear()
      tracked.heardAnswered.mockClear()
      const { getByTestId, unmount } = openSetup()
      act(() => heard.onAnswer(answer))
      expect(saveHeardFrom).toHaveBeenCalledTimes(1)
      expect(saveHeardFrom).toHaveBeenCalledWith('o1', answer, undefined)
      expect(tracked.heardAnswered).toHaveBeenCalledTimes(1)
      expect(tracked.heardAnswered).toHaveBeenCalledWith()
      // The thanks stands on the question's own screen; the setup goes on when it is done.
      expect(getByTestId('heard')).toBeTruthy()
      act(() => heard.onDone())
      expect(getByTestId('question')).toBeTruthy()
      unmount()
    }
  })
  it('writes the words under Other, and never counts them', async () => {
    notAsked()
    const { getByTestId } = openSetup()
    act(() => heard.onAnswer('other', 'a podcast'))
    expect(saveHeardFrom).toHaveBeenCalledWith('o1', 'other', 'a podcast')
    expect(tracked.heardAnswered).toHaveBeenCalledWith()
    expect(JSON.stringify(Object.values(tracked).map((t) => t.mock.calls))).not.toContain('a podcast')
    act(() => heard.onDone())
    expect(getByTestId('question')).toBeTruthy()
  })
  it('Skip writes "skipped", counts it, and goes on at once', () => {
    notAsked()
    const { getByTestId } = openSetup()
    act(() => heard.onSkip())
    expect(saveHeardFrom).toHaveBeenCalledWith('o1', 'skipped', undefined)
    expect(tracked.heardSkipped).toHaveBeenCalledTimes(1)
    expect(tracked.heardSkipped).toHaveBeenCalledWith()
    expect(tracked.heardAnswered).not.toHaveBeenCalled()
    expect(getByTestId('question')).toBeTruthy()
  })
  it('goes on to the setup when the server refuses the write (409) or it fails, and reports it', async () => {
    for (const [fault, detail] of [[new ApiError('Already answered', 409), '409'], [new ApiError('Network', 0), '0']] as const) {
      notAsked()
      reported.mockClear()
      saveHeardFrom.mockRejectedValueOnce(fault)
      const { getByTestId, unmount } = openSetup()
      act(() => heard.onAnswer('x'))
      act(() => heard.onDone())
      expect(getByTestId('question')).toBeTruthy()
      await waitFor(() => expect(reported).toHaveBeenCalledWith('heard_from_not_saved', detail))
      unmount()
    }
    notAsked()
    saveHeardFrom.mockRejectedValueOnce(new ApiError('Server', 500))
    const { getByTestId } = openSetup()
    act(() => heard.onSkip())
    expect(getByTestId('question')).toBeTruthy()
    await waitFor(() => expect(reported).toHaveBeenCalledWith('heard_from_not_saved', '500'))
  })
  it('never asks an admin or a member', () => {
    for (const r of ['admin', 'member']) {
      notAsked()
      role = r
      const { getByTestId, queryByTestId, unmount } = openSetup()
      expect(queryByTestId('heard')).toBeNull()
      expect(getByTestId('question')).toBeTruthy()
      unmount()
    }
    expect(tracked.heardShown).not.toHaveBeenCalled()
  })
  it('never asks a team that was asked, or when the server does not say (an older backend)', () => {
    for (const team of [{ id: 'o1', features: [], heard_from_asked: true }, { id: 'o1', features: [] }]) {
      meTeam = team
      const { getByTestId, queryByTestId, unmount } = openSetup()
      expect(queryByTestId('heard')).toBeNull()
      expect(getByTestId('question')).toBeTruthy()
      unmount()
    }
    expect(saveHeardFrom).not.toHaveBeenCalled()
  })
  it('never comes in front of the setup when /me says "not asked" only after the setup opened', async () => {
    notAsked()
    const { getByTestId, queryByTestId } = draw()
    expect(getByTestId('question')).toBeTruthy()
    // /me answers now (the fresh cache had none): the setup stays where the person is.
    await act(async () => new Promise((r) => setTimeout(r, 20)))
    expect(queryByTestId('heard')).toBeNull()
    expect(getByTestId('question')).toBeTruthy()
    expect(tracked.heardShown).not.toHaveBeenCalled()
  })
  it('comes before the setup screen too when the address already names a route', () => {
    notAsked()
    search = new URLSearchParams('route=self')
    const { getByTestId, queryByTestId } = openSetup()
    expect(getByTestId('heard')).toBeTruthy()
    expect(queryByTestId('setup')).toBeNull()
    act(() => heard.onSkip())
    expect(getByTestId('setup')).toBeTruthy()
  })
})

// R251 (10-12-2026): a person who chose a paid plan pays right after sign-up, before adding the site and the install. The
// guard sends an arrival straight to the sheet; this page sends the team's owner on after "How did you hear about
// Pulse?", or at once when the address brings the plan here.
describe('SetupFlowPage: a person who chose a paid plan pays first (R251)', () => {
  const BUSINESS = { planId: 'business', interval: 'year', limit: 100000 }
  const SHEET = '/setup/plan?plan=business&interval=year&limit=100000'
  const notAsked = () => (meTeam = { id: 'o1', features: [], heard_from_asked: false })
  beforeEach(() => {
    pendingPlan = BUSINESS
    search = new URLSearchParams('plan=business&interval=year&limit=100000')
  })

  it("sends the team's owner to the sheet with the plan chosen, and draws no screen of the setup", async () => {
    const { getByTestId, queryByTestId } = openSetup()
    await waitFor(() => expect(replaced).toHaveBeenCalledWith(SHEET))
    expect(getByTestId('loading')).toBeTruthy()
    expect(queryByTestId('question')).toBeNull()
    expect(queryByTestId('setup')).toBeNull()
    // Nothing of the setup is counted or written on the way.
    expect(completeStep).not.toHaveBeenCalled()
    expect(tracked.continued).not.toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
  })
  it('asks "How did you hear about Pulse?" first where it is asked, then opens the sheet', async () => {
    for (const pass of ['skip', 'answer'] as const) {
      notAsked()
      replaced.mockClear()
      const { getByTestId, unmount } = openSetup()
      expect(getByTestId('heard')).toBeTruthy()
      await act(async () => new Promise((r) => setTimeout(r, 20)))
      expect(replaced).not.toHaveBeenCalled()
      if (pass === 'skip') {
        act(() => heard.onSkip())
      } else {
        act(() => heard.onAnswer('friend'))
        // The thanks stands first; the sheet comes once it is done.
        expect(replaced).not.toHaveBeenCalled()
        act(() => heard.onDone())
      }
      await waitFor(() => expect(replaced).toHaveBeenCalledWith(SHEET))
      expect(getByTestId('loading')).toBeTruthy()
      unmount()
    }
  })
  it('goes on with the setup once the plan step was passed in this visit, though the address still names the plan', async () => {
    // Back from the sheet with Personal chosen, or from a confirmed payment.
    passed = ['plan']
    const { getByTestId } = openSetup()
    await act(async () => new Promise((r) => setTimeout(r, 20)))
    expect(replaced).not.toHaveBeenCalled()
    expect(getByTestId('question')).toBeTruthy()
    // Nothing here leads to the checkout any more: leaving is today's.
    expect(question.leaveLabel).toBe('Go to the dashboard')
    act(() => question.leave())
    expect(push).toHaveBeenCalledWith('/setup/done')
  })
  it('opens the dashboard at the first visit after the step was passed: the sheet never comes a second time', async () => {
    // A server that does not publish the step's own fact: this visit's setup knows it was passed.
    passed = ['plan']
    status = { install_status: 'active' }
    search = new URLSearchParams('plan=business&interval=year&limit=100000&route=self')
    openSetup()
    await waitFor(() => expect(setupScreen.flow.live).toBe(true))
    expect(setupScreen.openLabel).toBe('Open the dashboard')
    await act(async () => setupScreen.open())
    expect(push).toHaveBeenCalledWith('/sites/s1')
    expect(push).not.toHaveBeenCalledWith(expect.stringMatching(/^\/setup\/plan/))
    expect(replaced).not.toHaveBeenCalled()
  })
  it("never sends an admin or a member to the sheet: it is the team's owner's (R146)", async () => {
    for (const r of ['admin', 'member']) {
      role = r
      const { getByTestId, unmount } = openSetup()
      await act(async () => new Promise((res) => setTimeout(res, 20)))
      expect(getByTestId('question')).toBeTruthy()
      unmount()
    }
    expect(replaced).not.toHaveBeenCalled()
  })
  it('without a plan brought, the setup is as before: no sheet until the first visit (R130)', async () => {
    pendingPlan = null
    search = new URLSearchParams()
    const { getByTestId } = openSetup()
    await act(async () => new Promise((r) => setTimeout(r, 20)))
    expect(replaced).not.toHaveBeenCalled()
    expect(getByTestId('question')).toBeTruthy()
    expect(question.leaveLabel).toBe('Go to the dashboard')
  })
})
