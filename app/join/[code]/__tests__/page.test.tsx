import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { SWRConfig } from 'swr'

// The /join/[code] public preview (PULSE-92 Phase 5): the unauthenticated
// preview fetch moved off Ciphera ID onto Pulse's own invite-links route, same
// 410/404 handling as before; a failed post-accept activateTeam is now logged
// rather than swallowed.

const h = vi.hoisted(() => {
  class ApiError extends Error {
    status: number
    data?: Record<string, unknown>
    constructor(message: string, status: number, data?: Record<string, unknown>) {
      super(message)
      this.status = status
      this.data = data
    }
  }
  return {
    ApiError,
    PULSE_API: 'https://api.pulse.example.test',
    code: 'abc123',
    user: null as { id: string; email: string } | null,
    authLoading: false,
    acceptInviteLink: vi.fn(),
    initiateOAuthFlow: vi.fn(),
    initiateSignupFlow: vi.fn(),
    rememberReturnTarget: vi.fn(),
    activateTeam: vi.fn(async (..._args: unknown[]) => {}),
    logError: vi.fn(),
    assign: vi.fn(),
    // The setup flow's beta for the current team, as useSettledFeature answers it (null: /me not read yet).
    beta: false as boolean | null,
    getMe: vi.fn(),
  }
})
const PULSE_API = h.PULSE_API

vi.mock('next/navigation', () => ({ useParams: () => ({ code: h.code }) }))
vi.mock('@/lib/auth/context', () => ({
  useAuth: () => ({ user: h.user, loading: h.authLoading }),
}))
vi.mock('@/lib/api/organization', () => ({
  acceptInviteLink: (...a: unknown[]) => h.acceptInviteLink(...a),
}))
vi.mock('@/lib/api/oauth', () => ({
  initiateOAuthFlow: (...a: unknown[]) => h.initiateOAuthFlow(...a),
  initiateSignupFlow: (...a: unknown[]) => h.initiateSignupFlow(...a),
}))
vi.mock('@/lib/api/client', () => ({
  API_URL: h.PULSE_API,
  ApiError: h.ApiError,
}))
vi.mock('@/lib/auth/return-target', () => ({
  rememberReturnTarget: (...a: unknown[]) => h.rememberReturnTarget(...a),
}))
vi.mock('@/lib/auth/switchOrganization', () => ({
  activateTeam: (...a: unknown[]) => h.activateTeam(...a),
}))
vi.mock('@/lib/utils/logger', () => ({ logger: { error: (...a: unknown[]) => h.logError(...a), warn: vi.fn() } }))
vi.mock('@/lib/features', () => ({ ME_KEY: '/api/v1/me', useSettledFeature: () => h.beta }))
vi.mock('@/lib/api/me', () => ({ getMe: () => h.getMe() }))
// The new sheet (R133, J1) has its own tests (components/setup-flow/__tests__/JoinSheet.test.tsx): here it is a mark.
vi.mock('@/components/setup-flow/JoinSheet', () => ({
  JoinSheetPage: ({ code }: { code: string }) => <div data-testid="join-sheet">{code}</div>,
}))

import JoinPage from '../page'

const draw = () =>
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <JoinPage />
    </SWRConfig>,
  )

beforeEach(() => {
  vi.clearAllMocks()
  h.code = 'abc123'
  h.user = { id: 'u1', email: 'a@b.c' }
  h.authLoading = false
  h.beta = false
  h.getMe.mockResolvedValue({ user_id: 'u1', teams: [], default_team_id: null })
  h.activateTeam.mockResolvedValue(undefined)
  Object.defineProperty(window, 'location', {
    value: { origin: 'https://pulse.ciphera.net', assign: h.assign, href: '' },
    writable: true,
  })
})
afterEach(() => vi.clearAllMocks())

function jsonResponse(status: number, body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }))
}

describe('the public preview fetch goes to Pulse', () => {
  it('fetches the invite-link preview from Pulse (API_URL), not Ciphera ID', async () => {
    const fetchSpy = vi.fn().mockReturnValue(jsonResponse(200, {
      organization_name: 'Acme', organization_id: 'org1', role: 'member', name: 'Engineering invite',
    }))
    vi.stubGlobal('fetch', fetchSpy)

    draw()

    await waitFor(() => expect(screen.getByText("You've been invited")).toBeInTheDocument())
    expect(fetchSpy).toHaveBeenCalledWith(`${PULSE_API}/api/v1/invite-links/abc123`)
  })

  it('reads the 410 reason the same way as before', async () => {
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(jsonResponse(410, { reason: 'revoked' })))

    draw()

    await waitFor(() => expect(screen.getByText('This invite link has been revoked by an admin.')).toBeInTheDocument())
  })

  it('treats a non-410 failure as not found', async () => {
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(jsonResponse(404, {})))

    draw()

    await waitFor(() => expect(screen.getByText('Link not found')).toBeInTheDocument())
  })
})

describe('a failed post-accept team switch is logged, not swallowed', () => {
  function validPreview() {
    return jsonResponse(200, { organization_name: 'Acme', organization_id: 'org1', role: 'member', name: 'Engineering invite' })
  }

  it('logs the activateTeam failure and still lands on the dashboard', async () => {
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(validPreview()))
    h.acceptInviteLink.mockResolvedValue({ organization_id: 'org1' })
    h.activateTeam.mockRejectedValueOnce(new Error('could not switch'))

    draw()
    await waitFor(() => expect(screen.getByRole('button', { name: /Join Acme/i })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /Join Acme/i }))

    await waitFor(() => expect(h.logError).toHaveBeenCalledWith(
      'Could not switch into the joined team',
      expect.any(Error),
    ))
    expect(window.location.href).toBe('/')
  })

  it('still lands on the dashboard when the team switch succeeds', async () => {
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(validPreview()))
    h.acceptInviteLink.mockResolvedValue({ organization_id: 'org1' })

    draw()
    await waitFor(() => expect(screen.getByRole('button', { name: /Join Acme/i })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /Join Acme/i }))

    await waitFor(() => expect(window.location.href).toBe('/'))
    expect(h.logError).not.toHaveBeenCalled()
  })
})

describe('already a member (409)', () => {
  it('shows the already-member state with the org name from the preview', async () => {
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(jsonResponse(200, {
      organization_name: 'Acme', organization_id: 'org1', role: 'member', name: 'Engineering invite',
    })))
    h.acceptInviteLink.mockRejectedValue(new h.ApiError('Conflict', 409))

    draw()
    await waitFor(() => expect(screen.getByRole('button', { name: /Join Acme/i })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /Join Acme/i }))

    await waitFor(() => expect(screen.getByText("You're already a member")).toBeInTheDocument())
    expect(screen.getByText('Acme')).toBeInTheDocument()
    // Never actually switched or navigated — this is a stop, not a success.
    expect(h.activateTeam).not.toHaveBeenCalled()
  })
})

describe('signed out', () => {
  it('remembers the return target and starts sign-in instead of accepting', async () => {
    h.user = null
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(jsonResponse(200, {
      organization_name: 'Acme', organization_id: 'org1', role: 'member', name: 'Engineering invite',
    })))

    draw()
    await waitFor(() => expect(screen.getByRole('button', { name: /Sign in to join/i })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /Sign in to join/i }))

    await waitFor(() => expect(h.initiateOAuthFlow).toHaveBeenCalled())
    expect(h.rememberReturnTarget).toHaveBeenCalledWith('/join/abc123')
    // Never reached the accept call at all — there was no session to accept with.
    expect(h.acceptInviteLink).not.toHaveBeenCalled()
  })

  it('a 401 from accept (session died mid-click) is treated the same as signed out', async () => {
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(jsonResponse(200, {
      organization_name: 'Acme', organization_id: 'org1', role: 'member', name: 'Engineering invite',
    })))
    h.acceptInviteLink.mockRejectedValue(new h.ApiError('Unauthorized', 401))

    draw()
    await waitFor(() => expect(screen.getByRole('button', { name: /Join Acme/i })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /Join Acme/i }))

    await waitFor(() => expect(h.initiateOAuthFlow).toHaveBeenCalled())
    expect(h.rememberReturnTarget).toHaveBeenCalledWith('/join/abc123')
  })
})

describe('the gate: who gets the new sheet (R137)', () => {
  const preview = () => vi.stubGlobal('fetch', vi.fn().mockReturnValue(jsonResponse(200, {
    organization_name: 'Acme', organization_id: 'org1', role: 'member', name: 'Engineering invite',
  })))

  it("a signed-in person whose team has the setup flow's beta gets the sheet", async () => {
    h.beta = true
    preview()
    draw()
    expect((await screen.findByTestId('join-sheet')).textContent).toBe('abc123')
    expect(screen.queryByText("You've been invited")).toBeNull()
  })

  it("a signed-out person keeps today's page, whatever a flag says", async () => {
    h.user = null
    h.beta = true
    preview()
    draw()
    expect(await screen.findByRole('button', { name: /Sign in to join/i })).toBeTruthy()
    expect(screen.queryByTestId('join-sheet')).toBeNull()
    expect(h.getMe).not.toHaveBeenCalled()
  })

  it("a team without the beta, or a person with no team yet, keeps today's page", async () => {
    h.beta = false
    preview()
    draw()
    expect(await screen.findByText("You've been invited")).toBeTruthy()
    expect(screen.queryByTestId('join-sheet')).toBeNull()
  })

  it('waits on the loading screen while the beta is not known', async () => {
    h.beta = null
    h.getMe.mockReturnValue(new Promise(() => {}))
    preview()
    draw()
    expect(screen.getByText('Pulse is checking this invite link')).toBeTruthy()
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByTestId('join-sheet')).toBeNull()
    expect(screen.queryByText("You've been invited")).toBeNull()
  })

  it("a /me that failed keeps today's page instead of waiting for ever", async () => {
    h.beta = null
    h.getMe.mockRejectedValue(new Error('down'))
    preview()
    draw()
    expect(await screen.findByText("You've been invited")).toBeTruthy()
    expect(screen.queryByTestId('join-sheet')).toBeNull()
  })

  it('waits while the session is read', () => {
    h.authLoading = true
    h.beta = true
    preview()
    draw()
    expect(screen.getByText('Pulse is checking this invite link')).toBeTruthy()
    expect(screen.queryByTestId('join-sheet')).toBeNull()
  })
})

describe("today's page, signed out: the sign-in never leaves the button dead (finding 7)", () => {
  it('a second press starts the sign-in again', async () => {
    h.user = null
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(jsonResponse(200, {
      organization_name: 'Acme', organization_id: 'org1', role: 'member', name: 'Engineering invite',
    })))
    draw()
    const button = await screen.findByRole('button', { name: /Sign in to join/i })
    fireEvent.click(button)
    fireEvent.click(button)
    await waitFor(() => expect(h.initiateOAuthFlow).toHaveBeenCalledTimes(2))
  })

  it('the sign-up carries no invitation: today\'s page keeps its sign-up until the release', async () => {
    h.user = null
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(jsonResponse(200, {
      organization_name: 'Acme', organization_id: 'org1', role: 'member', name: 'Engineering invite',
    })))
    draw()
    fireEvent.click(await screen.findByRole('button', { name: /Sign up/i }))
    await waitFor(() => expect(h.initiateSignupFlow).toHaveBeenCalledTimes(1))
    expect(h.initiateSignupFlow).toHaveBeenCalledWith(undefined, { from: 'invite' })
  })
})
