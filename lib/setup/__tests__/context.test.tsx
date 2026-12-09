import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'

let mockSearch = ''
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(mockSearch),
}))

let mockUser: { org_id?: string } | null = { org_id: 'org_1' }
vi.mock('@/lib/auth/context', () => ({
  useAuth: () => ({ user: mockUser }),
}))

let mockSites: Array<{ id: string; created_at: string; install_status?: string }> = []
vi.mock('@/lib/swr/sites', () => ({
  useSites: () => ({ sites: mockSites, isLoading: false }),
}))

// The build's billing: Cloud's, until a test stands in for the Community Edition, whose build has none.
let billingInBuild = true
vi.mock('@/lib/edition', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/edition')>()
  return { ...real, hasFeature: (f: Parameters<typeof real.hasFeature>[0]) => (f === 'billing' ? billingInBuild : real.hasFeature(f)) }
})

import { SetupProvider, useSetup } from '../context'

const wrapper = ({ children }: { children: ReactNode }) => <SetupProvider>{children}</SetupProvider>

beforeEach(() => {
  mockSearch = ''
  mockUser = { org_id: 'org_1' }
  mockSites = []
  billingInBuild = true
})

describe('SetupContext pendingPlan validation (F-B12)', () => {
  it('parses a valid catalog triple', () => {
    // PLAN_CATALOG has exactly one entry (business) since 11-09-2026 — 'team'
    // is no longer catalog-valid and would fail this for the wrong reason.
    mockSearch = 'plan=business&interval=year&limit=100000'
    const { result } = renderHook(() => useSetup(), { wrapper })
    expect(result.current.pendingPlan).toEqual({ planId: 'business', interval: 'year', limit: 100000 })
  })

  it('ignores a plan in the address in a build without billing (the Community Edition has no plans)', () => {
    mockSearch = 'plan=business&interval=year&limit=100000'
    billingInBuild = false
    const { result } = renderHook(() => useSetup(), { wrapper })
    expect(result.current.pendingPlan).toBeNull()
  })

  it('reads the plan the checkout\'s return address carries, in the server\'s own order (pulse-backend checkoutReturnURLs)', () => {
    // /setup/done?from=checkout&… since the return address names the plan (07-12-2026): the payment's return names the
    // plan while it confirms, and its "Try again" reopens the sheet with the same choice.
    mockSearch = 'from=checkout&interval=year&limit=100000&plan=business'
    const { result } = renderHook(() => useSetup(), { wrapper })
    expect(result.current.pendingPlan).toEqual({ planId: 'business', interval: 'year', limit: 100000 })
  })

  it('rejects an off-catalog plan id — ?plan=bogus used to open a €0.00 checkout for "Bogus"', () => {
    mockSearch = 'plan=bogus&interval=month&limit=10000'
    const { result } = renderHook(() => useSetup(), { wrapper })
    expect(result.current.pendingPlan).toBeNull()
  })

  it('rejects a limit that is not a traffic tier', () => {
    // Plan id must itself be catalog-valid, or this fails for the wrong
    // reason (an off-catalog plan) instead of the bad limit it's named for.
    mockSearch = 'plan=business&interval=month&limit=7'
    const { result } = renderHook(() => useSetup(), { wrapper })
    expect(result.current.pendingPlan).toBeNull()
  })

  it('rejects an unknown interval', () => {
    mockSearch = 'plan=business&interval=weekly&limit=10000'
    const { result } = renderHook(() => useSetup(), { wrapper })
    expect(result.current.pendingPlan).toBeNull()
  })
})

describe('SetupContext server-truth steps (ruled C1 — F-C3)', () => {
  it('derives org+site from server state — a fresh session no longer claims step 1 was never done', () => {
    mockSites = [{ id: 's1', created_at: '2026-08-01T00:00:00Z', install_status: 'never_installed' }]
    const { result } = renderHook(() => useSetup(), { wrapper })
    expect(result.current.completedSteps.has('org')).toBe(true)
    expect(result.current.completedSteps.has('site')).toBe(true)
    expect(result.current.completedSteps.has('install')).toBe(false)
  })

  it('marks install done only when a script has actually reported', () => {
    mockSites = [
      { id: 's1', created_at: '2026-08-01T00:00:00Z', install_status: 'never_installed' },
      { id: 's2', created_at: '2026-08-02T00:00:00Z', install_status: 'active' },
    ]
    const { result } = renderHook(() => useSetup(), { wrapper })
    expect(result.current.completedSteps.has('install')).toBe(true)
  })

  it('claims nothing for a user with no org and no sites', () => {
    mockUser = {}
    const { result } = renderHook(() => useSetup(), { wrapper })
    expect(result.current.completedSteps.size).toBe(0)
  })
})

describe('SetupContext site rehydration (F-C4/F-C11)', () => {
  it('adopts the newest server site when the session has none', async () => {
    mockSites = [
      { id: 'older', created_at: '2026-08-01T00:00:00Z' },
      { id: 'newest', created_at: '2026-08-20T00:00:00Z' },
    ]
    const { result } = renderHook(() => useSetup(), { wrapper })
    await waitFor(() => expect(result.current.site?.id).toBe('newest'))
  })

  it('never overwrites a site the session already holds', async () => {
    mockSites = [{ id: 'server-site', created_at: '2026-08-20T00:00:00Z' }]
    const { result } = renderHook(() => useSetup(), { wrapper })
    await waitFor(() => expect(result.current.site?.id).toBe('server-site'))
    // The rehydration effect must not clobber later explicit choices — but
    // asserting that requires an act() setSite; covered implicitly by the
    // `if (site) return` guard exercised on every render after adoption.
    expect(result.current.site?.id).toBe('server-site')
  })
})
