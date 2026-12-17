import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

// pulse#730: the order of the workspace switch is the contract —
// preference recorded → refresh (which owns the cache purge) → navigate —
// and nothing cache-wide runs after refresh().
//
// 01-12-2026 (Pulse/docs/audits/01-12-2026-dashboard-error-after-team-switch.md): the menu now LEAVES the page for
// Your Sites first and switches once that page is on screen, so the purge in refresh() never refetches a site's reads
// under a team that does not own the site. The order within the switch is unchanged.

const h = vi.hoisted(() => {
  const order: string[] = []
  return {
    order,
    pathname: '/sites',
    push: vi.fn((path: string) => { order.push(`router.push ${path}`) }),
    refresh: vi.fn(async () => { order.push('auth.refresh') }),
    setActiveTeamAction: vi.fn<(id: string | null) => Promise<{ success: boolean }>>(async () => { order.push('setActiveTeamAction'); return { success: true } }),
    setActiveTeam: vi.fn((id: string | null) => { order.push(`setActiveTeam ${id}`) }),
    error: vi.fn(),
    warn: vi.fn(),
    // One stable object: the hook's org-list effect depends on `auth.user`, and
    // a fresh object per render would re-run it (and re-render) forever.
    user: { id: 'u1', email: '', totp_enabled: false, org_id: 'org_a' },
  }
})

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: h.push, refresh: vi.fn() }),
  usePathname: () => h.pathname,
}))
vi.mock('@/lib/auth/context', () => ({
  useAuth: () => ({ user: h.user, refresh: h.refresh }),
}))
vi.mock('@/lib/swr/organizations', () => ({
  useUserOrganizations: () => ({ organizations: [], error: null }),
}))
vi.mock('@/app/actions/auth', () => ({ setActiveTeamAction: h.setActiveTeamAction }))
vi.mock('@/lib/api/client', () => ({ setActiveTeam: h.setActiveTeam }))
vi.mock('@/lib/utils/logger', () => ({ logger: { error: h.error, warn: h.warn, info: vi.fn(), debug: vi.fn() } }))

import { useOrgSwitcher, LEAVE_PAGE_TIMEOUT_MS } from '@/lib/hooks/useOrgSwitcher'
import { isTeamSwitchPending } from '@/lib/auth/teamSwitchPending'

const SWITCH = (id: string) => ['setActiveTeamAction', `setActiveTeam ${id}`, 'auth.refresh']

beforeEach(() => {
  h.order.length = 0
  h.pathname = '/sites'
  for (const fn of [h.push, h.refresh, h.setActiveTeamAction, h.setActiveTeam, h.error, h.warn]) fn.mockClear()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useOrgSwitcher.switchOrganization on Your Sites', () => {
  it('records the preference, THEN refreshes (the purge), and stays: it is already home', async () => {
    const { result } = renderHook(() => useOrgSwitcher())

    await act(async () => { await result.current.switchOrganization('org_b') })

    expect(h.order).toEqual(SWITCH('org_b'))
    expect(h.setActiveTeamAction).toHaveBeenCalledWith('org_b')
    expect(h.push).not.toHaveBeenCalled()
    expect(h.error).not.toHaveBeenCalled()
  })

  it('stops when the preference could not be persisted — no refresh, no navigation', async () => {
    h.setActiveTeamAction.mockImplementationOnce(async () => {
      h.order.push('setActiveTeamAction')
      throw new Error('cookie store unavailable')
    })
    const { result } = renderHook(() => useOrgSwitcher())

    await act(async () => { await result.current.switchOrganization('org_b') })

    expect(h.order).toEqual(['setActiveTeamAction'])
    expect(h.setActiveTeam).not.toHaveBeenCalled()
    expect(h.refresh).not.toHaveBeenCalled()
    expect(h.push).not.toHaveBeenCalled()
    expect(h.error).toHaveBeenCalledTimes(1)
  })

  it('does nothing for a null workspace id', async () => {
    const { result } = renderHook(() => useOrgSwitcher())

    await act(async () => { await result.current.switchOrganization(null) })

    expect(h.order).toEqual([])
  })
})

describe('useOrgSwitcher.switchOrganization on a site page', () => {
  it('goes to Your Sites FIRST and switches only once that page is on screen', async () => {
    h.pathname = '/sites/00000000-0000-4000-8000-000000000001'
    const { result, rerender } = renderHook(() => useOrgSwitcher())

    let done: Promise<void> | undefined
    await act(async () => { done = result.current.switchOrganization('org_b') })

    // Nothing of the switch yet: the site's reads are still mounted, under the team that owns them.
    expect(h.order).toEqual(['router.push /sites'])
    expect(h.setActiveTeam).not.toHaveBeenCalled()

    h.pathname = '/sites'
    // The page change commits in one act (its effect settles the wait), the switch finishes in the next: one act
    // awaiting both would deadlock, since act flushes effects only when its callback returns.
    await act(async () => { rerender() })
    await act(async () => { await done })

    expect(h.order).toEqual(['router.push /sites', ...SWITCH('org_b')])
    expect(h.warn).not.toHaveBeenCalled()
  })

  it('leaves any page that is not Your Sites (a settings page reads the active site too)', async () => {
    h.pathname = '/settings/site/general'
    const { result, rerender } = renderHook(() => useOrgSwitcher())

    let done: Promise<void> | undefined
    await act(async () => { done = result.current.switchOrganization('org_b') })
    expect(h.order).toEqual(['router.push /sites'])

    h.pathname = '/sites'
    // The page change commits in one act (its effect settles the wait), the switch finishes in the next: one act
    // awaiting both would deadlock, since act flushes effects only when its callback returns.
    await act(async () => { rerender() })
    await act(async () => { await done })
    expect(h.order).toEqual(['router.push /sites', ...SWITCH('org_b')])
  })

  it('switches anyway when Your Sites does not open in time, then goes home as before', async () => {
    vi.useFakeTimers()
    h.pathname = '/sites/00000000-0000-4000-8000-000000000001'
    const { result } = renderHook(() => useOrgSwitcher())

    let done: Promise<void> | undefined
    await act(async () => { done = result.current.switchOrganization('org_b') })
    expect(h.order).toEqual(['router.push /sites'])

    await act(async () => { vi.advanceTimersByTime(LEAVE_PAGE_TIMEOUT_MS - 1) })
    expect(h.setActiveTeam).not.toHaveBeenCalled()

    await act(async () => { vi.advanceTimersByTime(1); await done })
    expect(h.order).toEqual(['router.push /sites', ...SWITCH('org_b'), 'router.push /'])
    expect(h.warn).toHaveBeenCalledTimes(1)
  })

  it('a second click supersedes the first: only the last team clicked is switched to', async () => {
    vi.useFakeTimers()
    h.pathname = '/sites/00000000-0000-4000-8000-000000000001'
    const { result, rerender } = renderHook(() => useOrgSwitcher())

    let first: Promise<void> | undefined
    let second: Promise<void> | undefined
    await act(async () => { first = result.current.switchOrganization('org_b') })
    await act(async () => { second = result.current.switchOrganization('org_c') })
    await act(async () => { await first })

    h.pathname = '/sites'
    await act(async () => { rerender() })
    await act(async () => { await second })
    // The first wait's timer must not switch to org_b later.
    await act(async () => { vi.advanceTimersByTime(LEAVE_PAGE_TIMEOUT_MS * 2) })

    expect(h.setActiveTeam).toHaveBeenCalledTimes(1)
    expect(h.setActiveTeam).toHaveBeenCalledWith('org_c')
    expect(h.order).toEqual(['router.push /sites', 'router.push /sites', ...SWITCH('org_c')])
  })
})

// 02-12-2026: Your Sites rendered under the team being LEFT and its one-site rule opened that team's only site, where
// the switch then landed ("This site is in <team>" with the dashboard's toast). The menu announces its switch from the
// click until the switch has settled, and Your Sites makes no redirect while it is announced
// (lib/auth/teamSwitchPending.ts; Pulse/docs/audits/01-12-2026-dashboard-error-after-team-switch.md, "02-12").
describe('useOrgSwitcher announces its switch to Your Sites', () => {
  it('from the click, through the leave and the purge, until the switch has settled', async () => {
    h.pathname = '/sites/00000000-0000-4000-8000-000000000001'
    const seen: string[] = []
    h.push.mockImplementationOnce((path: string) => { h.order.push(`router.push ${path}`); seen.push(`push ${isTeamSwitchPending()}`) })
    h.refresh.mockImplementationOnce(async () => { h.order.push('auth.refresh'); seen.push(`purge ${isTeamSwitchPending()}`) })
    const { result, rerender } = renderHook(() => useOrgSwitcher())

    let done: Promise<void> | undefined
    await act(async () => { done = result.current.switchOrganization('org_b') })
    expect(isTeamSwitchPending()).toBe(true)

    h.pathname = '/sites'
    await act(async () => { rerender() })
    await act(async () => { await done })

    // Up when Your Sites is opened and still up when the cache is cleared; down once the switch has settled.
    expect(seen).toEqual(['push true', 'purge true'])
    expect(isTeamSwitchPending()).toBe(false)
  })

  it('comes down when the switch fails', async () => {
    h.setActiveTeamAction.mockImplementationOnce(async () => { throw new Error('cookie store unavailable') })
    const { result } = renderHook(() => useOrgSwitcher())

    await act(async () => { await result.current.switchOrganization('org_b') })

    expect(h.error).toHaveBeenCalledTimes(1)
    expect(isTeamSwitchPending()).toBe(false)
  })

  it('stays up while a superseded click hands over to the next one, then comes down', async () => {
    vi.useFakeTimers()
    h.pathname = '/sites/00000000-0000-4000-8000-000000000001'
    const { result, rerender } = renderHook(() => useOrgSwitcher())

    let first: Promise<void> | undefined
    let second: Promise<void> | undefined
    await act(async () => { first = result.current.switchOrganization('org_b') })
    await act(async () => { second = result.current.switchOrganization('org_c') })
    await act(async () => { await first })
    // The first click is over, the second is still on its way to Your Sites.
    expect(isTeamSwitchPending()).toBe(true)

    h.pathname = '/sites'
    await act(async () => { rerender() })
    await act(async () => { await second })
    expect(isTeamSwitchPending()).toBe(false)
  })
})
