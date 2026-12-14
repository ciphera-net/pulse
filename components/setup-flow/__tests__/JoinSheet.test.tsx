import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { SWRConfig } from 'swr'

// The invitation as the sheet (R133, J1; words R140), with its look-up, the person's teams and its presses. The page's
// gate (app/join/[code]/__tests__/page.test.tsx) decides who gets it; these hold every state and the faults of today's
// page it fixes (the round "Plan, done, invitations", section 7). Every request is stood in.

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
    user: null as { id: string; email: string; org_id?: string } | null,
    preview: vi.fn(),
    getMe: vi.fn(),
    acceptInviteLink: vi.fn(),
    activateTeam: vi.fn(),
    initiateOAuthFlow: vi.fn(),
    initiateSignupFlow: vi.fn(),
    rememberReturnTarget: vi.fn(),
    logout: vi.fn(),
    logError: vi.fn(),
    waits: [] as number[],
  }
})

vi.mock('@/lib/api/invite-links', async (orig) => ({
  ...(await orig<typeof import('@/lib/api/invite-links')>()),
  getInviteLinkPreview: (...a: unknown[]) => h.preview(...a),
}))
vi.mock('@/lib/api/me', () => ({ getMe: () => h.getMe() }))
vi.mock('@/lib/api/client', () => ({ ApiError: h.ApiError, API_URL: 'https://api.pulse.example.test' }))
vi.mock('@/lib/api/organization', () => ({ acceptInviteLink: (...a: unknown[]) => h.acceptInviteLink(...a) }))
vi.mock('@/lib/api/oauth', () => ({
  initiateOAuthFlow: (...a: unknown[]) => h.initiateOAuthFlow(...a),
  initiateSignupFlow: (...a: unknown[]) => h.initiateSignupFlow(...a),
}))
vi.mock('@/lib/auth/context', () => ({ useAuth: () => ({ user: h.user, logout: h.logout }) }))
vi.mock('@/lib/auth/return-target', () => ({ rememberReturnTarget: (...a: unknown[]) => h.rememberReturnTarget(...a) }))
vi.mock('@/lib/auth/switchOrganization', () => ({ activateTeam: (...a: unknown[]) => h.activateTeam(...a) }))
vi.mock('@/lib/features', () => ({ ME_KEY: '/api/v1/me' }))
vi.mock('@/lib/utils/logger', () => ({ logger: { error: (...a: unknown[]) => h.logError(...a), warn: vi.fn() } }))
// The switch's waits are recorded, not waited (join.test.ts holds the waits themselves).
vi.mock('../join', async (orig) => {
  const real = await orig<typeof import('../join')>()
  return {
    ...real,
    switchIntoTeam: (activate: (id: string) => Promise<void>, id: string, o: Parameters<typeof real.switchIntoTeam>[2] = {}) =>
      real.switchIntoTeam(activate, id, { ...o, sleep: async (ms: number) => void h.waits.push(ms) }),
  }
})

import { JoinSheetPage } from '../JoinSheet'

const INVITE = { organization_name: 'Acme', organization_id: 'org-acme', role: 'member', name: 'Engineering invite' }
const ok = (info: Record<string, unknown> = INVITE) => ({ kind: 'ok', info })
const ME = (teams: string[]) => ({ user_id: 'u1', default_team_id: 'org-own', teams: teams.map((id) => ({ id, name: id, slug: null, role: 'owner', onboarding_completed_at: null, last_active_at: null, joined_at: '' })) })
const textOf = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()

function draw(code = 'abc123') {
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <JoinSheetPage code={code} waiting={<p>waiting</p>} />
    </SWRConfig>,
  )
}
const joinButton = () => screen.findByRole('button', { name: /Join Acme/ })

beforeEach(() => {
  vi.clearAllMocks()
  h.waits = []
  h.user = { id: 'u1', email: 'you@example.com', org_id: 'org-own' }
  h.preview.mockResolvedValue(ok())
  h.getMe.mockResolvedValue(ME(['org-own']))
  h.activateTeam.mockResolvedValue(undefined)
  Object.defineProperty(window, 'location', { value: { origin: 'https://pulse.ciphera.net', href: '' }, writable: true })
})
afterEach(() => vi.clearAllMocks())

describe('the invite, signed in', () => {
  it('names the team, the role in full, who is signed in, and who is told', async () => {
    const { container } = draw()
    expect(await joinButton()).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Join Acme')
    expect(screen.getByText("You've been invited to the team as a member.")).toBeTruthy()
    expect(textOf(container.querySelector('[data-invite-facts]'))).toBe(
      "Your roleMemberAs a member you see every site's stats and billing, and you can export stats. You can't change settings.Signed in as you@example.com. Not you?",
    )
    expect(textOf(container.querySelector('[data-join-note]'))).toBe("Pulse tells the team's owner and admins when you join.")
    expect(container.querySelector('[data-team-mark]')?.textContent).toBe('A')
    expect(h.preview).toHaveBeenCalledWith('abc123')
  })

  it('an admin invite says so, in the line and the role', async () => {
    h.preview.mockResolvedValue(ok({ ...INVITE, role: 'admin' }))
    const { container } = draw()
    await joinButton()
    expect(screen.getByText("You've been invited to the team as an admin.")).toBeTruthy()
    expect(textOf(container.querySelector('[data-join-role]'))).toBe('Admin')
    expect(screen.getByText('As an admin you change sites, event names and connected services, and invite and remove people. You can see billing but not change it.')).toBeTruthy()
  })

  it('a long name stands whole in the title and is cut only on the button', async () => {
    const long = 'Northwind Studio Creative and Research Partnership'
    h.preview.mockResolvedValue(ok({ ...INVITE, organization_name: long }))
    const { container } = draw()
    await screen.findByRole('button', { name: new RegExp(`Join ${long}`) })
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(`Join ${long}`)
    const cut = container.querySelector('[data-join-button] [data-bounded]') as HTMLElement
    expect(cut.textContent).toBe(long)
    expect(cut.className).toContain('truncate')
  })

  it('waits for the person\'s teams before it shows a button, and a failed read leaves it to the join', async () => {
    let answer: (v: unknown) => void = () => {}
    h.getMe.mockReturnValue(new Promise((r) => (answer = r)))
    draw()
    await waitFor(() => expect(h.preview).toHaveBeenCalled())
    expect(screen.getByText('waiting')).toBeTruthy()
    await act(async () => answer(ME(['org-own'])))
    expect(await joinButton()).toBeTruthy()
  })

  it('a failed read of the teams still shows the invite', async () => {
    h.getMe.mockRejectedValue(new Error('down'))
    draw()
    expect(await joinButton()).toBeTruthy()
  })
})

describe('joining', () => {
  it('busy while the join runs: "Joining", and a second press joins nothing more', async () => {
    let done: (v: unknown) => void = () => {}
    h.acceptInviteLink.mockReturnValue(new Promise((r) => (done = r)))
    h.activateTeam.mockReturnValue(new Promise(() => {}))
    draw()
    fireEvent.click(await joinButton())
    const busy = await screen.findByRole('button', { name: /Joining/ })
    expect((busy as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(busy)
    expect(h.acceptInviteLink).toHaveBeenCalledTimes(1)
    await act(async () => done({ organization_id: 'org-acme' }))
  })

  it("joined: the team's sheet while the switch runs, then the joined team's sites, never /", async () => {
    let switched: () => void = () => {}
    h.acceptInviteLink.mockResolvedValue({ organization_id: 'org-acme' })
    h.activateTeam.mockReturnValue(new Promise<void>((r) => (switched = r)))
    const { container } = draw()
    fireEvent.click(await joinButton())
    await screen.findByText("You're in Acme")
    expect(screen.getByText('Joined')).toBeTruthy()
    expect(screen.getByText("Pulse is opening the team's sites.")).toBeTruthy()
    expect(container.querySelector('[data-wait]')).toBeTruthy()
    expect(container.querySelector('[data-status="good"]')).toBeTruthy()
    expect(h.activateTeam).toHaveBeenCalledWith('org-acme')
    expect(window.location.href).toBe('')
    await act(async () => switched())
    await waitFor(() => expect(window.location.href).toBe('/sites'))
  })

  it('a failed team switch is tried again before the page leaves', async () => {
    h.acceptInviteLink.mockResolvedValue({ organization_id: 'org-acme' })
    h.activateTeam.mockRejectedValueOnce(new Error('cookie')).mockRejectedValueOnce(new Error('cookie')).mockResolvedValue(undefined)
    draw()
    fireEvent.click(await joinButton())
    await waitFor(() => expect(window.location.href).toBe('/sites'))
    expect(h.activateTeam).toHaveBeenCalledTimes(3)
    expect(h.waits).toEqual([400, 1200])
    expect(h.logError).not.toHaveBeenCalled()
  })

  it('a switch that keeps failing stays on the sheet, says so, and tries again on Open', async () => {
    h.acceptInviteLink.mockResolvedValue({ organization_id: 'org-acme' })
    h.activateTeam.mockRejectedValue(new Error('cookie'))
    const { container } = draw()
    fireEvent.click(await joinButton())
    expect((await screen.findByRole('alert')).textContent).toBe("Pulse couldn't switch you to the team. Try again in a moment.")
    expect(screen.getByText("You're in Acme")).toBeTruthy()
    expect(screen.queryByText("Pulse is opening the team's sites.")).toBeNull()
    expect(container.querySelector('[data-wait]')).toBeNull()
    expect(window.location.href).toBe('')
    expect(h.logError).toHaveBeenCalledWith('Could not switch into the joined team', expect.any(Error))
    expect(h.activateTeam).toHaveBeenCalledTimes(3)
    h.activateTeam.mockResolvedValue(undefined)
    fireEvent.click(screen.getByRole('button', { name: /Open Acme/ }))
    await waitFor(() => expect(window.location.href).toBe('/sites'))
    // The join was not asked again: only the switch.
    expect(h.acceptInviteLink).toHaveBeenCalledTimes(1)
  })

  it('a failed join keeps the invite, says so, and the button joins again', async () => {
    h.acceptInviteLink.mockRejectedValueOnce(new h.ApiError('boom', 500)).mockResolvedValue({ organization_id: 'org-acme' })
    draw()
    fireEvent.click(await joinButton())
    expect((await screen.findByRole('alert')).textContent).toBe("Pulse couldn't add you to the team. Try again in a moment.")
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Join Acme')
    expect(screen.queryByText("Pulse tells the team's owner and admins when you join.")).toBeNull()
    const again = screen.getByRole('button', { name: /Join Acme/ }) as HTMLButtonElement
    expect(again.disabled).toBe(false)
    fireEvent.click(again)
    await waitFor(() => expect(window.location.href).toBe('/sites'))
    expect(h.acceptInviteLink).toHaveBeenCalledTimes(2)
  })

  it('a network failure on the join is a failed join too', async () => {
    h.acceptInviteLink.mockRejectedValue(new TypeError('Failed to fetch'))
    draw()
    fireEvent.click(await joinButton())
    expect((await screen.findByRole('alert')).textContent).toBe("Pulse couldn't add you to the team. Try again in a moment.")
  })

  it('"already on this team" from the join is the member\'s sheet', async () => {
    h.acceptInviteLink.mockRejectedValue(new h.ApiError('Conflict', 409))
    draw()
    fireEvent.click(await joinButton())
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe("You're already in Acme")
    expect(h.activateTeam).not.toHaveBeenCalled()
  })

  it('a link that stopped working meanwhile says why', async () => {
    h.acceptInviteLink.mockRejectedValue(new h.ApiError('Gone', 410, { reason: 'revoked' }))
    draw()
    fireEvent.click(await joinButton())
    expect(await screen.findByText('An admin turned this invite link off')).toBeTruthy()
  })

  it('a session that ended meanwhile signs in and comes back, the button still live', async () => {
    h.acceptInviteLink.mockRejectedValue(new h.ApiError('Unauthorized', 401))
    draw()
    fireEvent.click(await joinButton())
    await waitFor(() => expect(h.initiateOAuthFlow).toHaveBeenCalledTimes(1))
    expect(h.rememberReturnTarget).toHaveBeenCalledWith('/join/abc123')
    expect((screen.getByRole('button', { name: /Join Acme/ }) as HTMLButtonElement).disabled).toBe(false)
  })
})

describe('already a member, before any press (finding 6)', () => {
  it("from the person's teams: the team named, and Open switches and opens its sites", async () => {
    h.getMe.mockResolvedValue(ME(['org-own', 'org-acme']))
    draw()
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe("You're already in Acme")
    expect(screen.getByText('You joined this team before. Its sites are on the dashboard.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Open Acme/ }))
    await waitFor(() => expect(window.location.href).toBe('/sites'))
    expect(h.activateTeam).toHaveBeenCalledWith('org-acme')
    expect(h.acceptInviteLink).not.toHaveBeenCalled()
  })

  it('the team already open needs no switch', async () => {
    h.user = { id: 'u1', email: 'you@example.com', org_id: 'org-acme' }
    h.getMe.mockResolvedValue(ME(['org-acme']))
    draw()
    fireEvent.click(await screen.findByRole('button', { name: /Open Acme/ }))
    await waitFor(() => expect(window.location.href).toBe('/sites'))
    expect(h.activateTeam).not.toHaveBeenCalled()
  })
})

describe('the look-up (finding 4)', () => {
  it('a look-up that could not be read is not "not found": it can be tried again', async () => {
    h.preview.mockResolvedValueOnce({ kind: 'failed' }).mockResolvedValue(ok())
    draw()
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe("Pulse couldn't check this invite")
    expect(screen.getByText('The link may still work. Check your connection, then try again.')).toBeTruthy()
    expect(screen.queryByText('Link not found')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await joinButton()).toBeTruthy()
    expect(h.preview).toHaveBeenCalledTimes(2)
  })

  it('not found, with the way to Pulse', async () => {
    h.preview.mockResolvedValue({ kind: 'missing' })
    draw()
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Link not found')
    expect(screen.getByText('This invite link does not exist or has been removed.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Go to Pulse' }).getAttribute('href')).toBe('/sites')
  })

  it.each([
    ['expired', 'This invite link has expired'],
    ['revoked', 'An admin turned this invite link off'],
    ['exhausted', 'This invite link has no uses left'],
  ])('a link that no longer works (%s) says why and what to do', async (reason, title) => {
    h.preview.mockResolvedValue({ kind: 'gone', reason })
    draw()
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe(title)
    expect(screen.getByText('Ask the person who sent it for a new link.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Go to Pulse' })).toBeTruthy()
  })
})

describe('signed out', () => {
  beforeEach(() => {
    h.user = null
  })

  it('signs in and comes back; the button never goes dead (finding 7)', async () => {
    const { container } = draw()
    const signIn = await screen.findByRole('button', { name: 'Sign in to join' })
    expect(screen.getByText('You come back to this invite after signing in.')).toBeTruthy()
    expect(container.querySelector('[data-signed-in]')).toBeNull()
    fireEvent.click(signIn)
    fireEvent.click(signIn)
    expect(h.initiateOAuthFlow).toHaveBeenCalledTimes(2)
    expect(h.rememberReturnTarget).toHaveBeenCalledWith('/join/abc123')
    expect(h.acceptInviteLink).not.toHaveBeenCalled()
    expect(h.getMe).not.toHaveBeenCalled()
  })

  it('new to Pulse: the sign-up, coming back to the invite', async () => {
    draw()
    fireEvent.click(await screen.findByRole('button', { name: 'New to Pulse? Create an account' }))
    expect(h.initiateSignupFlow).toHaveBeenCalledTimes(1)
    expect(h.rememberReturnTarget).toHaveBeenCalledWith('/join/abc123')
    // The invitation's code goes along, so the sign-up page skips its website question.
    expect(h.initiateSignupFlow).toHaveBeenCalledWith(undefined, { invite: 'abc123', from: 'invite' })
  })

  it('a link that cannot be used leads to Pulse\'s front page', async () => {
    h.preview.mockResolvedValue({ kind: 'missing' })
    draw()
    expect((await screen.findByRole('link', { name: 'Go to Pulse' })).getAttribute('href')).toBe('/')
  })
})

describe('Not you?', () => {
  it('signs out, and the sign-in after it comes back to this invite', async () => {
    draw()
    fireEvent.click(await screen.findByRole('button', { name: 'Not you?' }))
    expect(h.rememberReturnTarget).toHaveBeenCalledWith('/join/abc123')
    expect(h.logout).toHaveBeenCalledTimes(1)
    // The target is written before the sign-out starts.
    expect(h.rememberReturnTarget.mock.invocationCallOrder[0]).toBeLessThan(h.logout.mock.invocationCallOrder[0])
  })
})
