import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// * The site a person named before they had an account (lib/setup/chosen-site.ts).
// * Two things are pinned here: adding it does exactly what the setup step's
// * form does, in an order that survives the full navigation that follows; and
// * the record left for the setup step when adding fails cannot carry anything
// * but a host and a short reason, and is read once.

const createSite = vi.fn()
const detectFramework = vi.fn()
vi.mock('@/lib/api/sites', () => ({
  createSite: (...a: unknown[]) => createSite(...a),
  detectFramework: (...a: unknown[]) => detectFramework(...a),
}))

const markOnboardingComplete = vi.fn()
vi.mock('@/lib/auth/landing-target', () => ({
  markOnboardingComplete: (...a: unknown[]) => markOnboardingComplete(...a),
}))

const trackWelcomeSiteAdded = vi.fn()
vi.mock('@/lib/welcomeAnalytics', () => ({
  trackWelcomeSiteAdded: (...a: unknown[]) => trackWelcomeSiteAdded(...a),
}))

vi.mock('@/lib/utils/timezones', () => ({ browserTimeZone: () => 'Europe/Brussels' }))

import { ApiError } from '@/lib/api/client'
import {
  DETECTION_BUDGET_MS,
  HANDOFF_TTL_MS,
  addChosenSite,
  chosenSiteFrom,
  claimSiteHandoff,
  rememberSiteHandoff,
} from '../chosen-site'

const SITE = { id: 's1', domain: 'example.com', name: 'example.com' }

beforeEach(() => {
  vi.clearAllMocks()
  sessionStorage.clear()
  createSite.mockResolvedValue(SITE)
  detectFramework.mockResolvedValue({ framework: 'wordpress' })
  markOnboardingComplete.mockResolvedValue(undefined)
})
afterEach(() => vi.useRealTimers())

describe('chosenSiteFrom', () => {
  it.each(['example.com', 'shop.example.co.uk', 'xn--mnchen-3ya.de'])('reads %s', (host) => {
    expect(chosenSiteFrom(host)).toBe(host)
  })

  // Ignored, never repaired: the setup step's own form is where an address is cleaned up.
  it.each([
    'https://example.com', 'example.com/pricing', 'example.com:8443', 'Example.com', ' example.com',
    'localhost', '203.0.113.7', 'example.com&x=1', '<script>', '', null, undefined,
  ])('ignores %j', (value) => {
    expect(chosenSiteFrom(value)).toBeNull()
  })
})

describe('addChosenSite', () => {
  it('adds the site as the setup step does: the domain as its name, the device timezone', async () => {
    const outcome = await addChosenSite('example.com', 'org-1')
    expect(createSite).toHaveBeenCalledTimes(1)
    expect(createSite).toHaveBeenCalledWith({ name: 'example.com', domain: 'example.com', timezone: 'Europe/Brussels' })
    expect(outcome).toEqual({ added: true, site: SITE })
  })

  it('counts the funnel step, writes the onboarding flag and asks for the platform', async () => {
    await addChosenSite('example.com', 'org-1')
    expect(trackWelcomeSiteAdded).toHaveBeenCalledTimes(1)
    expect(markOnboardingComplete).toHaveBeenCalledWith('org-1')
    expect(detectFramework).toHaveBeenCalledWith('example.com')
  })

  it('waits for the flag before it answers: the caller leaves the page next', async () => {
    let flagWritten = false
    markOnboardingComplete.mockImplementation(
      () => new Promise<void>((resolve) => setTimeout(() => { flagWritten = true; resolve() }, 30)),
    )
    await addChosenSite('example.com', 'org-1')
    expect(flagWritten).toBe(true)
  })

  it('gives platform detection its budget and no more', async () => {
    vi.useFakeTimers()
    detectFramework.mockReturnValue(new Promise(() => {})) // a site that never answers
    let settled = false
    const pending = addChosenSite('example.com', 'org-1').then((o) => { settled = true; return o })

    await vi.advanceTimersByTimeAsync(DETECTION_BUDGET_MS - 1)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await expect(pending).resolves.toEqual({ added: true, site: SITE })
  })

  it('does not wait out the budget when detection answers sooner', async () => {
    const startedAt = Date.now()
    await addChosenSite('example.com', 'org-1')
    expect(Date.now() - startedAt).toBeLessThan(DETECTION_BUDGET_MS / 2)
  })

  it('still counts as added when detection fails', async () => {
    detectFramework.mockRejectedValue(new Error('no route'))
    await expect(addChosenSite('example.com', 'org-1')).resolves.toEqual({ added: true, site: SITE })
  })

  it('writes no flag when the team is not known, and still adds the site', async () => {
    const outcome = await addChosenSite('example.com', null)
    expect(outcome.added).toBe(true)
    expect(markOnboardingComplete).not.toHaveBeenCalled()
  })

  it("answers with the server's own reason when the domain is refused, and does nothing more", async () => {
    createSite.mockRejectedValue(
      new ApiError('Something went wrong', 409, { error: 'This domain is already registered to another site.', code: 'DOMAIN_TAKEN' }),
    )
    const outcome = await addChosenSite('example.com', 'org-1')
    expect(outcome).toEqual({ added: false, message: 'This domain is already registered to another site.' })
    expect(trackWelcomeSiteAdded).not.toHaveBeenCalled()
    expect(markOnboardingComplete).not.toHaveBeenCalled()
    expect(detectFramework).not.toHaveBeenCalled()
  })

  it('says to try again, not that the domain is wrong, when Pulse failed', async () => {
    createSite.mockRejectedValue(new ApiError('Server error', 502, { error: 'bad gateway' }))
    const outcome = await addChosenSite('example.com', 'org-1')
    expect(outcome.added).toBe(false)
    if (!outcome.added) {
      expect(outcome.message).toMatch(/try again/i)
      expect(outcome.message).not.toMatch(/bad gateway/i)
    }
  })

  it('never throws, whatever the request did', async () => {
    createSite.mockRejectedValue(new TypeError('Failed to fetch'))
    const outcome = await addChosenSite('example.com', 'org-1')
    expect(outcome.added).toBe(false)
  })
})

describe('the record left for the setup step', () => {
  const REASON = 'This domain is already registered to another site.'

  it('hands the address and the reason over', () => {
    rememberSiteHandoff('example.com', REASON)
    expect(claimSiteHandoff()).toEqual({ domain: 'example.com', message: REASON })
  })

  it('is read once', () => {
    rememberSiteHandoff('example.com', REASON)
    claimSiteHandoff()
    expect(claimSiteHandoff()).toBeNull()
    expect(sessionStorage.length).toBe(0)
  })

  it('lives in this tab only: nothing is written to localStorage', () => {
    rememberSiteHandoff('example.com', REASON)
    expect(localStorage.length).toBe(0)
  })

  it('is dropped once it is older than ten minutes, and removed all the same', () => {
    const then = 1_000_000
    rememberSiteHandoff('example.com', REASON, then)
    expect(claimSiteHandoff(then + HANDOFF_TTL_MS + 1)).toBeNull()
    expect(sessionStorage.length).toBe(0)
  })

  it('is still good at exactly ten minutes', () => {
    const then = 1_000_000
    rememberSiteHandoff('example.com', REASON, then)
    expect(claimSiteHandoff(then + HANDOFF_TTL_MS)).toEqual({ domain: 'example.com', message: REASON })
  })

  it('is dropped when it claims to come from the future', () => {
    rememberSiteHandoff('example.com', REASON, 2_000_000)
    expect(claimSiteHandoff(1_000_000)).toBeNull()
  })

  // Whatever sits under the key, only a host and a short reason of ours come out.
  it.each([
    ['a domain that is no host', { domain: 'https://evil.example/x', message: REASON, at: 1 }],
    ['no reason', { domain: 'example.com', message: '', at: 1 }],
    ['a reason that is no string', { domain: 'example.com', message: { html: '<b>x</b>' }, at: 1 }],
    ['a reason longer than any of ours', { domain: 'example.com', message: 'x'.repeat(401), at: 1 }],
    ['no time', { domain: 'example.com', message: REASON }],
    ['null', null],
    ['a bare string', 'example.com'],
  ])('ignores a record with %s', (_what, value) => {
    sessionStorage.setItem('pulse_setup_site_handoff', JSON.stringify(value))
    expect(claimSiteHandoff(1)).toBeNull()
    expect(sessionStorage.getItem('pulse_setup_site_handoff')).toBeNull()
  })

  it('ignores text that is no JSON', () => {
    sessionStorage.setItem('pulse_setup_site_handoff', '{not json')
    expect(claimSiteHandoff()).toBeNull()
  })

  it('costs the prefill only when storage cannot be used', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied') })
    expect(() => rememberSiteHandoff('example.com', REASON)).not.toThrow()
    setItem.mockRestore()
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied') })
    expect(claimSiteHandoff()).toBeNull()
    getItem.mockRestore()
  })
})
