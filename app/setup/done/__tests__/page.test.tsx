import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act, waitFor, fireEvent } from '@testing-library/react'
import { SWRConfig } from 'swr'

// --- Mocks ---------------------------------------------------------------

const mockPush = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: vi.fn(), prefetch: vi.fn() }),
}))
// /me as the server answers it today: no `setup_completed_at` on the team (the plan step's own fact is not published).
let meTeam: Record<string, unknown> = { id: 'org_1' }
vi.mock('@/lib/api/me', () => ({ getMe: () => Promise.resolve({ user_id: 'u1', teams: [meTeam], default_team_id: 'org_1' }) }))

let mockRole: string | undefined
vi.mock('@/lib/auth/context', () => ({
  useAuth: () => ({ user: { org_id: 'org_1', role: mockRole } }),
}))

const completeStep = vi.fn()
// best-way-B: onboarding cannot complete without a site, so the site the wizard
// holds is now the pivot these tests turn on. Mutable, reset to null each test.
let mockSite: { id: string; domain: string; install_status?: string; first_event_at?: string | null } | null = null
// The plan the return address names (the setup context reads plan, interval and limit), for the sheet's tests.
let mockPendingPlan: { planId: string; interval: string; limit: number } | null = null
vi.mock('@/lib/setup/context', () => ({
  useSetup: () => ({ site: mockSite, pendingPlan: mockPendingPlan, completeStep: (...args: unknown[]) => completeStep(...args) }),
}))
const A_SITE = { id: 'site_1', domain: 'example.com' }
// The done page now reads the sites fetch's own loading flag to decide the
// one-way onboarding write. Controllable so the load→settle race is testable.
let mockSitesLoading = false
vi.mock('@/lib/swr/sites', () => ({
  useSites: () => ({ isLoading: mockSitesLoading }),
}))

const completeOnboarding = vi.fn().mockResolvedValue({})
const completeSetup = vi.fn().mockResolvedValue(undefined)
vi.mock('@/lib/api/organization', () => ({
  completeOnboarding: (...args: unknown[]) => completeOnboarding(...args),
  completeSetup: (...args: unknown[]) => completeSetup(...args),
}))

const trackWelcomeCompleted = vi.fn()
const trackPlanPurchased = vi.fn()
vi.mock('@/lib/welcomeAnalytics', () => ({
  trackWelcomeCompleted: (...args: unknown[]) => trackWelcomeCompleted(...args),
  trackPlanPurchased: (...args: unknown[]) => trackPlanPurchased(...args),
}))

// The page no longer polls /realtime — it reads the server's install status
// through InstallStateBlock. Mock the hook rather than the whole SWR module's
// import chain.
vi.mock('@/lib/swr/dashboard', () => ({
  useInstallStatus: () => ({ data: undefined, mutate: vi.fn() }),
}))

const getSubscription = vi.fn()
// The price list, as GET /api/billing/catalog answers it: Business at 100,000 events, €19 a month or €190 a year.
const CATALOG = {
  currency: 'EUR',
  vat_rate: 21,
  yearly_months: 10,
  plans: { business: [{ limit: 100000, month: { price: 1900, business_price: 1570 }, year: { price: 19000, business_price: 15702 } }] },
}
vi.mock('@/lib/api/billing', () => ({
  getSubscription: (...args: unknown[]) => getSubscription(...args),
  getCatalog: () => Promise.resolve(CATALOG),
}))

// The setup flow's beta (R132, D1): with it the return from the checkout, and a member's arrival, are the sheet.
let beta: boolean | null = false
vi.mock('@/lib/features', () => ({ useSettledFeature: () => beta }))
let teamName: string | null = 'Northwind Studio'
let teamLoading = false
vi.mock('@/lib/swr/organizations', () => ({
  useOrganization: () => ({ organization: teamName ? { name: teamName } : null, isLoading: teamLoading }),
}))

vi.mock('framer-motion', () => ({
  motion: new Proxy({}, { get: () => ({ children, ...rest }: any) => <div className={rest.className}>{children}</div> }),
}))

vi.mock('@ciphera-net/facet', () => ({
  Button: ({ children, ...props }: any) => <button {...props}>{children}</button>,
  Spinner: (props: any) => <div data-testid="spinner" {...props} />,
}))

// The rebuilt page (direction B, 11-09-2026): the site's icon in a frame, the
// chip, and the confetti. Confetti is mocked to a marker so its MOUNTS can be
// counted — the gate it must obey is the same one welcome_completed obeys.
const confettiMounts = vi.fn()
vi.mock('@/components/setup/Confetti', () => ({
  default: () => { confettiMounts(); return <div data-testid="confetti" /> },
}))
vi.mock('@/components/setup/SiteChip', () => ({ default: ({ domain }: any) => <span data-testid="site-chip">{domain}</span> }))
vi.mock('@/components/sites/SiteFavicon', () => ({ SiteFavicon: () => <span data-testid="favicon" /> }))

import { ApiError } from '@/lib/api/client'
import { SETUP_COPY } from '@/lib/setup/copy'
import SetupDonePage from '../page'

function setSearch(search: string) {
  window.history.replaceState({}, '', '/setup/done' + search)
}

beforeEach(() => {
  meTeam = { id: 'org_1' }
  completeSetup.mockClear()
  mockSite = null
  mockPendingPlan = null
  mockRole = undefined
  beta = false
  teamName = 'Northwind Studio'
  teamLoading = false
  mockSitesLoading = false
  getSubscription.mockReset()
  mockPush.mockClear()
  completeStep.mockClear()
  completeOnboarding.mockReset()
  completeOnboarding.mockResolvedValue({})
  trackWelcomeCompleted.mockClear()
  trackPlanPurchased.mockClear()
  confettiMounts.mockClear()
})

afterEach(() => {
  vi.useRealTimers()
  setSearch('')
})

describe('SetupDonePage payment confirmation', () => {
  it('renders the success content directly for Personal skippers (no from=checkout)', () => {
    setSearch('')
    render(<SetupDonePage />)
    expect(screen.getByText(SETUP_COPY.done.heading)).toBeTruthy()
    expect(getSubscription).not.toHaveBeenCalled()
    // No checkout, no purchase.
    expect(trackPlanPurchased).not.toHaveBeenCalled()
  })

  it('confirms an active subscription before showing success', async () => {
    setSearch('?from=checkout')
    getSubscription.mockResolvedValue({ subscription_status: 'active' })
    render(<SetupDonePage />)
    // The success claim must be earned — confirming state first…
    expect(screen.getByText(/Confirming your payment/)).toBeTruthy()
    // …then flips once the subscription reads active.
    expect(await screen.findByText(SETUP_COPY.done.heading)).toBeTruthy()
    // The confirmation is the purchase, counted once for this screen.
    expect(trackPlanPurchased).toHaveBeenCalledTimes(1)
    expect(trackPlanPurchased).toHaveBeenCalledWith('setup')
  })

  it('shows the unconfirmed state when the subscription never activates', async () => {
    vi.useFakeTimers()
    setSearch('?from=checkout')
    getSubscription.mockResolvedValue({ subscription_status: '' })
    render(<SetupDonePage />)
    expect(screen.getByText(/Confirming your payment/)).toBeTruthy()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(90_000)
    })
    expect(screen.getByText(/couldn't confirm your payment/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'View billing' })).toBeTruthy()
    expect(screen.queryByText(SETUP_COPY.done.heading)).toBeNull()
    // A payment that never confirmed is no purchase.
    expect(trackPlanPurchased).not.toHaveBeenCalled()
  })

  it("resolves the server's recorded failure immediately: no 75 s wait on a payment that didn't go through", async () => {
    setSearch('?from=checkout')
    getSubscription.mockResolvedValue({ subscription_status: '', checkout_failed_at: '2026-12-06T17:00:00Z' })
    render(<SetupDonePage />)
    // The first poll reads the checkout's failure: the failed state appears without any timer advance.
    expect(await screen.findByText(/Your payment didn't go through/)).toBeTruthy()
    expect(
      screen.getByText(
        /The payment was declined or cancelled, so your plan wasn.t activated\. Nothing has been charged\. You can try again with the same or another payment method\./,
      ),
    ).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
    expect(screen.queryByText(SETUP_COPY.done.heading)).toBeNull()
    // A failed payment is no purchase.
    expect(trackPlanPurchased).not.toHaveBeenCalled()
  })

  it('gives persistent POLL failures their own state — never "couldn\'t confirm your payment"', async () => {
    vi.useFakeTimers()
    setSearch('?from=checkout')
    getSubscription.mockRejectedValue(new Error('500'))
    render(<SetupDonePage />)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000)
    })
    expect(screen.getByText(/We can't check your payment right now/)).toBeTruthy()
    // The old page rendered a 401/500 as "couldn't confirm your payment" —
    // a statement about the PAYMENT it had no basis for.
    expect(screen.queryByText(/couldn't confirm your payment/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Check again' })).toBeTruthy()
  })
})

describe('SetupDonePage completion gating (ruled B1 — F-B14)', () => {
  it('fires completion exactly once for a settled non-checkout arrival WITH a site', async () => {
    mockSite = A_SITE
    setSearch('')
    render(<SetupDonePage />)
    expect(screen.getByText(SETUP_COPY.done.heading)).toBeTruthy()
    expect(completeStep).toHaveBeenCalledWith('done')
    expect(trackWelcomeCompleted).toHaveBeenCalledTimes(1)
    expect(completeOnboarding).toHaveBeenCalledWith('org_1')
  })

  // 🔴 best-way-B: the one write of onboarding_completed_at must NOT fire for a
  // site-less workspace — that is the one-way door that stranded the two internal
  // orgs. The step and analytics still fire; only the server completion is gated.
  it('does NOT complete onboarding without a site, even when settled', async () => {
    mockSite = null
    setSearch('')
    render(<SetupDonePage />)
    expect(completeStep).toHaveBeenCalledWith('done')
    expect(trackWelcomeCompleted).toHaveBeenCalledTimes(1)
    expect(completeOnboarding).not.toHaveBeenCalled()
  })

  it('does NOT write completion while the sites fetch is still loading', () => {
    mockSitesLoading = true
    mockSite = null
    setSearch('')
    render(<SetupDonePage />)
    expect(completeOnboarding).not.toHaveBeenCalled()
  })

  // 🔴 The race the review caught: a shared one-shot ref would fire (and lock)
  // during the null-site load window, permanently missing the one-way write for
  // a user who DOES have a site. With a separate latch, the write survives the
  // load→settle transition and fires once the site resolves. This FAILS on the
  // shared-ref version.
  it('writes completion once a site resolves after the fetch settles', () => {
    mockSitesLoading = true
    mockSite = null
    setSearch('')
    const { rerender } = render(<SetupDonePage />)
    expect(completeOnboarding).not.toHaveBeenCalled()
    // fetch settles and the setup context resolves the site
    mockSitesLoading = false
    mockSite = A_SITE
    rerender(<SetupDonePage />)
    expect(completeOnboarding).toHaveBeenCalledWith('org_1')
    expect(completeOnboarding).toHaveBeenCalledTimes(1)
  })

  it('fires NOTHING while the confirming spinner is up', async () => {
    vi.useFakeTimers()
    setSearch('?from=checkout')
    getSubscription.mockResolvedValue({ subscription_status: '' })
    render(<SetupDonePage />)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000)
    })
    expect(screen.getByText(/Confirming your payment/)).toBeTruthy()
    // The abandoned-checkout funnel pollution: these all used to fire on mount.
    expect(completeStep).not.toHaveBeenCalled()
    expect(trackWelcomeCompleted).not.toHaveBeenCalled()
    expect(completeOnboarding).not.toHaveBeenCalled()
  })

  it('fires NOTHING for an unconfirmed or failed outcome', async () => {
    vi.useFakeTimers()
    setSearch('?from=checkout')
    getSubscription.mockResolvedValue({ subscription_status: '' })
    render(<SetupDonePage />)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(90_000)
    })
    expect(screen.getByText(/couldn't confirm your payment/)).toBeTruthy()
    expect(completeStep).not.toHaveBeenCalled()
    expect(completeOnboarding).not.toHaveBeenCalled()
  })

  it('fires completion once the payment is CONFIRMED (with a site)', async () => {
    mockSite = A_SITE
    setSearch('?from=checkout')
    getSubscription.mockResolvedValue({ subscription_status: 'active' })
    render(<SetupDonePage />)
    expect(await screen.findByText(SETUP_COPY.done.heading)).toBeTruthy()
    expect(screen.getByText(/Payment confirmed/)).toBeTruthy()
    // The heading is visible as soon as React commits the poll's result; the
    // completion calls are passive effects of that commit and may flush a
    // tick later on a busy runner (pipeline 2453 failed exactly here). Wait
    // for them instead of asserting in the same tick as the heading.
    await waitFor(() => {
      expect(completeStep).toHaveBeenCalledWith('done')
      expect(completeOnboarding).toHaveBeenCalledWith('org_1')
    })
    expect(trackWelcomeCompleted).toHaveBeenCalledTimes(1)
  })
})


// ---------------------------------------------------------------------------
// 🔴 Permanent vs transient completion failure.
//
// The write used to latch BEFORE the call resolved and swallow the outcome with
// `.catch(() => {})`, so a non-owner's permanent 403 and an owner's transient
// 5xx were handled identically — and neither was ever shown. These four tests
// pin the two apart; each fails against that version.
// ---------------------------------------------------------------------------
describe('SetupDonePage completion failure handling', () => {
  // * Same-mount rerender, NO key: a key change remounts and resets the refs in
  // * every version, which made the first draft of these tests vacuous — they
  // * passed against the very code they were written to condemn. The effect
  // * re-runs when a dep changes, so `sitesLoading` is flipped to drive it.
  function forceEffectRerun(rerender: (ui: React.ReactElement) => void) {
    mockSitesLoading = true
    rerender(<SetupDonePage />)
    mockSitesLoading = false
    mockSite = A_SITE
    rerender(<SetupDonePage />)
  }

  it('does NOT latch on a transient failure — it retries when the effect re-runs', async () => {
    mockSite = A_SITE
    completeOnboarding.mockReset()
    completeOnboarding.mockRejectedValueOnce(new ApiError('upstream blew up', 500))
    completeOnboarding.mockResolvedValue({})

    const { rerender } = render(<SetupDonePage />)
    await waitFor(() => expect(completeOnboarding).toHaveBeenCalledTimes(1))

    // The old code latched BEFORE awaiting, so a legitimate owner's transient
    // 5xx permanently skipped the estate's ONE write of onboarding_completed_at
    // and the org wall bounced them.
    forceEffectRerun(rerender)
    await waitFor(() => expect(completeOnboarding).toHaveBeenCalledTimes(2))
  })

  it('does NOT retry after a 403 — a permission answer cannot change', async () => {
    mockSite = A_SITE
    completeOnboarding.mockReset()
    completeOnboarding.mockRejectedValue(new ApiError('Only the owner can complete onboarding', 403))

    const { rerender } = render(<SetupDonePage />)
    await waitFor(() => expect(completeOnboarding).toHaveBeenCalledTimes(1))

    // Guards the OTHER regression the retry above invites: with the terminal
    // 403 state removed, every dep change would fire another doomed request.
    forceEffectRerun(rerender)
    await new Promise((r) => setTimeout(r, 20))
    expect(completeOnboarding).toHaveBeenCalledTimes(1)
  })

  it('never claims the team is ready when completion was forbidden', async () => {
    mockSite = A_SITE
    completeOnboarding.mockReset()
    completeOnboarding.mockRejectedValue(new ApiError('Only the owner can complete onboarding', 403))

    render(<SetupDonePage />)
    await waitFor(() => expect(screen.queryByText(SETUP_COPY.done.heading)).toBeNull())
    expect(screen.getByText(/team owner still has a step left/i)).toBeTruthy()
  })

  it('still shows the completion heading on the happy path', async () => {
    mockSite = A_SITE
    render(<SetupDonePage />)
    await waitFor(() => expect(completeOnboarding).toHaveBeenCalledTimes(1))
    expect(screen.getByText(SETUP_COPY.done.heading)).toBeTruthy()
  })
})

describe('SetupDonePage confetti (the visual twin of welcome_completed — F-B14)', () => {
  it('fires once for a settled non-checkout arrival with a site', async () => {
    setSearch('')
    mockSite = A_SITE
    render(<SetupDonePage />)
    await waitFor(() => expect(confettiMounts).toHaveBeenCalledTimes(1))
    expect(screen.getByTestId('confetti')).toBeTruthy()
  })

  it('fires NOTHING while the confirming spinner is up', async () => {
    setSearch('?from=checkout')
    mockSite = A_SITE
    getSubscription.mockImplementation(() => new Promise(() => {})) // never resolves
    render(<SetupDonePage />)
    await act(async () => { await new Promise((r) => setTimeout(r, 30)) })
    expect(confettiMounts).not.toHaveBeenCalled()
    expect(screen.queryByTestId('confetti')).toBeNull()
  })

  it('fires NOTHING for a failed payment — a celebration over an abandoned checkout is F-B14 in pixels', async () => {
    setSearch('?from=checkout')
    mockSite = A_SITE
    getSubscription.mockResolvedValue({ subscription_status: 'canceled', checkout_failed_at: '2026-12-06T17:00:00Z' })
    render(<SetupDonePage />)
    expect(await screen.findByText(/didn.t go through/)).toBeTruthy()
    expect(confettiMounts).not.toHaveBeenCalled()
  })

  it('a team that cancelled before and pays again is NOT told its payment failed while the webhook is on its way', async () => {
    // Billing audit 06-12-2026, fault 8: such a team reads `canceled` until the first-payment webhook lands, and the old
    // poll took that status for a failed payment.
    vi.useFakeTimers()
    setSearch('?from=checkout')
    getSubscription
      .mockResolvedValueOnce({ subscription_status: 'canceled' })
      .mockResolvedValueOnce({ subscription_status: 'canceled' })
      .mockResolvedValue({ subscription_status: 'active' })
    render(<SetupDonePage />)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_500)
    })
    expect(screen.queryByText(/didn.t go through/)).toBeNull()
    expect(screen.getByText(/Confirming your payment/)).toBeTruthy()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6_000)
    })
    expect(screen.queryByText(/didn.t go through/)).toBeNull()
    expect(screen.getByText(SETUP_COPY.done.heading)).toBeTruthy()
    expect(trackPlanPurchased).toHaveBeenCalledTimes(1)
  })

  it('fires once the payment is CONFIRMED', async () => {
    setSearch('?from=checkout')
    mockSite = A_SITE
    getSubscription.mockResolvedValue({ subscription_status: 'active' })
    render(<SetupDonePage />)
    expect(await screen.findByText(SETUP_COPY.done.heading)).toBeTruthy()
    await waitFor(() => expect(confettiMounts).toHaveBeenCalledTimes(1))
  })

  it('never celebrates for a non-owner whose completion was refused (403)', async () => {
    setSearch('')
    mockSite = A_SITE
    completeOnboarding.mockReset()
    completeOnboarding.mockRejectedValue(new ApiError('Only the owner can complete onboarding', 403))
    render(<SetupDonePage />)
    await waitFor(() => expect(completeOnboarding).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.getByText(/isn.t yours to complete/)).toBeTruthy())
    expect(screen.queryByTestId('confetti')).toBeNull()
  })

  it('shows the site as a chip and its icon in the frame, and exactly one button', async () => {
    setSearch('')
    mockSite = A_SITE
    render(<SetupDonePage />)
    expect(screen.getByTestId('site-chip').textContent).toBe('example.com')
    expect(screen.getByTestId('favicon')).toBeTruthy()
    expect(screen.getAllByRole('button')).toHaveLength(1)
    expect(screen.getByRole('button', { name: SETUP_COPY.doneButton })).toBeTruthy()
  })

  // Owner's ruling 11-09-2026: the CTA lands on the site that was just added,
  // not on a fleet of one card.
  it('lands the CTA on the new site\'s own dashboard', async () => {
    setSearch('')
    mockSite = A_SITE
    render(<SetupDonePage />)
    fireEvent.click(screen.getByRole('button', { name: SETUP_COPY.doneButton }))
    expect(mockPush).toHaveBeenCalledWith('/sites/site_1')
  })

  it('falls back to the fleet only when the wizard has no site to name', async () => {
    setSearch('')
    mockSite = null
    render(<SetupDonePage />)
    fireEvent.click(screen.getByRole('button', { name: SETUP_COPY.doneButton }))
    expect(mockPush).toHaveBeenCalledWith('/')
  })
})

// ── The setup flow's beta: the payment's return as the sheet (R132, D1; words R139, R108) ─────────────────────────────
describe('SetupDonePage with the setup flow beta (D1)', () => {
  const ACTIVE = { subscription_status: 'active', plan_id: 'business', billing_interval: 'year', event_limit: 100000, pageview_limit: 100000, next_charge_on: '2027-12-07' }
  beforeEach(() => {
    beta = true
  })

  it('confirms first, naming the plan the return address carries, then names the team, the plan and the next payment', async () => {
    setSearch('?from=checkout&plan=business&interval=year&limit=100000')
    mockPendingPlan = { planId: 'business', interval: 'year', limit: 100000 }
    mockSite = { id: 'site_1', domain: 'example.com', install_status: 'active' }
    let answer: (v: unknown) => void = () => {}
    getSubscription.mockReturnValue(new Promise((r) => (answer = r)))
    render(<SetupDonePage />)
    expect(screen.getByText('Confirming your payment')).toBeTruthy()
    expect(screen.getByText('Almost there')).toBeTruthy()
    expect(screen.getByText('Business')).toBeTruthy()
    expect(screen.getByText('100,000 a month')).toBeTruthy()
    expect(await screen.findByText('€190.00 a year, VAT included')).toBeTruthy()
    // Today's page is not drawn: no confetti, no "You're in!".
    expect(screen.queryByText(SETUP_COPY.done.heading)).toBeNull()
    await act(async () => answer(ACTIVE))
    expect(await screen.findByText('Northwind Studio is on Business')).toBeTruthy()
    expect(screen.getByText('Payment confirmed')).toBeTruthy()
    expect(screen.getByText('Your plan is active. The next payment is on 7 December 2027.')).toBeTruthy()
    expect(screen.getByText('7 December 2027')).toBeTruthy()
    expect(confettiMounts).not.toHaveBeenCalled()
    // The purchase and the setup's completion are counted as without the beta.
    expect(trackPlanPurchased).toHaveBeenCalledWith('setup')
    expect(completeStep).toHaveBeenCalledWith('done')
  })

  it('opens the dashboard after a confirmed payment at the end of the setup (the first visit is in)', async () => {
    setSearch('?from=checkout')
    mockSite = { id: 'site_1', domain: 'example.com', install_status: 'active' }
    getSubscription.mockResolvedValue(ACTIVE)
    render(<SetupDonePage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Open the dashboard' }))
    expect(mockPush).toHaveBeenCalledWith('/sites/site_1')
  })

  it('goes back to the setup when the site has had no visit yet, and adds a site when there is none (finding 3)', async () => {
    setSearch('?from=checkout')
    mockSite = { id: 'site_1', domain: 'example.com', install_status: 'never_installed', first_event_at: null }
    getSubscription.mockResolvedValue(ACTIVE)
    const { unmount } = render(<SetupDonePage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Back to the setup' }))
    expect(mockPush).toHaveBeenCalledWith('/setup/install')
    unmount()
    setSearch('?from=checkout')
    mockSite = null
    render(<SetupDonePage />)
    expect(await screen.findByText('Your plan is active. Add your site next, so Pulse can start counting.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Add your site' }))
    expect(mockPush).toHaveBeenCalledWith('/setup/site')
  })

  // R251: a person who paid first comes back here before the install; the setup then goes on, and the plan their address
  // named is answered in this visit's setup, so nothing there sends them back to the sheet.
  it('after paying first, goes back to the setup and passes the plan step in this visit, once (R251)', async () => {
    setSearch('?from=checkout&plan=business&interval=year&limit=100000')
    mockPendingPlan = { planId: 'business', interval: 'year', limit: 100000 }
    mockSite = { id: 'site_1', domain: 'example.com', install_status: 'never_installed', first_event_at: null }
    getSubscription.mockResolvedValue(ACTIVE)
    render(<SetupDonePage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Back to the setup' }))
    expect(mockPush).toHaveBeenCalledWith('/setup/install')
    expect(completeStep.mock.calls.filter(([step]) => step === 'plan')).toHaveLength(1)
  })

  it('a payment that did not go through passes no step: "Try again" reopens the sheet with the plan (R251)', async () => {
    setSearch('?from=checkout&plan=business&interval=year&limit=100000')
    mockPendingPlan = { planId: 'business', interval: 'year', limit: 100000 }
    mockSite = { id: 'site_1', domain: 'example.com', install_status: 'never_installed', first_event_at: null }
    getSubscription.mockResolvedValue({ subscription_status: '', checkout_failed_at: '2026-12-10T08:00:00Z' })
    render(<SetupDonePage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(mockPush).toHaveBeenCalledWith('/setup/plan?plan=business&interval=year&limit=100000')
    expect(completeStep).not.toHaveBeenCalledWith('plan')
  })

  it("says a failed payment in R108's words and tries again with the plan kept (finding 2)", async () => {
    setSearch('?from=checkout&plan=business&interval=year&limit=100000')
    mockPendingPlan = { planId: 'business', interval: 'year', limit: 100000 }
    getSubscription.mockResolvedValue({ subscription_status: '', checkout_failed_at: '2026-12-07T08:00:00Z' })
    render(<SetupDonePage />)
    expect(await screen.findByText("Your payment didn't go through")).toBeTruthy()
    expect(screen.getByText('Payment not taken')).toBeTruthy()
    expect(
      screen.getByText("The payment was declined or cancelled, so your plan wasn't activated. Nothing has been charged. You can try again with the same or another payment method."),
    ).toBeTruthy()
    expect(screen.getByText('Business')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(mockPush).toHaveBeenCalledWith('/setup/plan?plan=business&interval=year&limit=100000')
    expect(screen.getByRole('link', { name: 'View billing' }).getAttribute('href')).toBe('/settings/organization/billing')
  })

  it('names no plan before confirmation when the return address carries none, and tries again on the bare sheet', async () => {
    setSearch('?from=checkout')
    getSubscription.mockResolvedValue({ subscription_status: '', checkout_failed_at: '2026-12-07T08:00:00Z' })
    const { container } = render(<SetupDonePage />)
    expect(await screen.findByText("Your payment didn't go through")).toBeTruthy()
    expect(container.querySelector('[data-paid-plan]')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(mockPush).toHaveBeenCalledWith('/setup/plan')
  })

  it("says a check that could not run in its own words, and checks again", async () => {
    vi.useFakeTimers()
    setSearch('?from=checkout')
    getSubscription.mockRejectedValue(new Error('network'))
    render(<SetupDonePage />)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000)
    })
    expect(screen.getByText("We can't check your payment right now")).toBeTruthy()
    expect(screen.getByText("Pulse can't check right now")).toBeTruthy()
    const calls = getSubscription.mock.calls.length
    getSubscription.mockResolvedValue(ACTIVE)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Check again' }))
      await vi.advanceTimersByTimeAsync(10)
    })
    expect(getSubscription.mock.calls.length).toBeGreaterThan(calls)
    expect(screen.getByText('Northwind Studio is on Business')).toBeTruthy()
  })

  it('says a payment not confirmed in time in its own words', async () => {
    vi.useFakeTimers()
    setSearch('?from=checkout')
    getSubscription.mockResolvedValue({ subscription_status: '' })
    render(<SetupDonePage />)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(90_000)
    })
    expect(screen.getByText("We couldn't confirm your payment")).toBeTruthy()
    expect(screen.getByText('Pulse is still waiting for an answer')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })

  it('holds the confirmed page until the team is read, then names it', async () => {
    setSearch('?from=checkout')
    teamLoading = true
    teamName = null
    getSubscription.mockResolvedValue(ACTIVE)
    const { rerender } = render(<SetupDonePage />)
    await act(async () => {})
    expect(screen.getByText('Confirming your payment')).toBeTruthy()
    teamLoading = false
    teamName = 'Northwind Studio'
    rerender(<SetupDonePage />)
    expect(screen.getByText('Northwind Studio is on Business')).toBeTruthy()
  })

  it('never tells a member who is not the owner that the owner has a step left (finding 9)', async () => {
    setSearch('')
    mockRole = 'member'
    mockSite = A_SITE
    completeOnboarding.mockRejectedValue(new ApiError('Only the owner can complete onboarding', 403))
    render(<SetupDonePage />)
    expect(await screen.findByText("You're in Northwind Studio")).toBeTruthy()
    expect(screen.getByText("Your account is ready. The team's sites are on the dashboard.")).toBeTruthy()
    expect(screen.queryByText(/step left/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Open the dashboard' }))
    expect(mockPush).toHaveBeenCalledWith('/')
  })

  it("keeps today's page for the owner's own last page without a checkout", () => {
    setSearch('')
    mockRole = 'owner'
    render(<SetupDonePage />)
    expect(screen.getByText(SETUP_COPY.done.heading)).toBeTruthy()
  })

  it('draws nothing while the beta is not known', () => {
    beta = null
    setSearch('?from=checkout')
    getSubscription.mockReturnValue(new Promise(() => {}))
    const { container } = render(<SetupDonePage />)
    expect(container.innerHTML).toBe('')
  })
})

// R145, R146 and the reload: the confirmed sheet comes back with a reload, the dashboard rises from under it, and a
// confirmed payment records the plan step once the server publishes it.
describe('SetupDonePage with the setup flow beta: the reload, the rise, the plan step', () => {
  const ACTIVE = { subscription_status: 'active', plan_id: 'business', billing_interval: 'year', event_limit: 100000, pageview_limit: 100000, next_charge_on: '2027-12-07' }
  beforeEach(() => {
    beta = true
  })

  it('keeps ?from=paid in the address once the payment is confirmed (without the beta, nothing, as today)', async () => {
    setSearch('?from=checkout&interval=year&limit=100000&plan=business')
    getSubscription.mockResolvedValue(ACTIVE)
    const { unmount } = render(<SetupDonePage />)
    await screen.findByText('Northwind Studio is on Business')
    expect(window.location.search).toBe('?from=paid')
    unmount()
    beta = false
    setSearch('?from=checkout')
    render(<SetupDonePage />)
    await screen.findByText(SETUP_COPY.done.heading)
    expect(window.location.search).toBe('')
  })

  it('a reload of the confirmed payment shows the confirmed sheet again, read once and counted never', async () => {
    setSearch('?from=paid')
    mockSite = { id: 'site_1', domain: 'example.com', install_status: 'active' }
    getSubscription.mockResolvedValue(ACTIVE)
    render(<SetupDonePage />)
    expect(await screen.findByText('Northwind Studio is on Business')).toBeTruthy()
    expect(screen.getByText('Payment confirmed')).toBeTruthy()
    expect(getSubscription).toHaveBeenCalledTimes(1)
    expect(trackPlanPurchased).not.toHaveBeenCalled()
    expect(trackWelcomeCompleted).not.toHaveBeenCalled()
    expect(screen.queryByText(SETUP_COPY.done.heading)).toBeNull()
    expect(confettiMounts).not.toHaveBeenCalled()
  })

  it('a reload whose subscription is no longer active is the owner\'s last page, as without a checkout', async () => {
    setSearch('?from=paid')
    getSubscription.mockResolvedValue({ subscription_status: 'canceled' })
    render(<SetupDonePage />)
    expect(await screen.findByText(SETUP_COPY.done.heading)).toBeTruthy()
  })

  it('without the beta, a ?from=paid address is today\'s page and asks nothing', () => {
    beta = false
    setSearch('?from=paid')
    render(<SetupDonePage />)
    expect(screen.getByText(SETUP_COPY.done.heading)).toBeTruthy()
    expect(getSubscription).not.toHaveBeenCalled()
  })

  it('the dashboard waits under the confirmed sheet and rises on "Open the dashboard" (R145)', async () => {
    setSearch('?from=checkout')
    mockSite = { id: 'site_1', domain: 'example.com', install_status: 'active' }
    getSubscription.mockResolvedValue(ACTIVE)
    const { container } = render(<SetupDonePage />)
    const open = await screen.findByRole('button', { name: 'Open the dashboard' })
    const peek = container.querySelector('.ob-peek') as HTMLElement
    expect(peek).toBeTruthy()
    await waitFor(() => expect(peek.getAttribute('data-peek')).toBe('up'))
    fireEvent.click(open)
    // jsdom has no view transitions: the rise is a plain move, to the site's dashboard.
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/sites/site_1'))
  })

  it('nothing waits under the sheet when the next step is not the dashboard', async () => {
    setSearch('?from=checkout')
    mockSite = { id: 'site_1', domain: 'example.com', install_status: 'never_installed', first_event_at: null }
    getSubscription.mockResolvedValue(ACTIVE)
    const { container } = render(<SetupDonePage />)
    await screen.findByRole('button', { name: 'Back to the setup' })
    expect(container.querySelector('.ob-peek')).toBeNull()
  })

  it('a confirmed payment records the plan step once the server publishes the fact (R146), and never before', async () => {
    setSearch('?from=checkout')
    getSubscription.mockResolvedValue(ACTIVE)
    const { unmount } = render(<SetupDonePage />)
    await screen.findByText('Northwind Studio is on Business')
    expect(completeSetup).not.toHaveBeenCalled()
    unmount()
    meTeam = { id: 'org_1', setup_completed_at: null }
    setSearch('?from=checkout')
    // A fresh cache: /me is read once and kept for minutes, as in the app.
    render(<SWRConfig value={{ provider: () => new Map() }}><SetupDonePage /></SWRConfig>)
    await screen.findByText('Northwind Studio is on Business')
    await waitFor(() => expect(completeSetup).toHaveBeenCalledWith('org_1'))
    expect(completeSetup).toHaveBeenCalledTimes(1)
  })
})
