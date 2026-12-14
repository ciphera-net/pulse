import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react'

// The card at /connect?wordpress=<id> (step 6; look A, R207; words R214, R215, R218; R213; R220; the beta R197).
// Every answer below is the contract's (section 2 of Pulse/docs/plans/08-12-2026-wordpress-connect-build-design.md),
// mocked: no request leaves a test. What these pin, most damaging first:
//   - Connect sends exactly the outcome the card showed, and the card leaves ONLY for the address a 200 carries,
//     through leaveFor, never for a scheme other than http(s);
//   - a changed answer (409) is drawn again and nothing else happens;
//   - a card that cannot connect ends with one button, "Back to WordPress", which sends its own reason;
//   - signed out: "Create an account" first and "Sign in" second, each carrying this card through the sign-in;
//   - the beta off, the kill switch and a store that does not answer all end on the paused card, with no Connect;
//   - a signed-in person with no team gets a first team, counted as a sign-up once;
//   - every state's words are the approved ones.

const h = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(async () => {}),
  user: { id: 'u1', email: 'person@example.com', org_id: 'org_a' } as { id: string; email: string; org_id: string } | null,
  authLoading: false,
  vaultState: 'open' as 'unknown' | 'open' | 'locked',
  preview: vi.fn(),
  request: vi.fn(),
  approve: vi.fn(),
  cancel: vi.fn(),
  orgs: vi.fn(),
  ensure: vi.fn(),
  lookup: vi.fn(),
  sites: vi.fn(),
  switchTeam: vi.fn<(id: string, refresh: () => Promise<void>) => Promise<void>>(),
  remember: vi.fn(),
  signIn: vi.fn(),
  signUp: vi.fn(),
  markOnboarding: vi.fn<(id: string) => Promise<void>>(),
  canBilling: true,
  trackSignedUp: vi.fn(),
  trackSiteAdded: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: h.push }),
  useSearchParams: () => new URLSearchParams(''),
}))
vi.mock('@/lib/auth/context', () => ({
  useAuth: () => ({ user: h.user, loading: h.authLoading, refresh: h.refresh, vaultState: h.vaultState }),
}))
// * The four calls are stood in for; the parsing (outcomeChangedRequest) is the module's own.
vi.mock('@/lib/api/connect', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/connect')>()),
  getWordPressPreview: h.preview,
  getWordPressRequest: h.request,
  approveWordPressRequest: h.approve,
  cancelWordPressRequest: h.cancel,
}))
vi.mock('@/lib/api/organization', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/organization')>()),
  getUserOrganizations: h.orgs,
  ensureDefaultOrganization: h.ensure,
}))
vi.mock('@/lib/api/site-lookup', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/site-lookup')>()),
  lookupSite: h.lookup,
}))
vi.mock('@/lib/api/sites', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/sites')>()),
  listSites: h.sites,
}))
vi.mock('@/lib/auth/switchOrganization', () => ({ switchOrganizationSession: h.switchTeam }))
vi.mock('@/lib/auth/return-target', () => ({ rememberReturnTarget: h.remember }))
vi.mock('@/lib/api/oauth', () => ({ initiateOAuthFlow: h.signIn, initiateSignupFlow: h.signUp }))
vi.mock('@/lib/auth/landing-target', () => ({ markOnboardingComplete: h.markOnboarding }))
vi.mock('@/lib/auth/permissions', () => ({ useCan: () => h.canBilling }))
vi.mock('@/lib/welcomeAnalytics', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/welcomeAnalytics')>()),
  trackSignedUp: h.trackSignedUp,
  trackWelcomeSiteAdded: h.trackSiteAdded,
}))
vi.mock('@/lib/utils/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } }))
vi.mock('@/lib/utils/timezones', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/utils/timezones')>()),
  browserTimeZone: () => 'Europe/Brussels',
}))
vi.mock('@ciphera-net/facet', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@ciphera-net/facet')>()),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Button: ({ children, asChild, isLoading, variant, size, ...props }: any) =>
    asChild ? (
      <span data-variant={variant}>{children}</span>
    ) : (
      <button type="button" data-variant={variant ?? 'default'} data-size={size ?? 'default'} data-loading={isLoading ? '' : undefined} {...props}>
        {children}
      </button>
    ),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Select: ({ value, onChange, options, id, placeholder, 'aria-label': label }: any) => (
    <select id={id} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{placeholder}</option>
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
      {options.map((o: any) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  ),
  Spinner: () => <span data-testid="spinner" />,
  toast: { success: vi.fn(), error: h.toastError },
}))

import { ApiError } from '@/lib/api/client'
import { LOOK_BUDGET_MS, WordPressConnect } from '../WordPressConnect'

const ID = 'abcdefghijklmnopqrstuvwxyz'
const TEAM = { id: 'org_a', name: 'Ciphera' }
const BACK_URL = 'https://example.com/wp-admin/admin.php?page=pulse-analytics'
const CODE_URL = `${BACK_URL}&pulse_code=pulse_wc_x&pulse_state=s`

type Outcome = 'new' | 'yours' | 'pending_deletion' | 'taken' | 'limit' | 'not_public' | 'no_permission' | 'not_available' | 'no_team'
/** The request as getWordPressRequest answers it (parsed). */
function req(outcome: Outcome, extra: Record<string, unknown> = {}) {
  return { host: 'example.com', return_host: 'example.com', team: TEAM, outcome, site_id: null, limit: null, ...extra }
}
const ownerOfCiphera = { organization_id: 'org_a', organization_name: 'Ciphera', role: 'owner' }
const adminOfSide = { organization_id: 'org_b', organization_name: 'Side project', role: 'admin' }
const memberOfClient = { organization_id: 'org_c', organization_name: 'Client', role: 'member' }
const found = {
  add: 'ok',
  host: 'example.com',
  look: { status: 'found', name: 'Example Studio', platform: { id: 'wordpress', name: 'WordPress' }, final_host: null },
}
const exampleStudio = { id: 's1', name: 'Example Studio', domain: 'example.com', detected_framework: 'wordpress', uptime_enabled: false, created_at: '2026-12-01T00:00:00Z' }

const realLocation = window.location
const assign = vi.fn()

beforeEach(() => {
  for (const f of [h.push, h.refresh, h.preview, h.request, h.approve, h.cancel, h.orgs, h.ensure, h.lookup, h.sites, h.switchTeam,
    h.remember, h.signIn, h.signUp, h.markOnboarding, h.trackSignedUp, h.trackSiteAdded, h.toastError, assign]) f.mockReset()
  h.user = { id: 'u1', email: 'person@example.com', org_id: 'org_a' }
  h.authLoading = false
  h.vaultState = 'open'
  h.canBilling = true
  h.request.mockResolvedValue(req('new'))
  h.orgs.mockResolvedValue([ownerOfCiphera])
  h.lookup.mockResolvedValue(found)
  h.sites.mockResolvedValue([])
  h.switchTeam.mockResolvedValue(undefined)
  h.markOnboarding.mockResolvedValue(undefined)
  h.approve.mockResolvedValue({ redirect: CODE_URL, created: true })
  h.cancel.mockResolvedValue({ redirect: `${BACK_URL}&pulse_error=cancelled&pulse_state=s` })
  // * A stub, never a real navigation: jsdom cannot finish one (memory: _location).
  // * `href` is the page's own: next/image reads relative image addresses against it.
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { origin: 'https://pulse.test', href: `https://pulse.test/connect?wordpress=${ID}`, assign },
  })
})
afterEach(() => {
  Object.defineProperty(window, 'location', { configurable: true, value: realLocation })
  vi.useRealTimers()
})

const card = () => document.querySelector('section') as HTMLElement
/** The card's own buttons, in order (a Team select is not one). */
const buttons = () => Array.from(card().querySelectorAll('button')).map((b) => b.textContent?.trim())
/** The card's words, white space folded. */
const words = () => (card().textContent ?? '').replace(/\s+/g, ' ').trim()

async function drawn(value = ID) {
  const view = render(<WordPressConnect value={value} />)
  await screen.findByRole('heading', { name: /to Pulse/ })
  return view
}

describe('signed out', () => {
  beforeEach(() => {
    h.user = null
    h.vaultState = 'unknown'
    h.preview.mockResolvedValue({ host: 'example.com', return_host: 'example.com', public: true })
  })

  it('offers "Create an account" first and "Sign in" second, and reads only the preview', async () => {
    const { container } = render(<WordPressConnect value={ID} />)
    expect(await screen.findByText('Connect example.com to Pulse')).toBeTruthy()
    expect(screen.getByText('You need a Pulse account to connect this WordPress site. Create one or sign in, and Pulse brings you back here to approve.')).toBeTruthy()
    expect(buttons()).toEqual(['Create an account', 'Sign in'])
    expect(h.preview).toHaveBeenCalledWith(ID)
    expect(h.request).not.toHaveBeenCalled()
    // * The site's mark beside Pulse's: the monogram until its icon loads, never the WordPress logo.
    expect(container.querySelector('img[alt="Pulse"]')).toBeTruthy()
    expect(container.querySelector('[alt*="WordPress" i], [data-brand]')).toBeNull()
  })

  it('"Create an account" keeps this card for after the sign-up, and opens it with the address looked up', async () => {
    render(<WordPressConnect value={ID} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Create an account' }))
    expect(h.remember).toHaveBeenCalledWith(`/connect?wordpress=${ID}`)
    expect(h.signUp).toHaveBeenCalledWith('/auth/callback', { site: 'example.com', from: 'wordpress' })
    expect(h.remember.mock.invocationCallOrder[0]).toBeLessThan(h.signUp.mock.invocationCallOrder[0])
    expect(h.signIn).not.toHaveBeenCalled()
  })

  it('"Sign in" keeps this card for after the sign-in', async () => {
    render(<WordPressConnect value={ID} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }))
    expect(h.remember).toHaveBeenCalledWith(`/connect?wordpress=${ID}`)
    expect(h.signIn).toHaveBeenCalledTimes(1)
    expect(h.signUp).not.toHaveBeenCalled()
  })

  it('an address that is not public gets its own card, with no way to sign in and no account line', async () => {
    h.preview.mockResolvedValue({ host: 'example.local', return_host: 'example.local', public: false })
    h.cancel.mockResolvedValue({ redirect: 'http://example.local/wp-admin/admin.php?page=pulse-analytics&pulse_error=not_public&pulse_state=s' })
    await drawn()
    expect(words()).toContain('Pulse cannot count example.local.')
    expect(words()).not.toContain('You are signed in')
    expect(screen.queryByRole('button', { name: 'Sign in' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Create an account' })).toBeNull()
    expect(buttons()).toEqual(['Back to WordPress'])
    fireEvent.click(screen.getByRole('button', { name: 'Back to WordPress' }))
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1))
    expect(h.cancel).toHaveBeenCalledWith(ID, 'not_public')
    expect(assign.mock.calls[0][0]).toContain('pulse_error=not_public')
  })

  it('an expired request is the expired card', async () => {
    h.preview.mockRejectedValue(new ApiError('gone', 404, { error: 'request_expired' }))
    render(<WordPressConnect value={ID} />)
    expect(await screen.findByText('This connection request has expired')).toBeTruthy()
  })
})

describe('a new site', () => {
  it('names the site, the team and the account, in the approved words', async () => {
    await drawn()
    expect(screen.getByRole('heading').textContent).toBe('Connect example.com to Pulse')
    const text = words()
    for (const s of [
      'This request comes from the WordPress plugin on example.com, and your answer sends you back there.',
      'Example Studio',
      'example.com runs on WordPress',
      'Pulse adds example.com to Ciphera as a new site.',
      'WordPress gets',
      "This site's key for the Pulse script, and a way to see whether visits arrive.",
      'It cannot',
      'Read your visitor numbers or change anything in Pulse.',
      'You are signed in as person@example.com. The connection lasts until you disconnect it in WordPress or in Pulse.',
    ]) expect(text).toContain(s)
    expect(buttons()).toEqual(['Cancel', 'Connect'])
    // * The outcome's dot is green when the site can connect.
    expect(card().querySelector('[data-wp-outcome="ok"] .bg-pos')).toBeTruthy()
    expect(screen.queryByLabelText('Team')).toBeNull()
    expect(h.lookup).toHaveBeenCalledWith('example.com')
  })

  it('Connect sends "new" with the browser\'s zone, counts the first site, then leaves for the address the server built', async () => {
    await drawn()
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1))
    expect(h.approve).toHaveBeenCalledWith(ID, { expect: 'new', timezone: 'Europe/Brussels' })
    expect(assign).toHaveBeenCalledWith(CODE_URL)
    expect(h.trackSiteAdded).toHaveBeenCalledTimes(1)
    expect(h.markOnboarding).toHaveBeenCalledWith('org_a')
    // * Both before leaving: a navigation cancels an unfinished write.
    expect(h.markOnboarding.mock.invocationCallOrder[0]).toBeLessThan(assign.mock.invocationCallOrder[0])
    expect(h.trackSiteAdded.mock.invocationCallOrder[0]).toBeLessThan(assign.mock.invocationCallOrder[0])
    expect(h.cancel).not.toHaveBeenCalled()
  })

  it('a team that has sites already: the site is counted, the onboarding stamp is not written again', async () => {
    h.sites.mockResolvedValue([{ ...exampleStudio, id: 's9', domain: 'other.com' }])
    await drawn()
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1))
    expect(h.trackSiteAdded).toHaveBeenCalledTimes(1)
    expect(h.markOnboarding).not.toHaveBeenCalled()
  })

  it('counts nothing when the server made no site', async () => {
    h.approve.mockResolvedValue({ redirect: CODE_URL, created: false })
    await drawn()
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1))
    expect(h.trackSiteAdded).not.toHaveBeenCalled()
    expect(h.markOnboarding).not.toHaveBeenCalled()
  })

  it('Cancel sends the request back as cancelled, and leaves for the address the server built', async () => {
    await drawn()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1))
    expect(h.cancel).toHaveBeenCalledWith(ID, 'cancelled')
    expect(assign).toHaveBeenCalledWith(`${BACK_URL}&pulse_error=cancelled&pulse_state=s`)
    expect(h.approve).not.toHaveBeenCalled()
  })

  it('never blocks on the look: a look that fails leaves the address, and Connect works', async () => {
    h.lookup.mockRejectedValue(new ApiError('nope', 403, {}))
    await drawn()
    expect(words()).not.toContain('Example Studio')
    expect(words()).not.toContain('runs on')
    expect(card().querySelector('.grid span.block')?.textContent).toBe('example.com')
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
    await waitFor(() => expect(h.approve).toHaveBeenCalledWith(ID, { expect: 'new', timezone: 'Europe/Brussels' }))
  })

  it('never waits on a slow look for longer than its budget', async () => {
    vi.useFakeTimers()
    h.lookup.mockReturnValue(new Promise(() => {}))
    render(<WordPressConnect value={ID} />)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(LOOK_BUDGET_MS - 100)
    })
    expect(screen.queryByRole('heading')).toBeNull()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200)
    })
    expect(screen.getByRole('heading').textContent).toBe('Connect example.com to Pulse')
    expect(words()).not.toContain('runs on')
    expect(buttons()).toEqual(['Cancel', 'Connect'])
  })

  it('a WordPress inside a site the team has is a site of its own (R196)', async () => {
    h.request.mockResolvedValue(req('new', { host: 'blog.example.com', return_host: 'blog.example.com' }))
    h.lookup.mockResolvedValue({ ...found, host: 'blog.example.com', look: { ...found.look, name: null } })
    await drawn()
    expect(words()).toContain('Pulse adds blog.example.com to Ciphera as a new site.')
    expect(words()).toContain('blog.example.com runs on WordPress')
  })
})

describe('already in the team', () => {
  beforeEach(() => {
    h.request.mockResolvedValue(req('yours', { site_id: 's1' }))
    h.sites.mockResolvedValue([exampleStudio])
    h.approve.mockResolvedValue({ redirect: CODE_URL, created: false })
  })

  it('names the team\'s own site, with its own line', async () => {
    await drawn()
    const text = words()
    expect(text).toContain('Example Studio')
    expect(text).toContain('example.com runs on WordPress')
    expect(text).toContain('example.com is already one of your sites.')
    expect(text).toContain('The plugin connects to it, and its numbers stay as they are.')
    expect(buttons()).toEqual(['Cancel', 'Connect'])
    // * No look: the site is the team's, and the look-up would only say so.
    expect(h.lookup).not.toHaveBeenCalled()
  })

  it('Connect sends "yours" with the site the card showed', async () => {
    await drawn()
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1))
    expect(h.approve).toHaveBeenCalledWith(ID, { expect: 'yours', site_id: 's1', timezone: 'Europe/Brussels' })
    expect(h.trackSiteAdded).not.toHaveBeenCalled()
  })
})

describe('a card that cannot connect ends with "Back to WordPress" (R213)', () => {
  const cases: [Outcome, Record<string, unknown>, string[], string[], string][] = [
    [
      'pending_deletion',
      {},
      ['example.com is in your bin.', 'You deleted it recently. Restore it from your sites, then connect again from WordPress.'],
      ['Open your sites'],
      'pending_deletion',
    ],
    [
      'limit',
      { limit: { sites: 5, agreed: false } },
      ['Your plan covers 5 sites, and they are all in use.', 'Business covers 25 sites.'],
      ['See the plans'],
      'limit',
    ],
    ['taken', {}, ['example.com is already on Pulse in another team.', 'Ask an admin of that team for a seat, then connect again from WordPress.'], [], 'taken'],
    [
      'no_permission',
      {},
      ['You cannot connect sites to Ciphera', 'Connecting a site needs the Owner or Admin role. Ask an owner or admin of Ciphera to connect example.com.'],
      [],
      'no_permission',
    ],
    [
      'not_public',
      { host: 'example.local', return_host: 'example.local' },
      [
        'Connect example.local to Pulse',
        'This request comes from the WordPress plugin on example.local, and your answer sends you back there.',
        'Pulse cannot count example.local.',
        'Visitors cannot reach this address, so there is nothing to count yet. Connect the site again once it is live at its public address.',
      ],
      ['Set it up by hand'],
      'not_public',
    ],
  ]

  it.each(cases)('%s: its words, its one action, and Back sends its own reason', async (outcome, extra, lines, actions, reason) => {
    h.request.mockResolvedValue(req(outcome, extra))
    h.cancel.mockResolvedValue({ redirect: `${BACK_URL}&pulse_error=${reason}&pulse_state=s` })
    await drawn()
    const text = words()
    for (const line of lines) expect(text).toContain(line)
    expect(text).toContain('You are signed in as person@example.com.')
    expect(text).not.toContain('The connection lasts')
    expect(text).not.toContain('WordPress gets')
    expect(buttons()).toEqual(['Back to WordPress'])
    const links = Array.from(card().querySelectorAll('a')).map((a) => a.textContent)
    expect(links).toEqual(actions)
    if (outcome !== 'no_permission') expect(card().querySelector('[data-wp-outcome="stop"] .bg-amber-400')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Back to WordPress' }))
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1))
    expect(h.cancel).toHaveBeenCalledWith(ID, reason)
    expect(assign).toHaveBeenCalledWith(`${BACK_URL}&pulse_error=${reason}&pulse_state=s`)
    expect(h.approve).not.toHaveBeenCalled()
  })

  it('the bin and the plans open inside Pulse, and the hand setup opens the plugin\'s guide in a new tab', async () => {
    h.request.mockResolvedValue(req('pending_deletion'))
    const first = await drawn()
    expect(screen.getByRole('link', { name: 'Open your sites' }).getAttribute('href')).toBe('/')
    first.unmount()
    h.request.mockResolvedValue(req('limit', { limit: { sites: 5, agreed: false } }))
    const second = await drawn()
    expect(screen.getByRole('link', { name: 'See the plans' }).getAttribute('href')).toBe('/settings/organization/billing')
    second.unmount()
    h.request.mockResolvedValue(req('not_public', { host: 'example.local', return_host: 'example.local' }))
    await drawn()
    const guide = screen.getByRole('link', { name: 'Set it up by hand' })
    expect(guide.getAttribute('href')).toBe('https://docs.ciphera.net/pulse/wordpress-plugin')
    expect(guide.getAttribute('target')).toBe('_blank')
    expect(guide.getAttribute('rel')).toContain('noopener')
  })

  it('an agreed limit says so, with no plans to see', async () => {
    h.request.mockResolvedValue(req('limit', { limit: { sites: 40, agreed: true } }))
    await drawn()
    expect(words()).toContain('Agreed limit reached. Contact Ciphera to add more sites.')
    expect(words()).not.toContain('Business covers')
    expect(screen.queryByRole('link', { name: 'See the plans' })).toBeNull()
  })

  it('an address that is not public draws its monogram and asks no picture of it', async () => {
    h.request.mockResolvedValue(req('not_public', { host: 'example.local', return_host: 'example.local' }))
    const { container } = await drawn()
    expect(container.querySelectorAll('[data-monogram]').length).toBe(2)
    expect(container.querySelector('img[src*="/api/favicon"]')).toBeNull()
    expect(h.lookup).not.toHaveBeenCalled()
  })
})

describe('the account line', () => {
  it('names the team when the vault stays locked in this browser', async () => {
    h.vaultState = 'locked'
    await drawn()
    expect(words()).toContain('You are signed in to Ciphera. The connection lasts until you disconnect it in WordPress or in Pulse.')
    expect(words()).not.toContain('person@example.com')
  })

  it('waits for the vault to answer before drawing the card, so it never draws a line it then changes', async () => {
    h.vaultState = 'unknown'
    const { rerender } = render(<WordPressConnect value={ID} />)
    await waitFor(() => expect(h.request).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.getByText(/Loading the connection request/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Connect' })).toBeNull()
    h.vaultState = 'open'
    rerender(<WordPressConnect value={ID} />)
    expect(await screen.findByText(/You are signed in as person@example.com/)).toBeTruthy()
  })
})

describe('the answer changed since the card was drawn (409)', () => {
  it('draws the answer as it reads now, and does nothing else', async () => {
    h.sites.mockResolvedValue([exampleStudio])
    h.approve.mockRejectedValueOnce(
      new ApiError('conflict', 409, {
        error: 'outcome_changed',
        message: 'x',
        request: { host: 'example.com', return_host: 'example.com', expires_at: 'x', team: TEAM, outcome: 'yours', site_id: 's1' },
      }),
    )
    await drawn()
    expect(words()).toContain('Pulse adds example.com to Ciphera as a new site.')
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
    expect(await screen.findByText('example.com is already one of your sites.')).toBeTruthy()
    expect(assign).not.toHaveBeenCalled()
    expect(h.trackSiteAdded).not.toHaveBeenCalled()
    expect(h.toastError).not.toHaveBeenCalled()
    // * Connect now sends what the card shows now.
    h.approve.mockResolvedValue({ redirect: CODE_URL, created: false })
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
    await waitFor(() => expect(assign).toHaveBeenCalledWith(CODE_URL))
    expect(h.approve).toHaveBeenLastCalledWith(ID, { expect: 'yours', site_id: 's1', timezone: 'Europe/Brussels' })
  })

  it('a change to "cannot connect" draws that card, with Back to WordPress only', async () => {
    h.approve.mockRejectedValueOnce(
      new ApiError('conflict', 409, {
        error: 'outcome_changed',
        request: { host: 'example.com', return_host: 'example.com', team: TEAM, outcome: 'limit', limit: { sites: 5, agreed: false } },
      }),
    )
    await drawn()
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
    expect(await screen.findByText('Your plan covers 5 sites, and they are all in use.')).toBeTruthy()
    expect(buttons()).toEqual(['Back to WordPress'])
  })
})

describe('when Connect is refused or fails', () => {
  it('an expired request shows the expired card', async () => {
    h.approve.mockRejectedValue(new ApiError('gone', 404, { error: 'request_expired' }))
    await drawn()
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
    expect(await screen.findByText('This connection request has expired')).toBeTruthy()
    expect(assign).not.toHaveBeenCalled()
  })

  it.each([
    ['the router (its kill switch)', new ApiError('not found', 404, {})],
    ['a store that does not answer', new ApiError('unavailable', 503, { error: 'unavailable' })],
    ['the beta', new ApiError('forbidden', 403, { error: 'not_available' })],
  ])('a refusal by %s shows the paused card', async (_why, err) => {
    h.approve.mockRejectedValue(err)
    await drawn()
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
    expect(await screen.findByText('Pulse is not taking new connections right now')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Connect' })).toBeNull()
  })

  it('a refusal of the person\'s rights reads the request again and draws what it says now', async () => {
    h.approve.mockRejectedValue(new ApiError('forbidden', 403, { error: 'no_permission' }))
    await drawn()
    h.request.mockResolvedValue(req('no_permission'))
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
    expect(await screen.findByText('You cannot connect sites to Ciphera')).toBeTruthy()
    expect(h.request).toHaveBeenCalledTimes(2)
  })

  it('a failure that may pass says so in the app\'s own words and keeps the card', async () => {
    h.approve.mockRejectedValue(new ApiError('Network error, please try again.', 0))
    await drawn()
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith('Network error, please try again.'))
    expect(assign).not.toHaveBeenCalled()
    expect((screen.getByRole('button', { name: 'Connect' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('never follows an address that is not http or https', async () => {
    h.approve.mockResolvedValue({ redirect: 'javascript:alert(1)', created: false })
    await drawn()
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
    await waitFor(() => expect(h.toastError).toHaveBeenCalled())
    expect(assign).not.toHaveBeenCalled()
  })

  it('a way back that is refused because the request expired shows the expired card', async () => {
    h.cancel.mockRejectedValue(new ApiError('gone', 404, { error: 'request_expired' }))
    await drawn()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(await screen.findByText('This connection request has expired')).toBeTruthy()
    expect(assign).not.toHaveBeenCalled()
  })

  it('presses while a press is in flight are ignored', async () => {
    let finish: (v: unknown) => void = () => {}
    h.approve.mockReturnValue(new Promise((r) => (finish = r)))
    await drawn()
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(h.approve).toHaveBeenCalledTimes(1)
    expect(h.cancel).not.toHaveBeenCalled()
    await act(async () => finish({ redirect: CODE_URL, created: false }))
    expect(assign).toHaveBeenCalledTimes(1)
  })
})

describe('Pulse is not taking connections (R218), and requests that are not one', () => {
  it('"unavailable" is the paused card, with Go to Pulse, and reads nothing', async () => {
    render(<WordPressConnect value="unavailable" />)
    expect(screen.getByText('Pulse is not taking new connections right now')).toBeTruthy()
    expect(screen.getByText('Go back to your WordPress admin and try again later.')).toBeTruthy()
    expect(buttons()).toEqual(['Go to Pulse'])
    fireEvent.click(screen.getByRole('button', { name: 'Go to Pulse' }))
    expect(h.push).toHaveBeenCalledWith('/')
    expect(h.request).not.toHaveBeenCalled()
    expect(h.preview).not.toHaveBeenCalled()
  })

  it('the beta off for this person and team (the server\'s not_available) is the paused card: no Connect, no team made, no look', async () => {
    h.request.mockResolvedValue(req('not_available'))
    render(<WordPressConnect value={ID} />)
    expect(await screen.findByText('Pulse is not taking new connections right now')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Connect' })).toBeNull()
    expect(h.ensure).not.toHaveBeenCalled()
    expect(h.lookup).not.toHaveBeenCalled()
    expect(h.cancel).not.toHaveBeenCalled()
  })

  it.each(['invalid', '', '../connect', 'short'])('"%s" is the expired card, read from nobody', async (value) => {
    render(<WordPressConnect value={value} />)
    expect(screen.getByText('This connection request has expired')).toBeTruthy()
    expect(screen.getByText('A request works once, for 30 minutes. Go back to your WordPress admin and press Connect to Pulse again.')).toBeTruthy()
    expect(buttons()).toEqual(['Go to Pulse'])
    expect(h.request).not.toHaveBeenCalled()
    expect(h.preview).not.toHaveBeenCalled()
  })

  it.each([
    ['an expired request', new ApiError('gone', 404, { error: 'request_expired' }), 'This connection request has expired'],
    ['the router (its kill switch)', new ApiError('not found', 404, {}), 'Pulse is not taking new connections right now'],
    ['a store that does not answer', new ApiError('unavailable', 503, { error: 'unavailable' }), 'Pulse is not taking new connections right now'],
  ])('a read refused by %s', async (_why, err, title) => {
    h.request.mockRejectedValue(err)
    render(<WordPressConnect value={ID} />)
    expect(await screen.findByText(title)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Connect' })).toBeNull()
  })

  it('a read that may pass offers Try again, which reads it again', async () => {
    h.request.mockRejectedValueOnce(new ApiError('Network error, please try again.', 0))
    render(<WordPressConnect value={ID} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('button', { name: 'Connect' })).toBeTruthy()
    expect(h.request).toHaveBeenCalledTimes(2)
  })

  it('a session that ended mid-way gets the signed-out card', async () => {
    h.request.mockRejectedValue(new ApiError('Session expired, please sign in again.', 401, {}))
    h.preview.mockResolvedValue({ host: 'example.com', return_host: 'example.com', public: true })
    render(<WordPressConnect value={ID} />)
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeTruthy()
    expect(h.preview).toHaveBeenCalledWith(ID)
  })
})

describe('a signed-in person with no team gets a first team (R220)', () => {
  beforeEach(() => {
    h.user = { id: 'u1', email: 'person@example.com', org_id: '' }
    h.request
      .mockResolvedValueOnce(req('no_team', { team: null }))
      .mockResolvedValueOnce(req('new', { team: { id: 'org_new', name: 'My team' } }))
    h.orgs.mockResolvedValueOnce([]).mockResolvedValueOnce([{ organization_id: 'org_new', organization_name: 'My team', role: 'owner' }])
  })

  it('makes it, moves the session to it, counts the sign-up once, and draws the card for it', async () => {
    h.ensure.mockResolvedValue({ created: true, organization: { id: 'org_new', name: 'My team', slug: 'my-team' } })
    await drawn()
    expect(words()).toContain('Pulse adds example.com to My team as a new site.')
    expect(h.ensure).toHaveBeenCalledTimes(1)
    expect(h.trackSignedUp).toHaveBeenCalledTimes(1)
    expect(h.switchTeam).toHaveBeenCalledWith('org_new', h.refresh)
    const order = (fn: { mock: { invocationCallOrder: number[] } }, i = 0) => fn.mock.invocationCallOrder[i]
    expect(order(h.switchTeam)).toBeLessThan(order(h.request, 1))
    expect(h.push).not.toHaveBeenCalled()
    expect(words()).not.toContain('no team')
  })

  it('counts no sign-up when the team existed already', async () => {
    h.ensure.mockResolvedValue({ created: false, organization: { id: 'org_new', name: 'My team', slug: 'my-team' } })
    await drawn()
    expect(h.trackSignedUp).not.toHaveBeenCalled()
  })
})

describe('the Team row (D5)', () => {
  it('shows only when the person may connect in another team, and switches without leaving the page', async () => {
    h.orgs.mockResolvedValue([ownerOfCiphera, adminOfSide, memberOfClient])
    await drawn()
    const select = screen.getByLabelText('Team') as HTMLSelectElement
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual(['Choose a team', 'Ciphera', 'Side project'])
    expect(select.value).toBe('org_a')
    h.request.mockResolvedValue(req('new', { team: { id: 'org_b', name: 'Side project' } }))
    fireEvent.change(select, { target: { value: 'org_b' } })
    expect(await screen.findByText('Pulse adds example.com to Side project as a new site.')).toBeTruthy()
    expect(h.switchTeam).toHaveBeenCalledWith('org_b', h.refresh)
    expect(h.request).toHaveBeenCalledTimes(2)
    expect(h.push).not.toHaveBeenCalled()
    expect(assign).not.toHaveBeenCalled()
    // * The look is not asked again for the same address.
    expect(h.lookup).toHaveBeenCalledTimes(1)
  })

  it('stays away when the session\'s team is the only one where the person may connect', async () => {
    h.orgs.mockResolvedValue([ownerOfCiphera, memberOfClient])
    await drawn()
    expect(screen.queryByLabelText('Team')).toBeNull()
  })

  it('lets a member of the session\'s team move to the team where they may connect', async () => {
    h.user = { id: 'u1', email: 'person@example.com', org_id: 'org_c' }
    h.orgs.mockResolvedValue([ownerOfCiphera, memberOfClient])
    h.request.mockResolvedValue(req('no_permission', { team: { id: 'org_c', name: 'Client' } }))
    await drawn()
    expect(words()).toContain('You cannot connect sites to Client')
    const select = screen.getByLabelText('Team') as HTMLSelectElement
    expect(select.value).toBe('')
    h.request.mockResolvedValue(req('new'))
    fireEvent.change(select, { target: { value: 'org_a' } })
    expect(await screen.findByText('Pulse adds example.com to Ciphera as a new site.')).toBeTruthy()
    expect(h.switchTeam).toHaveBeenCalledWith('org_a', h.refresh)
  })

  it('a failed switch says so and keeps the card', async () => {
    h.orgs.mockResolvedValue([ownerOfCiphera, adminOfSide])
    h.switchTeam.mockRejectedValueOnce(new Error('switch failed'))
    await drawn()
    fireEvent.change(screen.getByLabelText('Team'), { target: { value: 'org_b' } })
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith("Couldn't switch to that team. Try again."))
    expect(words()).toContain('Pulse adds example.com to Ciphera as a new site.')
    expect(h.request).toHaveBeenCalledTimes(1)
  })
})

describe('leaving', () => {
  it('no card navigates by itself: the browser leaves only when a button\'s call answers', async () => {
    const outcomes: [Outcome, Record<string, unknown>][] = [
      ['new', {}], ['yours', { site_id: 's1' }], ['pending_deletion', {}], ['limit', { limit: { sites: 5, agreed: false } }],
      ['taken', {}], ['not_public', { host: 'example.local', return_host: 'example.local' }], ['no_permission', {}],
    ]
    for (const [outcome, extra] of outcomes) {
      h.request.mockResolvedValue(req(outcome, extra))
      const view = await drawn()
      await act(async () => {
        await new Promise((r) => setTimeout(r, 10))
      })
      view.unmount()
    }
    expect(assign).not.toHaveBeenCalled()
    expect(h.push).not.toHaveBeenCalled()
    expect(h.approve).not.toHaveBeenCalled()
    expect(h.cancel).not.toHaveBeenCalled()
  })
})
