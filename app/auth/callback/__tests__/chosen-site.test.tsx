import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, waitFor } from '@testing-library/react'

// * ═══ THE SITE NAMED AT SIGN-UP IS ADDED HERE, AND ONLY HERE ═══
// *
// * The Pulse sign-up page asks for the site first and hands it back on this
// * URL as `site=<host>`. A new team gets it added behind the "signing you in"
// * screen and lands on the install step.
// *
// * `site=` is text anybody can put in a link, so most of this file is about
// * when it must do NOTHING: a value that is not a bare host, a team that
// * already has sites, a member, an invite, a failed exchange, and the rescue
// * path that signs nobody in.
// *
// * The API layer is mocked; resolveLandingTarget and lib/setup/chosen-site.ts
// * run for real, so these pin the whole chain and not a stubbed answer.

let search = new URLSearchParams()
vi.mock('next/navigation', () => ({ useSearchParams: () => search }))

const login = vi.fn()
vi.mock('@/lib/auth/context', () => ({ useAuth: () => ({ login }) }))

const exchangeAuthCode = vi.fn()
const getSessionAction = vi.fn()
const setActiveTeamAction = vi.fn().mockResolvedValue({ success: true })
vi.mock('@/app/actions/auth', () => ({
  exchangeAuthCode: (...a: unknown[]) => exchangeAuthCode(...a),
  getSessionAction: (...a: unknown[]) => getSessionAction(...a),
  setActiveTeamAction: (...a: unknown[]) => setActiveTeamAction(...a),
}))

const claimPendingAuth = vi.fn()
vi.mock('@/lib/api/oauth-store', () => ({
  claimPendingAuth: (...a: unknown[]) => claimPendingAuth(...a),
  forgetAllPendingAuth: vi.fn(),
}))
vi.mock('@/lib/api/oauth', () => ({ initiateOAuthFlow: vi.fn() }))
// Partial, as in landing.test.tsx: the real ApiError is what the site error text is read from.
vi.mock('@/lib/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/client')>()
  return {
    ...actual,
    default: vi.fn().mockRejectedValue(new Error('no profile')),
    setAccessToken: vi.fn(),
    APP_URL: 'https://pulse.ciphera.net',
  }
})
vi.mock('@/lib/cdn', () => ({ cdnUrl: (p: string) => p }))
vi.mock('@/lib/utils/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }))

const ensureDefaultOrganization = vi.fn()
const getOrganization = vi.fn()
const completeOnboarding = vi.fn().mockResolvedValue(undefined)
vi.mock('@/lib/api/organization', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/organization')>()
  return {
    shouldProvisionWorkspace: actual.shouldProvisionWorkspace,
    ensureDefaultOrganization: (...a: unknown[]) => ensureDefaultOrganization(...a),
    getOrganization: (...a: unknown[]) => getOrganization(...a),
    completeOnboarding: (...a: unknown[]) => completeOnboarding(...a),
  }
})

const listSites = vi.fn()
const createSite = vi.fn()
const detectFramework = vi.fn()
vi.mock('@/lib/api/sites', () => ({
  listSites: (...a: unknown[]) => listSites(...a),
  createSite: (...a: unknown[]) => createSite(...a),
  detectFramework: (...a: unknown[]) => detectFramework(...a),
}))

const getMe = vi.fn()
vi.mock('@/lib/api/me', () => ({
  getMe: (...a: unknown[]) => getMe(...a),
  teamRole: (me: { teams?: Array<{ id: string; role: string }> } | undefined, teamId: string) =>
    me?.teams?.find((t) => t.id === teamId)?.role ?? null,
}))

const trackWelcomeSiteAdded = vi.fn()
const trackSignedUp = vi.fn()
vi.mock('@/lib/welcomeAnalytics', () => ({
  trackWelcomeSiteAdded: (...a: unknown[]) => trackWelcomeSiteAdded(...a),
  trackSignedUp: (...a: unknown[]) => trackSignedUp(...a),
}))
vi.mock('@/lib/utils/timezones', () => ({ browserTimeZone: () => 'Europe/Brussels' }))

import AuthCallback from '../page'
import { ApiError } from '@/lib/api/client'
import { claimSiteHandoff } from '@/lib/setup/chosen-site'

const assign = vi.fn()

function exchangeSucceedsAs(role: string) {
  claimPendingAuth.mockReturnValue({
    verifier: 'V',
    createdAt: Date.now(),
    redirectUri: 'https://pulse.ciphera.net/auth/callback',
  })
  exchangeAuthCode.mockResolvedValue({
    success: true,
    user: { id: 'u1', email: 'a@b.c', role },
    access_token: 'tok',
  })
}

/** ensure-default answers that it has just made the team: a brand-new account. */
function newAccount() {
  exchangeSucceedsAs('owner')
  ensureDefaultOrganization.mockResolvedValue({
    created: true,
    organization: { id: 'o1', name: 'Midnight Conservatory', slug: 'midnight-conservatory-xnxv' },
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  search = new URLSearchParams('code=CODE&state=STATE&site=example.com')
  Object.defineProperty(window, 'location', {
    value: { origin: 'https://pulse.ciphera.net', assign, href: '' },
    writable: true,
  })
  localStorage.clear()
  sessionStorage.clear()
  createSite.mockResolvedValue({ id: 's1', domain: 'example.com', name: 'example.com' })
  detectFramework.mockResolvedValue({ framework: 'wordpress' })
})
afterEach(() => vi.clearAllMocks())

describe('auth callback, the site chosen on the sign-up page', () => {
  it('adds it to a brand-new team and lands on the install step', async () => {
    newAccount()

    render(<AuthCallback />)

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/setup/install'))
    expect(createSite).toHaveBeenCalledTimes(1)
    expect(createSite).toHaveBeenCalledWith({ name: 'example.com', domain: 'example.com', timezone: 'Europe/Brussels' })
    // What the setup step does after adding a site, done here in its place.
    expect(trackWelcomeSiteAdded).toHaveBeenCalledTimes(1)
    expect(completeOnboarding).toHaveBeenCalledWith('o1')
    expect(detectFramework).toHaveBeenCalledWith('example.com')
    // One landing, and never the form that asks for the address again.
    expect(assign).toHaveBeenCalledTimes(1)
    expect(assign).not.toHaveBeenCalledWith('/setup/site')
    expect(claimSiteHandoff()).toBeNull()
  })

  it('counts the sign-up once, before the site it adds, so the funnels see the two in that order', async () => {
    newAccount()

    render(<AuthCallback />)

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/setup/install'))
    expect(trackSignedUp).toHaveBeenCalledTimes(1)
    expect(trackWelcomeSiteAdded).toHaveBeenCalledTimes(1)
    expect(trackSignedUp.mock.invocationCallOrder[0]).toBeLessThan(trackWelcomeSiteAdded.mock.invocationCallOrder[0])
  })

  it('adds it only after the team exists and the session is in it', async () => {
    newAccount()
    const order: string[] = []
    ensureDefaultOrganization.mockImplementation(async () => {
      order.push('team')
      return { created: true, organization: { id: 'o1', name: 'n', slug: 's' } }
    })
    setActiveTeamAction.mockImplementation(async () => { order.push('active'); return { success: true } })
    createSite.mockImplementation(async () => { order.push('site'); return { id: 's1', domain: 'example.com' } })

    render(<AuthCallback />)

    await waitFor(() => expect(assign).toHaveBeenCalled())
    expect(order).toEqual(['team', 'active', 'site'])
  })

  it('adds it for an owner who signed up earlier and has no site yet', async () => {
    exchangeSucceedsAs('owner')
    ensureDefaultOrganization.mockResolvedValue({
      created: false,
      organization: { id: 'o1', name: 'Quiet Forge', slug: 'quiet-forge-ab12' },
    })
    getOrganization.mockResolvedValue({ onboarding_completed_at: null })
    listSites.mockResolvedValue([])

    render(<AuthCallback />)

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/setup/install'))
    expect(createSite).toHaveBeenCalledTimes(1)
  })

  it('opens the setup step with the address and the reason when the domain is refused', async () => {
    newAccount()
    createSite.mockRejectedValue(
      new ApiError('Something went wrong', 409, { error: 'This domain is already registered to another site.', code: 'DOMAIN_TAKEN' }),
    )

    render(<AuthCallback />)

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/setup/site'))
    expect(assign).toHaveBeenCalledTimes(1)
    // Nothing about the failure travels in the URL: the reason waits in this tab.
    expect(claimSiteHandoff()).toEqual({
      domain: 'example.com',
      message: 'This domain is already registered to another site.',
    })
    expect(completeOnboarding).not.toHaveBeenCalled()
  })

  it('still signs the person in when Pulse cannot add the site right now', async () => {
    newAccount()
    createSite.mockRejectedValue(new TypeError('Failed to fetch'))

    render(<AuthCallback />)

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/setup/site'))
    expect(claimSiteHandoff()?.domain).toBe('example.com')
  })

  it('a stored return target still decides where to land, and the site is added all the same', async () => {
    // The pricing page's path: a plan was picked before the sign-up.
    newAccount()
    localStorage.setItem('pulse_auth_return_to', '/setup/org?plan=pro')

    render(<AuthCallback />)

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/setup/org?plan=pro'))
    expect(createSite).toHaveBeenCalledTimes(1)
  })

  // ── When `site=` must do nothing ──────────────────────────────────────────────────────────────

  it.each([
    ['a URL', 'https://example.com'],
    ['a path', 'example.com/pricing'],
    ['a port', 'example.com:8443'],
    ['upper case', 'Example.com'],
    ['a single label', 'localhost'],
    ['an IP address', '203.0.113.7'],
    ['markup', '<img src=x onerror=1>'],
    ['nothing', ''],
  ])('ignores %s and lands on the setup step as before', async (_what, value) => {
    newAccount()
    search = new URLSearchParams({ code: 'CODE', state: 'STATE', site: value })

    render(<AuthCallback />)

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/setup/site'))
    expect(createSite).not.toHaveBeenCalled()
    expect(sessionStorage.length).toBe(0)
  })

  it('adds nothing to a team whose setup is finished', async () => {
    exchangeSucceedsAs('owner')
    ensureDefaultOrganization.mockResolvedValue({
      created: false,
      organization: { id: 'o1', name: 'Quiet Forge', slug: 'quiet-forge-ab12' },
    })
    getOrganization.mockResolvedValue({ onboarding_completed_at: '2026-09-01T00:00:00Z' })

    render(<AuthCallback />)

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/sites'))
    expect(createSite).not.toHaveBeenCalled()
  })

  it('adds nothing to a team that already has a site', async () => {
    exchangeSucceedsAs('owner')
    ensureDefaultOrganization.mockResolvedValue({
      created: false,
      organization: { id: 'o1', name: 'Quiet Forge', slug: 'quiet-forge-ab12' },
    })
    getOrganization.mockResolvedValue({ onboarding_completed_at: null })
    listSites.mockResolvedValue([{ install_status: 'never_installed' }])

    render(<AuthCallback />)

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/sites'))
    expect(createSite).not.toHaveBeenCalled()
  })

  it('adds nothing for a member of somebody else\'s team', async () => {
    exchangeSucceedsAs('member')
    ensureDefaultOrganization.mockResolvedValue({
      created: false,
      organization: { id: 'o1', name: 'Quiet Forge', slug: 'quiet-forge-ab12' },
    })
    getMe.mockResolvedValueOnce({ user_id: 'u1', default_team_id: 'o1', teams: [{ id: 'o1', role: 'member' }] })

    render(<AuthCallback />)

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/sites'))
    expect(createSite).not.toHaveBeenCalled()
  })

  it('adds nothing for somebody on their way to an invite', async () => {
    exchangeSucceedsAs('owner')
    localStorage.setItem('pulse_auth_return_to', '/join/ABC123')

    render(<AuthCallback />)

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/join/ABC123'))
    expect(createSite).not.toHaveBeenCalled()
  })

  it('adds nothing when the destination could not be resolved', async () => {
    exchangeSucceedsAs('owner')
    ensureDefaultOrganization.mockRejectedValue(new Error('502'))

    render(<AuthCallback />)

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/'))
    expect(createSite).not.toHaveBeenCalled()
  })

  it('adds nothing when the exchange failed', async () => {
    claimPendingAuth.mockReturnValue({ verifier: 'V', createdAt: Date.now(), redirectUri: 'https://pulse.ciphera.net/auth/callback' })
    exchangeAuthCode.mockResolvedValue({ success: false, error: 'stale_attempt' })

    render(<AuthCallback />)

    await waitFor(() => expect(exchangeAuthCode).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 50))
    expect(createSite).not.toHaveBeenCalled()
    expect(assign).not.toHaveBeenCalled()
  })

  it('adds nothing on the rescue path: no exchange proved this visit started here', async () => {
    // An already-signed-in owner with no site, sent a link that carries a site and a made-up state.
    claimPendingAuth.mockReturnValue(null)
    getSessionAction.mockResolvedValue({ id: 'u1', email: 'a@b.c', org_id: 'o1', role: 'owner' })
    getOrganization.mockResolvedValue({ onboarding_completed_at: null })
    listSites.mockResolvedValue([])

    render(<AuthCallback />)

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/setup/site'))
    expect(exchangeAuthCode).not.toHaveBeenCalled()
    expect(createSite).not.toHaveBeenCalled()
  })
})
