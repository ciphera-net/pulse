import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'

// R251 (10-12-2026): a person who chose a paid plan pays right after sign-up, before adding the site and the install.
// Who meets the sheet first, and where it opens. The role and the setup's own state are stood in for; the owner's gate
// is the real useIsOwner, on the role below.
let role: string | undefined = 'owner'
vi.mock('@/lib/auth/context', () => ({ useAuth: () => ({ user: { id: 'u1', org_id: 'o1', role } }) }))
let pendingPlan: { planId: string; interval: string; limit: number } | null = null
let passed: string[] = []
vi.mock('@/lib/setup/context', () => ({ useSetup: () => ({ pendingPlan, completedSteps: new Set(passed) }) }))

import { payFirstDue, usePayFirst } from '../pay-first'

const BUSINESS = { planId: 'business', interval: 'year', limit: 100000 }

beforeEach(() => {
  role = 'owner'
  pendingPlan = BUSINESS
  passed = []
})

describe('payFirstDue', () => {
  it("is the team's owner's, with a paid plan brought, until the step is passed", () => {
    for (const owner of [false, true]) {
      for (const plan of [false, true]) {
        for (const done of [false, true]) {
          expect(payFirstDue({ owner, plan, passed: done })).toBe(owner && plan && !done)
        }
      }
    }
  })
})

describe('usePayFirst', () => {
  const hook = () => renderHook(() => usePayFirst()).result.current

  it('opens the sheet with the plan brought, for the owner', () => {
    expect(hook()).toEqual({ due: true, path: '/setup/plan?plan=business&interval=year&limit=100000' })
  })
  it('keeps the interval and the size the pricing page sent', () => {
    pendingPlan = { planId: 'business', interval: 'month', limit: 250000 }
    expect(hook().path).toBe('/setup/plan?plan=business&interval=month&limit=250000')
  })
  it('is not due for an admin, a member or a role not known yet (R146)', () => {
    for (const r of ['admin', 'member', undefined]) {
      role = r
      expect(hook().due).toBe(false)
    }
  })
  it('is not due without a plan brought: everyone else meets the sheet after the first visit (R130)', () => {
    pendingPlan = null
    expect(hook()).toEqual({ due: false, path: null })
  })
  it('is not due once the step was passed in this visit, though the address still names the plan', () => {
    passed = ['install', 'plan']
    expect(hook().due).toBe(false)
  })
})
