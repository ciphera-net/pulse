import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { SWRConfig, useSWRConfig } from 'swr'
import type { ReactNode } from 'react'
import type { MeResponse } from '@/lib/api/me'

// When the plan step is due (R146), and the server writes that finish it. Nothing here reaches a server: /me, the
// onboarding write and the plan step's own write are stood in for, and SWR gets a fresh cache per render.

let me: MeResponse | undefined
vi.mock('@/lib/api/me', () => ({ getMe: () => (me ? Promise.resolve(me) : new Promise(() => {})) }))
const completeOnboarding = vi.fn()
const completeSetup = vi.fn()
vi.mock('@/lib/api/organization', () => ({
  completeOnboarding: (...a: unknown[]) => completeOnboarding(...a),
  completeSetup: (...a: unknown[]) => completeSetup(...a),
}))
let user: { id: string; org_id: string; role: string } | null = { id: 'u1', org_id: 'o1', role: 'owner' }
vi.mock('@/lib/auth/context', () => ({ useAuth: () => ({ user }) }))
// The gate is the role (R146): the real useIsOwner reads the user above. The permission answer is stood in for, so a
// test can hand `billing.manage` to an admin, as the server's role answer could, and see the step stay the owner's.
let canBilling = true
vi.mock('@/lib/auth/permissions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth/permissions')>()),
  useCan: (p: string) => (p === 'billing.manage' ? canBilling : false),
}))
let beta: boolean | null = true
vi.mock('@/lib/features', () => ({ useFeature: (f: string) => (f === 'setup-flow' ? beta : false) }))
// The team's plan: unknown (still on its way) until a test says otherwise.
let subscription: { subscription_status: string } | undefined
vi.mock('@/lib/swr/dashboard', () => ({ useSubscription: () => ({ data: subscription }) }))
// The build's billing: Cloud's, until a test stands in for the Community Edition, whose build has none.
let billingInBuild = true
vi.mock('@/lib/edition', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/edition')>()
  return { ...real, hasFeature: (f: Parameters<typeof real.hasFeature>[0]) => (f === 'billing' ? billingInBuild : real.hasFeature(f)) }
})

import { ME_CACHE_KEY, planStepDue, teamSetupOf, usePlanStep, useTeamSetup } from '../plan-step'

const team = (extra: Record<string, unknown> = {}) => ({ id: 'o1', name: 'Northwind Studio', slug: 'n', role: 'owner', onboarding_completed_at: '2026-12-01T00:00:00Z', last_active_at: null, joined_at: '2026-12-01T00:00:00Z', features: ['setup-flow'], ...extra })
const answer = (extra: Record<string, unknown> = {}): MeResponse => ({ user_id: 'u1', teams: [team(extra)], default_team_id: 'o1' })
let cache: Map<string, unknown>
const wrapper = ({ children }: { children: ReactNode }) => <SWRConfig value={{ provider: () => cache as never }}>{children}</SWRConfig>

beforeEach(() => {
  cache = new Map()
  me = answer()
  user = { id: 'u1', org_id: 'o1', role: 'owner' }
  canBilling = true
  beta = true
  subscription = undefined
  billingInBuild = true
  for (const f of [completeOnboarding, completeSetup]) f.mockReset()
  completeOnboarding.mockResolvedValue(undefined)
  completeSetup.mockResolvedValue(undefined)
})

describe('the plan step\'s fact', () => {
  it('is read under the key the betas are read under: no request of its own', async () => {
    const real = await vi.importActual<typeof import('@/lib/features')>('@/lib/features')
    expect(ME_CACHE_KEY).toBe(real.ME_KEY)
  })
  it('is not known from a server that does not publish it, or for a team /me does not list', () => {
    expect(teamSetupOf(answer(), 'o1')).toEqual({ supported: false, done: null })
    expect(teamSetupOf(undefined, 'o1')).toEqual({ supported: false, done: null })
    expect(teamSetupOf(answer({ setup_completed_at: null }), 'other')).toEqual({ supported: false, done: null })
  })
  it('says whether the step was passed once the server publishes it', () => {
    expect(teamSetupOf(answer({ setup_completed_at: null }), 'o1')).toEqual({ supported: true, done: false })
    expect(teamSetupOf(answer({ setup_completed_at: '2026-12-07T09:00:00Z' }), 'o1')).toEqual({ supported: true, done: true })
  })
})

describe('planStepDue', () => {
  const open = { supported: true, done: false }
  it('waits for the beta, and is never due without it', () => {
    expect(planStepDue({ beta: null, owner: true, pays: false, setup: open })).toBeNull()
    expect(planStepDue({ beta: false, owner: true, pays: false, setup: open })).toBe(false)
  })
  it('is never due for a team that pays: a confirmed payment is one of the step\'s choices (R146)', () => {
    expect(planStepDue({ beta: true, owner: true, pays: true, setup: open })).toBe(false)
    expect(planStepDue({ beta: true, owner: true, pays: true, setup: { supported: false, done: null } })).toBe(false)
  })
  it('is never due for a person who is not the team\'s owner (R146), and says so without waiting for the beta', () => {
    expect(planStepDue({ beta: true, owner: false, pays: false, setup: open })).toBe(false)
    expect(planStepDue({ beta: null, owner: false, pays: false, setup: open })).toBe(false)
    expect(planStepDue({ beta: null, owner: true, pays: true, setup: open })).toBe(false)
  })
  it('is due until the server says the step was passed, and while the server cannot say', () => {
    expect(planStepDue({ beta: true, owner: true, pays: false, setup: open })).toBe(true)
    expect(planStepDue({ beta: true, owner: true, pays: false, setup: { supported: false, done: null } })).toBe(true)
    expect(planStepDue({ beta: true, owner: true, pays: false, setup: { supported: true, done: true } })).toBe(false)
  })
})

describe('usePlanStep and its writes', () => {
  it.each([
    ['owner', true, true],
    // An admin whose role the server answered with `billing.manage`: the step is still the owner's alone.
    ['admin', true, false],
    ['admin', false, false],
    ['member', false, false],
  ])('is due for the owner alone (R146): %s, billing.manage %s, due %s', (role, billing, due) => {
    user = { id: 'u1', org_id: 'o1', role }
    canBilling = billing
    const { result } = renderHook(() => usePlanStep(), { wrapper })
    expect(result.current.due).toBe(due)
  })
  it.each([
    ['active', false],
    ['trialing', false],
    ['past_due', false],
    ['canceled', true],
    ['', true],
  ])('reads the team\'s plan: a team whose status is "%s" has the step due %s', (status, due) => {
    subscription = { subscription_status: status }
    expect(renderHook(() => usePlanStep(), { wrapper }).result.current.due).toBe(due)
  })
  it('is never due in a build without billing (the Community Edition), whose plan page does not exist', () => {
    expect(renderHook(() => usePlanStep(), { wrapper }).result.current.due).toBe(true)
    billingInBuild = false
    expect(renderHook(() => usePlanStep(), { wrapper }).result.current.due).toBe(false)
    subscription = { subscription_status: 'canceled' }
    expect(renderHook(() => usePlanStep(), { wrapper }).result.current.due).toBe(false)
  })
  it('is due only on the role\'s word: not for a role that is not known, nor with no one signed in', () => {
    user = { id: 'u1', org_id: 'o1', role: '' }
    expect(renderHook(() => usePlanStep(), { wrapper }).result.current.due).toBe(false)
    user = null
    expect(renderHook(() => usePlanStep(), { wrapper }).result.current.due).toBe(false)
  })
  it('finishes the onboarding with the existing write for a team with a site, and makes no request a server lacks', async () => {
    const { result } = renderHook(() => useTeamSetup(), { wrapper })
    await waitFor(() => expect(cache.get(ME_CACHE_KEY)).toBeTruthy())
    act(() => result.current.finishOnServer({ hasSite: true }))
    expect(completeOnboarding).toHaveBeenCalledWith('o1')
    // Today's server publishes no `setup_completed_at`: the plan step's own route is not called.
    expect(completeSetup).not.toHaveBeenCalled()
  })
  it('never writes the onboarding flag for a team with no site (a site is what that flag waits for)', () => {
    const { result } = renderHook(() => useTeamSetup(), { wrapper })
    act(() => result.current.finishOnServer({ hasSite: false }))
    expect(completeOnboarding).not.toHaveBeenCalled()
  })
  it('records the plan step once the server publishes the fact, and the cached /me carries it at once', async () => {
    me = answer({ setup_completed_at: null })
    const { result } = renderHook(() => ({ setup: useTeamSetup(), swr: useSWRConfig() }), { wrapper })
    await waitFor(() => expect(result.current.setup.setup).toEqual({ supported: true, done: false }))
    act(() => result.current.setup.finishOnServer({ hasSite: true }))
    expect(completeSetup).toHaveBeenCalledWith('o1')
    await waitFor(() => expect(result.current.setup.setup).toEqual({ supported: true, done: true }))
  })
})
