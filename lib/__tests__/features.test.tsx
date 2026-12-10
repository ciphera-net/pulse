// useFeature (OPS-27): the active team's betas from GET /api/v1/me. Against the real SWR; only the
// API function and the session are stubbed.
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import { SWRConfig, useSWRConfig } from 'swr'
import { act } from '@testing-library/react'

const getMe = vi.hoisted(() => vi.fn())
const session = vi.hoisted(() => ({ user: { id: 'u1', org_id: 'org-1', role: 'owner' } as Record<string, unknown> | null }))
vi.mock('@/lib/api/me', () => ({ getMe }))
vi.mock('@/lib/auth/context', () => ({ useAuth: () => ({ user: session.user }) }))

import type { MeResponse } from '@/lib/api/me'
import { betasOf, RELEASED_FLAGS, useBetas, useFeature, useSettledFeature } from '@/lib/features'
import { SITE_PAGES, SiteScopeProvider, memberScope, type SiteScope } from '@/lib/scope/SiteScope'

const demo: SiteScope = { siteId: 'halden', mode: 'public', basePath: '/demo', pages: SITE_PAGES, demo: true, fidelity: 'full' }
const me = (teams: Array<Record<string, unknown>>) => ({ user_id: 'u1', default_team_id: 'org-1', teams })
const team = (id: string, features?: string[]) => ({
  id, name: id, slug: id, role: 'owner', onboarding_completed_at: null, last_active_at: null, joined_at: '2026-10-01T00:00:00Z',
  ...(features ? { features } : {}),
})

function Probe() {
  return <span data-testid="flag">{String(useFeature('beta-x'))}</span>
}
const mount = (scope: SiteScope = memberScope('site-1')) =>
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <SiteScopeProvider scope={scope}><Probe /></SiteScopeProvider>
    </SWRConfig>,
  )

beforeEach(() => {
  getMe.mockReset()
  session.user = { id: 'u1', org_id: 'org-1', role: 'owner' }
})
afterEach(() => cleanup())

describe('useFeature', () => {
  it('is null until /me answers, then true for the enrolled active team', async () => {
    let answer: (v: unknown) => void = () => {}
    getMe.mockReturnValue(new Promise((r) => { answer = r }))
    const { getByTestId, findByText } = mount()
    expect(getByTestId('flag').textContent).toBe('null')
    answer(me([team('org-1', ['beta-x']), team('org-2', [])]))
    expect(await findByText('true')).toBeInTheDocument()
  })

  it('is false when the flag is on for ANOTHER team only', async () => {
    getMe.mockResolvedValue(me([team('org-1', []), team('org-2', ['beta-x'])]))
    expect(await mount().findByText('false')).toBeInTheDocument()
  })

  it('follows a team switch without a second request', async () => {
    getMe.mockResolvedValue(me([team('org-1', []), team('org-2', ['beta-x'])]))
    const view = mount()
    expect(await view.findByText('false')).toBeInTheDocument()
    session.user = { id: 'u1', org_id: 'org-2', role: 'owner' }
    view.rerender(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <SiteScopeProvider scope={memberScope('site-1')}><Probe /></SiteScopeProvider>
      </SWRConfig>,
    )
    expect(await view.findByText('true')).toBeInTheDocument()
  })

  it('reads a response without `features` (an older backend) as off', async () => {
    getMe.mockResolvedValue(me([team('org-1')]))
    expect(await mount().findByText('false')).toBeInTheDocument()
  })

  it('stays null, so the screen stays closed, when /me fails', async () => {
    getMe.mockRejectedValue(new Error('boom'))
    const { getByTestId } = mount()
    await new Promise((r) => setTimeout(r, 30))
    expect(getByTestId('flag').textContent).toBe('null')
  })

  it('asks nothing and offers no beta on a public page', async () => {
    getMe.mockResolvedValue(me([team('org-1', ['beta-x'])]))
    const { getByTestId } = mount(demo)
    await new Promise((r) => setTimeout(r, 30))
    expect(getMe).not.toHaveBeenCalled()
    expect(getByTestId('flag').textContent).toBe('false')
  })

  it('is true for a released flag on every page, a public one included, and asks nothing', async () => {
    function Released() {
      return <span data-testid="released">{String(useFeature('new-search'))}</span>
    }
    expect(RELEASED_FLAGS.has('new-search')).toBe(true)
    for (const scope of [demo, memberScope('site-1')]) {
      getMe.mockReset()
      const view = render(
        <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
          <SiteScopeProvider scope={scope}><Released /></SiteScopeProvider>
        </SWRConfig>,
      )
      expect(view.getByTestId('released').textContent).toBe('true')
      await new Promise((r) => setTimeout(r, 30))
      expect(getMe).not.toHaveBeenCalled()
      cleanup()
    }
  })
})

// The list of betas, from /me's `betas` (pulse-backend's internal/features/betas.json).
const BETA_LIST = [
  { flag: 'ga4-import', name: 'Google Analytics import' },
  { flag: 'barry-watchers', name: 'Changes Analyst noticed' },
]

function Names() {
  const betas = useBetas()
  return <span data-testid="betas">{betas === null ? 'null' : betas.map((b) => b.name).join('|')}</span>
}
const mountNames = (scope: SiteScope = memberScope('site-1')) =>
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <SiteScopeProvider scope={scope}><Names /></SiteScopeProvider>
    </SWRConfig>,
  )

describe('useBetas', () => {
  it("is null until /me answers, then /me's list in its order", async () => {
    let answer: (v: unknown) => void = () => {}
    getMe.mockReturnValue(new Promise((r) => { answer = r }))
    const { getByTestId, findByText } = mountNames()
    expect(getByTestId('betas').textContent).toBe('null')
    answer({ ...me([team('org-1')]), betas: BETA_LIST })
    expect(await findByText('Google Analytics import|Changes Analyst noticed')).toBeInTheDocument()
  })

  it('stays null for an answer without the list (an older backend)', async () => {
    getMe.mockResolvedValue(me([team('org-1', ['beta-x'])]))
    const { getByTestId } = mountNames()
    await new Promise((r) => setTimeout(r, 30))
    expect(getMe).toHaveBeenCalled()
    expect(getByTestId('betas').textContent).toBe('null')
  })

  it('asks nothing on a public page', async () => {
    getMe.mockResolvedValue({ ...me([team('org-1')]), betas: BETA_LIST })
    const { getByTestId } = mountNames(demo)
    await new Promise((r) => setTimeout(r, 30))
    expect(getMe).not.toHaveBeenCalled()
    expect(getByTestId('betas').textContent).toBe('null')
  })
})

describe('betasOf', () => {
  const answer = (betas: unknown) => ({ ...me([]), betas }) as unknown as MeResponse

  it("keeps /me's list in its order", () => {
    expect(betasOf(answer(BETA_LIST))).toEqual(BETA_LIST)
    expect(betasOf(answer([...BETA_LIST].reverse()))).toEqual([...BETA_LIST].reverse())
    expect(betasOf(answer([]))).toEqual([])
  })

  it('reads anything but an array of betas, each with a flag and a name, as not known', () => {
    const bad = [
      undefined, null, 'ga4-import', { 'ga4-import': 'Google Analytics import' }, [null], [BETA_LIST[0], { flag: 'x' }],
      [{ flag: 'x', name: '' }], [{ flag: ' ', name: 'X' }], [{ flag: 'x', name: 7 }], [['x', 'X']],
    ]
    for (const betas of bad) expect(betasOf(answer(betas)), JSON.stringify(betas)).toBeNull()
  })
})

// useSettledFeature: the frame of the new team's screens (R83) must not unmount while /me is read again after a team
// switch empties every cached read (lib/swr/org-switch.ts).
describe('useSettledFeature', () => {
  let clearAll: () => Promise<unknown> = async () => {}
  function SettledProbe() {
    const { mutate } = useSWRConfig()
    // In an effect, not during render: a component must not reassign a variable outside it while rendering.
    React.useEffect(() => {
      clearAll = () => mutate(() => true, undefined, { revalidate: true })
    }, [mutate])
    return <span data-testid="settled">{String(useSettledFeature('beta-x'))}</span>
  }
  const mountSettled = () =>
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <SiteScopeProvider scope={memberScope('site-1')}><SettledProbe /></SiteScopeProvider>
      </SWRConfig>,
    )

  it('is null before the first answer, like useFeature', async () => {
    getMe.mockReturnValue(new Promise(() => {}))
    expect(mountSettled().getByTestId('settled').textContent).toBe('null')
  })

  it('holds its answer while /me is read again, then takes the new one', async () => {
    getMe.mockResolvedValueOnce(me([team('org-1', ['beta-x'])]))
    const view = mountSettled()
    expect(await view.findByText('true')).toBeInTheDocument()
    let answer: (v: unknown) => void = () => {}
    getMe.mockReturnValueOnce(new Promise((r) => { answer = r }))
    session.user = { id: 'u1', org_id: 'org-2', role: 'owner' }
    await act(async () => { void clearAll() })
    view.rerender(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <SiteScopeProvider scope={memberScope('site-1')}><SettledProbe /></SiteScopeProvider>
      </SWRConfig>,
    )
    expect(view.getByTestId('settled').textContent).toBe('true')
    await act(async () => answer(me([team('org-1', ['beta-x']), team('org-2', [])])))
    expect(await view.findByText('false')).toBeInTheDocument()
  })
})

