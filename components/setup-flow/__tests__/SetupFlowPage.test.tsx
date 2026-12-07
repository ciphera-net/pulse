import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, renderHook, waitFor } from '@testing-library/react'
import { SWRConfig } from 'swr'
import type { ReactNode } from 'react'

// The setup flow's entry (the flow plan, section 7.1): when /setup/install draws it, and how it feeds the two screens
// from the app's reads. The screens are stand-ins that keep the props they are given; their own tests draw them.
const push = vi.fn()
const prefetch = vi.fn()
let search = new URLSearchParams()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, prefetch, replace: (to: string) => (search = new URLSearchParams(to.split('?')[1] ?? '')) }),
  useSearchParams: () => search,
  usePathname: () => '/setup/install',
}))

type TestSite = { id: string; domain: string; name: string; site_key?: string; detected_framework?: string | null; created_at: string; uptime_enabled: boolean }
const SITE: TestSite = { id: 's1', domain: 'example.com', name: 'Example', site_key: '0123456789abcdef', detected_framework: 'nextjs', created_at: '2026-12-04T00:00:00Z', uptime_enabled: false }
let site: TestSite | null = SITE
let pendingPlan: { planId: string; interval: string; limit: number } | null = null
const setSite = vi.fn()
const completeStep = vi.fn()
vi.mock('@/lib/setup/context', () => ({ useSetup: () => ({ site, setSite, pendingPlan, completeStep }) }))

let sitesLoading = false
const addSite = vi.fn()
vi.mock('@/lib/swr/sites', () => ({ useSites: () => ({ isLoading: sitesLoading }), useSitesCache: () => ({ addSite }) }))

let flag: boolean | null = true
vi.mock('@/lib/features', () => ({ useFeature: (f: string) => (f === 'setup-flow' ? flag : false) }))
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
vi.mock('@/lib/swr/dashboard', () => ({
  useInstallStatus: () => ({ data: status, mutate: statusMutate }),
  usePagePreview: () => ({ data: null, mutate: previewMutate }),
  useSubscription: () => ({ data: subscription }),
}))
// /me as the server answers it today: no `setup_completed_at` yet (the plan step's own fact is not published).
let meTeam: Record<string, unknown> = { id: 'o1', features: ['setup-flow'] }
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
vi.mock('@/lib/api/install-check', () => ({ startInstallCheck: (...a: unknown[]) => startInstallCheck(...a) }))
const tracked = { copied: vi.fn(), picked: vi.fn(), continued: vi.fn(), completed: vi.fn(), emailed: vi.fn() }
vi.mock('@/lib/welcomeAnalytics', () => ({
  trackWelcomeScriptCopied: () => tracked.copied(),
  trackWelcomePlatformPicked: (p: string) => tracked.picked(p),
  trackWelcomeInstallContinued: (i: boolean) => tracked.continued(i),
  trackWelcomeCompleted: (a: boolean) => tracked.completed(a),
  trackWelcomeSetupLinkEmailed: () => tracked.emailed(),
}))
let role = 'owner'
vi.mock('@/lib/auth/context', () => ({ useAuth: () => ({ user: { id: 'u1', org_id: 'o1', role } }) }))
const completeOnboarding = vi.fn()
vi.mock('@/lib/api/organization', () => ({ completeOnboarding: (...a: unknown[]) => completeOnboarding(...a), completeSetup: vi.fn() }))
vi.mock('@ciphera-net/facet', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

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

import { SetupFlowPage, useSetupFlowOn } from '../SetupFlowPage'

// A fresh SWR cache for every render, so one test's detection answer is never another's.
const fresh = ({ children }: { children: ReactNode }) => <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>
const draw = () => render(<SetupFlowPage />, { wrapper: fresh })

beforeEach(() => {
  search = new URLSearchParams()
  site = { ...SITE }
  pendingPlan = null
  sitesLoading = false
  flag = true
  canEdit = true
  canBilling = true
  role = 'owner'
  subscription = undefined
  meTeam = { id: 'o1', features: ['setup-flow'] }
  status = { install_status: 'never_installed' }
  question = null
  setupScreen = null
  for (const f of [push, prefetch, setSite, completeStep, addSite, statusMutate, previewMutate, detectFramework, getSiteFresh, setSiteFramework, verifySite, startInstallCheck, completeOnboarding, tracked.copied, tracked.picked, tracked.continued, tracked.completed, tracked.emailed]) f.mockReset()
  completeOnboarding.mockResolvedValue(undefined)
  detectFramework.mockResolvedValue({ framework: 'wordpress' })
  setSiteFramework.mockImplementation((_id: string, f: string) => Promise.resolve({ detected_framework: f }))
  verifySite.mockResolvedValue(undefined)
  startInstallCheck.mockResolvedValue({ status: 'running' })
})

describe('useSetupFlowOn', () => {
  const on = () => renderHook(() => useSetupFlowOn()).result.current
  it('waits for the flag', () => {
    flag = null
    expect(on()).toBe('loading')
  })
  it('is off without the beta', () => {
    flag = false
    expect(on()).toBe('off')
  })
  it('is on with the beta and a site', () => {
    expect(on()).toBe('on')
  })
  it('waits for the site while the sites load, and is off when there is none', () => {
    site = null
    sitesLoading = true
    expect(on()).toBe('loading')
    sitesLoading = false
    expect(on()).toBe('off')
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
  it('leaves for the checkout a person came for, with the plan kept', () => {
    pendingPlan = { planId: 'business', interval: 'year', limit: 100000 }
    search = new URLSearchParams('plan=business&interval=year&limit=100000&route=self')
    draw()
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
  it('with a plan picked before sign-up, the open button opens the same sheet with that plan', async () => {
    pendingPlan = { planId: 'business', interval: 'year', limit: 100000 }
    status = { install_status: 'active' }
    search = new URLSearchParams('plan=business&interval=year&limit=100000&route=self')
    draw()
    await waitFor(() => expect(setupScreen.flow.live).toBe(true))
    await act(async () => setupScreen.open())
    expect(push).toHaveBeenCalledWith('/setup/plan?plan=business&interval=year&limit=100000&site=s1')
    expect(completeStep).not.toHaveBeenCalledWith('done')
    expect(tracked.completed).not.toHaveBeenCalled()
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
    meTeam = { id: 'o1', features: ['setup-flow'], setup_completed_at: '2026-12-07T09:00:00Z' }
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
