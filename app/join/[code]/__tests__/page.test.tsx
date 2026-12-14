import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { SWRConfig } from 'swr'

// /join/[code]: a signed-in person gets the invitation sheet (R133, J1; R137), and a signed-out person the plain page,
// which signs them in or up and brings them back. The plain page's public preview (PULSE-92 Phase 5) reads Pulse's own
// invite-links route, with the 410/404 handling it always had.

const h = vi.hoisted(() => ({
  PULSE_API: 'https://api.pulse.example.test',
  code: 'abc123',
  user: null as { id: string; email: string } | null,
  authLoading: false,
  initiateOAuthFlow: vi.fn(),
  initiateSignupFlow: vi.fn(),
  rememberReturnTarget: vi.fn(),
}))
const PULSE_API = h.PULSE_API

vi.mock('next/navigation', () => ({ useParams: () => ({ code: h.code }) }))
vi.mock('@/lib/auth/context', () => ({
  useAuth: () => ({ user: h.user, loading: h.authLoading }),
}))
vi.mock('@/lib/api/oauth', () => ({
  initiateOAuthFlow: (...a: unknown[]) => h.initiateOAuthFlow(...a),
  initiateSignupFlow: (...a: unknown[]) => h.initiateSignupFlow(...a),
}))
vi.mock('@/lib/api/client', () => ({ API_URL: h.PULSE_API }))
vi.mock('@/lib/auth/return-target', () => ({
  rememberReturnTarget: (...a: unknown[]) => h.rememberReturnTarget(...a),
}))
// The sheet (R133, J1) has its own tests (components/setup-flow/__tests__/JoinSheet.test.tsx): here it is a mark.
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
  h.user = null
  h.authLoading = false
})
afterEach(() => vi.clearAllMocks())

function jsonResponse(status: number, body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }))
}
const preview = () => vi.stubGlobal('fetch', vi.fn().mockReturnValue(jsonResponse(200, {
  organization_name: 'Acme', organization_id: 'org1', role: 'member', name: 'Engineering invite',
})))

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

describe('signed out', () => {
  it('remembers the return target and starts sign-in', async () => {
    preview()

    draw()
    await waitFor(() => expect(screen.getByRole('button', { name: /Sign in to join/i })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /Sign in to join/i }))

    await waitFor(() => expect(h.initiateOAuthFlow).toHaveBeenCalled())
    expect(h.rememberReturnTarget).toHaveBeenCalledWith('/join/abc123')
  })
})

describe('the gate: who gets the sheet (R137)', () => {
  it('a signed-in person gets the sheet', async () => {
    h.user = { id: 'u1', email: 'a@b.c' }
    preview()
    draw()
    expect((await screen.findByTestId('join-sheet')).textContent).toBe('abc123')
    expect(screen.queryByText("You've been invited")).toBeNull()
  })

  it('a signed-out person gets the plain page', async () => {
    preview()
    draw()
    expect(await screen.findByRole('button', { name: /Sign in to join/i })).toBeTruthy()
    expect(screen.queryByTestId('join-sheet')).toBeNull()
  })

  it('waits while the session is read', () => {
    h.authLoading = true
    h.user = { id: 'u1', email: 'a@b.c' }
    preview()
    draw()
    expect(screen.getByText('Pulse is checking this invite link')).toBeTruthy()
    expect(screen.queryByTestId('join-sheet')).toBeNull()
  })
})

describe('the plain page, signed out: the sign-in never leaves the button dead (finding 7)', () => {
  it('a second press starts the sign-in again', async () => {
    preview()
    draw()
    const button = await screen.findByRole('button', { name: /Sign in to join/i })
    fireEvent.click(button)
    fireEvent.click(button)
    await waitFor(() => expect(h.initiateOAuthFlow).toHaveBeenCalledTimes(2))
  })

  it('the sign-up carries no invitation', async () => {
    preview()
    draw()
    fireEvent.click(await screen.findByRole('button', { name: /Sign up/i }))
    await waitFor(() => expect(h.initiateSignupFlow).toHaveBeenCalledTimes(1))
    expect(h.initiateSignupFlow).toHaveBeenCalledWith(undefined, { from: 'invite' })
  })
})
