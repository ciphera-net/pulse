import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, waitFor } from '@testing-library/react'

// * ═══ THE INVITATION A SIGN-UP CAME FROM ═══
// *
// * The sign-up page hands `invite=<code>` back on this URL. With no stored return target it means /join/<code>,
// * both where this page decides not to make a workspace for someone who is joining and where it lands. A stored
// * target is explicit and wins; text that is not a code is ignored. Every request is mocked.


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
import { rememberReturnTarget } from '@/lib/auth/return-target'

const assign = vi.fn()

const CODE = 'Ab3dEf6hIj9L'

function exchangeSucceeds() {
  claimPendingAuth.mockReturnValue({
    verifier: 'V',
    createdAt: Date.now(),
    redirectUri: 'https://pulse.ciphera.net/auth/callback',
  })
  exchangeAuthCode.mockResolvedValue({
    success: true,
    user: { id: 'u1', email: 'a@b.c', role: 'owner' },
    access_token: 'tok',
  })
  ensureDefaultOrganization.mockResolvedValue({
    created: true,
    organization: { id: 'o1', name: 'Midnight Conservatory', slug: 'midnight-conservatory-xnxv' },
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  Object.defineProperty(window, 'location', {
    value: { origin: 'https://pulse.ciphera.net', assign, href: '' },
    writable: true,
  })
  localStorage.clear()
  sessionStorage.clear()
  exchangeSucceeds()
})
afterEach(() => vi.clearAllMocks())

describe('auth callback, the invitation a sign-up came from', () => {
  it('lands on the invitation and makes no workspace', async () => {
    search = new URLSearchParams(`code=CODE&state=STATE&invite=${CODE}`)
    render(<AuthCallback />)
    await waitFor(() => expect(assign).toHaveBeenCalledWith(`/join/${CODE}`))
    expect(assign).toHaveBeenCalledTimes(1)
    expect(ensureDefaultOrganization).not.toHaveBeenCalled()
    // * Joining somebody else's team is no new workspace, so no sign-up is counted (lib/welcomeAnalytics.ts).
    expect(trackSignedUp).not.toHaveBeenCalled()
  })

  it('keeps a stored return target first', async () => {
    rememberReturnTarget('/join/ZZzzZZzzZZzz')
    search = new URLSearchParams(`code=CODE&state=STATE&invite=${CODE}`)
    render(<AuthCallback />)
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/join/ZZzzZZzzZZzz'))
    expect(assign).toHaveBeenCalledTimes(1)
  })

  it.each(['abc', 'Ab3dEf6hIj9', 'Ab3dEf6hIj9L1', 'Ab3dEf6h/j9L', '../evil'])('ignores %s', async (bad) => {
    search = new URLSearchParams({ code: 'CODE', state: 'STATE', invite: bad })
    render(<AuthCallback />)
    await waitFor(() => expect(assign).toHaveBeenCalled())
    expect(assign).not.toHaveBeenCalledWith(expect.stringContaining('/join/'))
    expect(ensureDefaultOrganization).toHaveBeenCalledTimes(1)
    // * A code that is no invitation leaves an ordinary sign-up: its first workspace is counted once.
    expect(trackSignedUp).toHaveBeenCalledTimes(1)
  })
})
