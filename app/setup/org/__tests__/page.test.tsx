import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { SWRConfig } from 'swr'

// --- Mocks ---------------------------------------------------------------
// Deliberately NOT mocked: swr and @/lib/swr/org-switch. The first version of
// the org-switch cache fix used the GLOBAL mutate, which never touches the
// app's custom SWR cache provider — and its unit test mocked the purge module,
// so a fix that cleared a cache nothing reads passed green while the stale-org
// bug survived on staging. This test seeds a REAL provider cache and asserts
// the entry is actually gone.

const mockPush = vi.fn()
let search = ''
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  useSearchParams: () => new URLSearchParams(search),
}))
// The setup flow's beta (R83): off for today's form; the new screen is CreateTeam's own test.
let flowOn: boolean | null = false
vi.mock('@/lib/features', () => ({ useFeature: () => flowOn }))
vi.mock('@/components/setup-flow/CreateTeam', () => ({ CreateTeamPage: () => <div data-testid="create-team" /> }))

const login = vi.fn()
vi.mock('@/lib/auth/context', () => ({
  useAuth: () => ({ user: { org_id: 'org_old', display_name: 'QA' }, login }),
}))

const setOrg = vi.fn()
const completeStep = vi.fn()
vi.mock('@/lib/setup/context', () => ({
  useSetup: () => ({ setOrg, completeStep }),
}))

vi.mock('@/lib/api/organization', () => ({
  createOrganization: vi.fn().mockResolvedValue({ id: 'org_new' }),
}))

vi.mock('@/app/actions/auth', () => ({
  setActiveTeamAction: vi.fn().mockResolvedValue({ success: true }),
}))

const { apiRequest, setActiveTeam } = vi.hoisted(() => ({
  apiRequest: vi.fn().mockResolvedValue({ id: 'u1', email: 'qa@x', totp_enabled: false, org_id: 'org_new' }),
  setActiveTeam: vi.fn(),
}))
vi.mock('@/lib/api/client', () => ({
  default: apiRequest,
  setActiveTeam,
}))

// Fix 3 (PULSE-89 review): the new team's role comes from Pulse's own /me,
// never from Ciphera ID's /auth/user/me response (the `apiRequest` mock
// above, which deliberately carries no `role`).
const { getMe, teamRole } = vi.hoisted(() => ({
  getMe: vi.fn().mockResolvedValue({ user_id: 'u1', teams: [{ id: 'org_new', role: 'owner' }], default_team_id: 'org_new' }),
  teamRole: vi.fn().mockReturnValue('owner'),
}))
vi.mock('@/lib/api/me', () => ({ getMe, teamRole }))

vi.mock('@/lib/welcomeAnalytics', () => ({
  trackWelcomeWorkspaceCreated: vi.fn(),
}))

vi.mock('@ciphera-net/facet', () => ({
  Button: ({ children, ...props }: any) => <button {...props}>{children}</button>,
  Input: (props: any) => <input {...props} />,
  toast: { success: vi.fn(), error: vi.fn() },
  getAuthErrorMessage: () => 'error',
  PlusIcon: () => <span />,
}))

import SetupOrgPage from '../page'

beforeEach(() => {
  mockPush.mockClear()
  apiRequest.mockClear()
  setActiveTeam.mockClear()
  getMe.mockClear()
  teamRole.mockClear()
})

describe('SetupOrgPage org creation', () => {
  it('purges the PROVIDER-SCOPED SWR cache before navigating', async () => {
    // Seed the cache the way the app would have it mid-session: the OLD org's
    // sites, the exact rows that rendered as "Pick up where you left off" on
    // the fresh org (measured on staging, 25-08).
    const cache = new Map()
    cache.set('sites', { data: [{ id: 'old-site', domain: 'old.example.com', created_at: '2026-07-18' }] })
    cache.set('subscription', { data: { plan_id: 'solo' } })

    render(
      <SWRConfig value={{ provider: () => cache }}>
        <SetupOrgPage />
      </SWRConfig>,
    )
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Fresh Org' } })
    fireEvent.click(screen.getByRole('button', { name: /Create/i }))

    await waitFor(() => expect(mockPush).toHaveBeenCalled())
    // The session now points at the new org — the old org's cached facts must
    // be GONE from the provider cache, not merely marked for revalidation.
    expect(cache.get('sites')?.data).toBeUndefined()
    expect(cache.get('subscription')?.data).toBeUndefined()
  })

  it('sets the new team as active BEFORE anything is fetched under it', async () => {
    // pulse-api scopes a request by the X-Pulse-Team header (Phase 2,
    // PULSE-89). Until pulse#730 this page stored the cookie too late, so the
    // profile fetch and the site step's listSites() went out scoped to the
    // org the session WAS on.
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <SetupOrgPage />
      </SWRConfig>,
    )
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Fresh Org' } })
    fireEvent.click(screen.getByRole('button', { name: /Create/i }))

    await waitFor(() => expect(mockPush).toHaveBeenCalled())
    expect(setActiveTeam).toHaveBeenCalledWith('org_new')
    expect(setActiveTeam.mock.invocationCallOrder[0]).toBeLessThan(apiRequest.mock.invocationCallOrder[0])
  })

  // Fix 3 (PULSE-89 review).
  it("takes the new team's role from Pulse's own /me, never from Ciphera ID's /auth/user/me", async () => {
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <SetupOrgPage />
      </SWRConfig>,
    )
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Fresh Org' } })
    fireEvent.click(screen.getByRole('button', { name: /Create/i }))

    await waitFor(() => expect(mockPush).toHaveBeenCalled())
    expect(getMe).toHaveBeenCalled()
    expect(teamRole).toHaveBeenCalledWith(expect.anything(), 'org_new')
    // The apiRequest mock's /auth/user/me answer carries no `role` at all —
    // if this came from there it could only ever be undefined.
    expect(login).toHaveBeenCalledWith(expect.objectContaining({ org_id: 'org_new', role: 'owner' }))
  })

  it('leaves role undefined when /me fails, rather than falling back to a guess', async () => {
    getMe.mockRejectedValueOnce(new Error('network'))

    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <SetupOrgPage />
      </SWRConfig>,
    )
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Fresh Org' } })
    fireEvent.click(screen.getByRole('button', { name: /Create/i }))

    await waitFor(() => expect(mockPush).toHaveBeenCalled())
    expect(login).toHaveBeenCalledWith(expect.objectContaining({ org_id: 'org_new', role: undefined }))
  })
})

// "Create team" in the user menu leads here (PULSE-59, W1 = Team).
describe('SetupOrgPage copy', () => {
  it('asks to create a team, named as a team, never a workspace', () => {
    const { container } = render(<SWRConfig value={{ provider: () => new Map() }}><SetupOrgPage /></SWRConfig>)
    expect(screen.getByRole('heading', { name: 'Create a team' })).toBeTruthy()
    expect(screen.getByLabelText('Team name')).toHaveValue("QA's team")
    expect(screen.getByRole('button', { name: 'Create team' })).toBeTruthy()
    expect(container.textContent).not.toMatch(/workspace|organi[sz]ation/i)
  })
})

// The new screen for a team with the setup flow's beta, only on "Create team"'s own address (?new=1).
describe('SetupOrgPage and the setup flow', () => {
  afterEach(() => {
    search = ''
    flowOn = false
  })
  it('draws the new screen with the beta on ?new=1', () => {
    search = 'new=1'
    flowOn = true
    render(<SWRConfig value={{ provider: () => new Map() }}><SetupOrgPage /></SWRConfig>)
    expect(screen.getByTestId('create-team')).toBeTruthy()
  })
  it("keeps today's form without the beta, and with it while the beta is not known", () => {
    search = 'new=1'
    for (const state of [false, null]) {
      flowOn = state
      const { unmount } = render(<SWRConfig value={{ provider: () => new Map() }}><SetupOrgPage /></SWRConfig>)
      expect(screen.queryByTestId('create-team')).toBeNull()
      expect(screen.getByRole('heading', { name: 'Create a team' })).toBeTruthy()
      unmount()
    }
  })
  it("keeps today's form with the beta when the address does not ask for a new team", () => {
    flowOn = true
    render(<SWRConfig value={{ provider: () => new Map() }}><SetupOrgPage /></SWRConfig>)
    expect(screen.queryByTestId('create-team')).toBeNull()
  })
})

