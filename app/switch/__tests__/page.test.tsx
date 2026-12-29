import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import type { SubscriptionDetails } from '@/lib/api/billing'

// /switch had ZERO tests of any kind while carrying live proration estimates
// and plan changes (F-F1) — a defect density the recon correlated exactly with
// the coverage hole. These pin the E1 rebuild's contracts.

// --- Mocks ---------------------------------------------------------------

const mockPush = vi.fn()
const mockReplace = vi.fn()
const mockBack = vi.fn()
let mockSearch = ''
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace, back: mockBack }),
  useSearchParams: () => new URLSearchParams(mockSearch),
}))

vi.mock('@/lib/auth/context', () => ({
  useAuth: () => ({ user: { org_id: 'org_1' }, loading: false }),
}))

let mockSubscription: SubscriptionDetails | undefined
let mockSubscriptionError: Error | undefined
const mutateSubscription = vi.fn()
vi.mock('@/lib/swr/dashboard', () => ({
  useSubscription: () => ({
    data: mockSubscription,
    error: mockSubscriptionError,
    isLoading: false,
    mutate: mutateSubscription,
  }),
}))

const estimatePlanChange = vi.fn()
const changePlan = vi.fn()
const getSubscription = vi.fn()
const getBillingOffer = vi.fn()
vi.mock('@/lib/api/billing', () => ({
  // The one purchasable plan (business) needs a price at the tier the tests
  // select (10000 — the legacy solo subscriber's own tier): an unpriced card
  // is DISABLED by design (F-B12), which is a nice accidental proof the guard
  // works, but not what these tests are for. GET /api/billing/catalog's 10k
  // tier (list A+, 07-11-2026): cents with VAT, the year the server's figure.
  getCatalog: vi.fn().mockResolvedValue({ currency: 'EUR', vat_rate: 21, yearly_months: 10, plans: { business: [{ limit: 10000, month: { price: 900, business_price: 744 }, year: { price: 9000, business_price: 7438 } }] } }),
  getSubscription: (...a: unknown[]) => getSubscription(...a),
  // Read only with ?offer=<id> (PUL-105).
  getBillingOffer: (...a: unknown[]) => getBillingOffer(...a),
  changePlan: (...a: unknown[]) => changePlan(...a),
  estimatePlanChange: (...a: unknown[]) => estimatePlanChange(...a),
  // PlanSummary/PaymentForm imports:
  calculateVAT: vi.fn().mockResolvedValue({ base_amount: '7.00', vat_rate: 21, vat_amount: '1.47', total_amount: '8.47', vat_exempt: false, vat_reason: '' }),
  createCheckoutSession: vi.fn().mockResolvedValue({ url: 'https://checkout.example/x' }),
}))

vi.mock('framer-motion', () => ({
  AnimatePresence: ({ children }: any) => <>{children}</>,
  motion: new Proxy({}, { get: () => ({ children, ...rest }: any) => <div className={rest.className}>{children}</div> }),
}))

vi.mock('@ciphera-net/facet', () => ({
  Button: ({ children, ...props }: any) => <button {...props}>{children}</button>,
  Spinner: () => <div data-testid="spinner" />,
  LoadingOverlay: () => <div data-testid="overlay" />,
  Input: (props: any) => <input {...props} />,
  Switcher: ({ options, value, onChange, 'aria-label': ariaLabel }: any) => (
    <div role="radiogroup" aria-label={ariaLabel}>
      {options.map((o: any) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  ),
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
  getAuthErrorMessage: () => 'error',
  cn: (...args: any[]) => args.filter((a) => typeof a === 'string').join(' '),
}))

vi.mock('@/lib/cdn', () => ({ cdnUrl: (p: string) => p }))

const trackPlanPurchased = vi.fn()
const trackPlanPicked = vi.fn()
const trackPlanChanged = vi.fn()
vi.mock('@/lib/welcomeAnalytics', () => ({
  trackPlanPurchased: (...a: unknown[]) => trackPlanPurchased(...a),
  trackPlanPicked: (...a: unknown[]) => trackPlanPicked(...a),
  trackPlanChanged: (...a: unknown[]) => trackPlanChanged(...a),
}))

// The heavy checkout composition is not under test here — the wizard's own
// tests cover it. Stubs keep the checkout-mode render observable.
vi.mock('@/components/checkout/PlanSummary', () => ({
  default: (props: any) => <div data-testid="plan-summary" data-offer-id={props.offer?.id} data-renews-on={props.offer?.renewsOn} />,
}))
vi.mock('@/components/checkout/PaymentForm', () => ({
  default: (props: any) => <div data-testid="payment-form" data-return-to={props.returnTo} data-offer-id={props.offerId} />,
}))
vi.mock('@/components/billing/TierSlider', () => ({
  default: () => <div data-testid="tier-slider" />,
}))

import { SWRConfig } from 'swr'
import { toast } from '@ciphera-net/facet'
import SwitchPage from '../page'

const activeSolo: SubscriptionDetails = {
  plan_id: 'solo',
  subscription_status: 'active',
  next_charge_on: '2026-09-15',
  billing_interval: 'month',
  pageview_limit: 10000,
  has_payment_method: true,
}

function setSearch(search: string) {
  mockSearch = search
  window.history.replaceState({}, '', '/switch' + search)
}

beforeEach(() => {
  mockSubscription = { ...activeSolo }
  mockSubscriptionError = undefined
  mockPush.mockClear()
  mockReplace.mockClear()
  mutateSubscription.mockClear()
  estimatePlanChange.mockReset()
  changePlan.mockReset()
  getSubscription.mockReset()
  getBillingOffer.mockReset()
  trackPlanPurchased.mockClear()
  trackPlanPicked.mockClear()
  trackPlanChanged.mockClear()
  setSearch('')
})

describe('/switch guard (ruled F-B2: fetch error ≠ bounce to onboarding)', () => {
  it('renders the error card with retry when the subscription fetch failed — never a redirect', async () => {
    mockSubscription = undefined
    mockSubscriptionError = new Error('blip')
    render(<SwitchPage />)
    expect(await screen.findByText(/Couldn.t load your subscription/)).toBeTruthy()
    // The old guard sent an active subscriber into onboarding — where a second
    // checkout was live.
    expect(mockReplace).not.toHaveBeenCalled()
    expect(mockPush).not.toHaveBeenCalled()
  })

  it('past_due goes to billing recovery, not a plan picker', async () => {
    mockSubscription = { ...activeSolo, subscription_status: 'past_due' }
    render(<SwitchPage />)
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/settings/organization/billing'))
  })

  it('a free (never-subscribed) org is ADMITTED — /switch owns every plan change (ruled E1)', async () => {
    mockSubscription = {
      ...activeSolo,
      plan_id: 'free',
      subscription_status: '',
      billing_interval: '',
      pageview_limit: 5000,
      has_payment_method: false,
      next_charge_on: null,
    }
    render(<SwitchPage />)
    expect(await screen.findByText('Switch your plan')).toBeTruthy()
    expect(screen.getByText(/you.ll enter payment details on the next step/i)).toBeTruthy()
    expect(mockReplace).not.toHaveBeenCalled()
  })
})

describe('/switch checkout mode (no mandate on file)', () => {
  it('selecting a plan renders the checkout composition with returnTo="switch" — never an estimate call', async () => {
    mockSubscription = {
      ...activeSolo,
      plan_id: 'free',
      subscription_status: '',
      billing_interval: '',
      pageview_limit: 5000,
      has_payment_method: false,
      next_charge_on: null,
    }
    render(<SwitchPage />)
    const businessCard = await screen.findByText('Business')
    fireEvent.click(businessCard.closest('button')!)

    expect(await screen.findByTestId('payment-form')).toBeTruthy()
    // The whole point of E1's backend half: the Mollie return lands back on
    // /switch, never on the onboarding done page.
    expect(screen.getByTestId('payment-form').getAttribute('data-return-to')).toBe('switch')
    expect(estimatePlanChange).not.toHaveBeenCalled()
  })

  it('a granted org (active but no mandate) also gets the checkout path, not an in-place charge', async () => {
    mockSubscription = {
      ...activeSolo,
      plan_id: 'pioneer',
      has_payment_method: false,
      next_charge_on: null,
      grant_expires_on: '2027-04-27',
    }
    render(<SwitchPage />)
    const businessCard = await screen.findByText('Business')
    fireEvent.click(businessCard.closest('button')!)
    expect(await screen.findByTestId('payment-form')).toBeTruthy()
    expect(estimatePlanChange).not.toHaveBeenCalled()
  })
})

describe('/switch in-place review (mandate on file)', () => {
  it('renders calendar dates VERBATIM from the estimate — no timezone can shift the day (F-B3)', async () => {
    estimatePlanChange.mockResolvedValue({
      direction: 'downgrade',
      currency: 'EUR',
      current_plan_end: '2026-09-15',
      new_plan_start: '2026-09-16',
      new_plan_cost: 700,
      refund_amount: 0,
    })
    render(<SwitchPage />)
    const businessCard = await screen.findByText('Business')
    fireEvent.click(businessCard.closest('button')!)

    // 2026-09-15 is a Tuesday; the weekday comes from the calendar date itself.
    expect(await screen.findByText('Tue, 15/09/2026')).toBeTruthy()
    expect(screen.getByText('Wed, 16/09/2026')).toBeTruthy()
  })

  it('an upgrade review shows the on-file payment method and the no-redirect promise', async () => {
    estimatePlanChange.mockResolvedValue({
      direction: 'upgrade',
      currency: 'EUR',
      charge_amount: 1600,
      next_renewal: '2026-09-15',
    })
    render(<SwitchPage />)
    const businessCard = await screen.findByText('Business')
    fireEvent.click(businessCard.closest('button')!)

    expect(await screen.findByText('On file')).toBeTruthy()
    expect(screen.getByText(/You stay on this page — no checkout redirect, no onboarding screens\./)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Pay €16\.00 & switch/ })).toBeTruthy()
  })
})

describe('/switch done step honesty (F-B17)', () => {
  it('a scheduled downgrade says SCHEDULED — never "You\'re now on"', async () => {
    estimatePlanChange.mockResolvedValue({
      direction: 'downgrade',
      currency: 'EUR',
      current_plan_end: '2026-09-15',
      new_plan_start: '2026-09-16',
      new_plan_cost: 700,
    })
    changePlan.mockResolvedValue({ ok: true })
    render(<SwitchPage />)
    const businessCard = await screen.findByText('Business')
    fireEvent.click(businessCard.closest('button')!)
    // The Confirm button exists (disabled) before the estimate lands — wait
    // for the estimate panel so the click actually fires.
    await screen.findByText('Change summary')
    const confirm = screen.getByRole('button', { name: 'Confirm switch' })
    await act(async () => { fireEvent.click(confirm) })

    expect(await screen.findByText('Plan change scheduled')).toBeTruthy()
    expect(screen.getByText(/You stay on Solo until/)).toBeTruthy()
    expect(screen.queryByText(/You're now on/)).toBeNull()
    // Ruled E1: Done returns to billing.
    expect(screen.getByRole('button', { name: 'Back to billing' })).toBeTruthy()
  })

  it('an immediate upgrade may honestly say "You\'re now on"', async () => {
    estimatePlanChange.mockResolvedValue({
      direction: 'upgrade',
      currency: 'EUR',
      charge_amount: 1600,
    })
    changePlan.mockResolvedValue({ ok: true })
    render(<SwitchPage />)
    const businessCard = await screen.findByText('Business')
    fireEvent.click(businessCard.closest('button')!)
    const pay = await screen.findByRole('button', { name: /Pay .* & switch/ })
    await act(async () => { fireEvent.click(pay) })

    expect(await screen.findByText(/You're now on Business/)).toBeTruthy()
  })
})

// The server refuses a plan change while the bank still has the renewal, and while a payment is open: what the days left
// are worth is not known then. The page says so in the server's words.
describe('/switch says why a plan change waits', () => {
  const AT_THE_BANK = 'Your bank is still confirming your last payment. You can change your plan as soon as it has arrived.'
  const OPEN = "Your last payment didn't go through. Pay the open amount first, then change your plan."
  const GENERAL = "Couldn't calculate the cost of this change."
  const UPGRADE = { direction: 'upgrade', currency: 'EUR', charge_amount: 1600 }
  const pickBusiness = async () => fireEvent.click((await screen.findByText('Business')).closest('button')!)

  it('while the bank has the renewal: the reason, no switch, and the cost once it has arrived', async () => {
    estimatePlanChange.mockRejectedValueOnce({ status: 409, data: { code: 'payment_in_flight', error: AT_THE_BANK } })
    estimatePlanChange.mockResolvedValueOnce(UPGRADE)
    render(<SwitchPage />)
    await pickBusiness()
    expect(await screen.findByText(AT_THE_BANK)).toBeTruthy()
    expect(screen.queryByText(GENERAL)).toBeNull()
    expect((screen.getByRole('button', { name: 'Confirm switch' }) as HTMLButtonElement).disabled).toBe(true)
    expect(mutateSubscription).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('button', { name: /Pay €16\.00 & switch/ })).toBeTruthy()
    expect(screen.queryByText(AT_THE_BANK)).toBeNull()
  })

  it('while a payment is open: the reason, and the subscription is read again, which leads to Billing', async () => {
    estimatePlanChange.mockRejectedValue({ status: 409, data: { code: 'payment_past_due', error: OPEN } })
    render(<SwitchPage />)
    await pickBusiness()
    expect(await screen.findByText(OPEN)).toBeTruthy()
    expect(mutateSubscription).toHaveBeenCalledTimes(1)
  })

  it('the same when the payment failed between the estimate and the switch', async () => {
    estimatePlanChange.mockResolvedValue(UPGRADE)
    changePlan.mockRejectedValue({ status: 409, data: { code: 'payment_past_due', error: OPEN } })
    render(<SwitchPage />)
    await pickBusiness()
    const pay = await screen.findByRole('button', { name: /Pay .* & switch/ })
    await act(async () => { fireEvent.click(pay) })
    expect(toast.error).toHaveBeenCalledWith(OPEN)
    expect(mutateSubscription).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['a server error', { status: 500, data: { error: 'pq: connection refused' } }],
    ['a refusal without words', { status: 409, data: {} }],
    ['no answer at all', new TypeError('Failed to fetch')],
  ])('%s keeps the general line', async (_name, err) => {
    estimatePlanChange.mockRejectedValue(err)
    render(<SwitchPage />)
    await pickBusiness()
    expect(await screen.findByText(GENERAL)).toBeTruthy()
    expect(mutateSubscription).not.toHaveBeenCalled()
  })
})

describe('/switch counts the billing steps', () => {
  const pickBusiness = async () => {
    const businessCard = await screen.findByText('Business')
    fireEvent.click(businessCard.closest('button')!)
  }
  const UPGRADE = { direction: 'upgrade', currency: 'EUR', charge_amount: 1600 }
  const UPGRADE_BUTTON = /Pay .* & switch/

  it('counts the pick of a plan once, and nothing before it', async () => {
    estimatePlanChange.mockResolvedValue(UPGRADE)
    render(<SwitchPage />)
    await screen.findByText('Business')
    expect(trackPlanPicked).not.toHaveBeenCalled()
    await pickBusiness()
    await screen.findByRole('button', { name: UPGRADE_BUTTON })
    expect(trackPlanPicked).toHaveBeenCalledTimes(1)
    expect(trackPlanPicked).toHaveBeenCalledWith('switch')
  })

  it('counts a confirmed upgrade once, with its direction', async () => {
    estimatePlanChange.mockResolvedValue(UPGRADE)
    changePlan.mockResolvedValue({ ok: true })
    render(<SwitchPage />)
    await pickBusiness()
    const pay = await screen.findByRole('button', { name: UPGRADE_BUTTON })
    expect(trackPlanChanged).not.toHaveBeenCalled()
    await act(async () => { fireEvent.click(pay) })
    await waitFor(() => expect(trackPlanChanged).toHaveBeenCalledTimes(1))
    expect(trackPlanChanged).toHaveBeenCalledWith('upgrade')
  })

  it('counts a confirmed downgrade once, with its direction', async () => {
    estimatePlanChange.mockResolvedValue({
      direction: 'downgrade',
      currency: 'EUR',
      current_plan_end: '2026-09-15',
      new_plan_start: '2026-09-16',
      new_plan_cost: 700,
    })
    changePlan.mockResolvedValue({ ok: true })
    render(<SwitchPage />)
    await pickBusiness()
    await screen.findByText('Change summary')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirm switch' })) })
    await waitFor(() => expect(trackPlanChanged).toHaveBeenCalledTimes(1))
    expect(trackPlanChanged).toHaveBeenCalledWith('downgrade')
  })

  it('counts a change the server holds pending', async () => {
    estimatePlanChange.mockResolvedValue(UPGRADE)
    changePlan.mockResolvedValue({ ok: true, pending: true })
    render(<SwitchPage />)
    await pickBusiness()
    const pay = await screen.findByRole('button', { name: UPGRADE_BUTTON })
    await act(async () => { fireEvent.click(pay) })
    await waitFor(() => expect(trackPlanChanged).toHaveBeenCalledWith('upgrade'))
    expect(trackPlanChanged).toHaveBeenCalledTimes(1)
  })

  it('counts nothing when the server refuses the change', async () => {
    estimatePlanChange.mockResolvedValue(UPGRADE)
    changePlan.mockRejectedValue({ data: { error: 'a plan change is already pending' } })
    render(<SwitchPage />)
    await pickBusiness()
    const pay = await screen.findByRole('button', { name: UPGRADE_BUTTON })
    await act(async () => { fireEvent.click(pay) })
    expect(changePlan).toHaveBeenCalledTimes(1)
    expect(trackPlanChanged).not.toHaveBeenCalled()
  })
})

describe('/switch return from Mollie (?from=checkout)', () => {
  it('confirms before celebrating, then lands on "Plan updated → Back to billing"', async () => {
    setSearch('?from=checkout')
    getSubscription.mockResolvedValue({ subscription_status: 'active', plan_id: 'team' })
    render(<SwitchPage />)
    expect(screen.getByText(/Confirming your payment/)).toBeTruthy()
    expect(await screen.findByText('Plan updated')).toBeTruthy()
    expect(screen.getByText(/Payment confirmed/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Back to billing' })).toBeTruthy()
    // The confirmation is the purchase, counted once for this screen.
    expect(trackPlanPurchased).toHaveBeenCalledTimes(1)
    expect(trackPlanPurchased).toHaveBeenCalledWith('switch')
  })

  it("the server's recorded failure resolves immediately to the failed state", async () => {
    setSearch('?from=checkout')
    getSubscription.mockResolvedValue({ subscription_status: '', checkout_failed_at: '2026-12-06T17:00:00Z' })
    render(<SwitchPage />)
    expect(await screen.findByText(/Your payment didn't go through/)).toBeTruthy()
    expect(
      screen.getByText(
        /The payment was declined or cancelled, so your plan wasn.t activated\. Nothing has been charged\. You can try again with the same or another payment method\./,
      ),
    ).toBeTruthy()
    // A failed payment is no purchase.
    expect(trackPlanPurchased).not.toHaveBeenCalled()
  })

  it('a cancelled team that pays again is not shown a failure before the webhook lands', async () => {
    // Billing audit 06-12-2026, fault 8: `canceled` is the team's state until the first-payment webhook, no answer.
    vi.useFakeTimers()
    try {
      setSearch('?from=checkout')
      getSubscription.mockResolvedValueOnce({ subscription_status: 'canceled' }).mockResolvedValue({ subscription_status: 'active' })
      render(<SwitchPage />)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500)
      })
      expect(screen.queryByText(/didn.t go through/)).toBeNull()
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3_500)
      })
      expect(screen.getByText(/Plan updated/)).toBeTruthy()
      expect(screen.queryByText(/didn.t go through/)).toBeNull()
      expect(trackPlanPurchased).toHaveBeenCalledWith('switch')
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('/switch?offer=<id>: accepting an offer (PUL-105, D5 B1)', () => {
  const OFFER = {
    id: '6f1c2b3a-0000-4000-8000-000000000001',
    plan_id: 'business',
    event_limit: 250000,
    billing_interval: 'year',
    first: { price: 25000, business_price: 20661 },
    renewal: { price: 29000, business_price: 23967 },
    list: { price: 29000, business_price: 23967 },
    accept_by: '2026-12-31',
    status: 'open',
    expired: false,
    created_at: '2026-11-05T10:00:00Z',
  }
  const granted: SubscriptionDetails = {
    plan_id: 'business',
    subscription_status: 'active',
    next_charge_on: null,
    grant_expires_on: '2026-12-31',
    billing_interval: 'month',
    pageview_limit: 250000,
    has_payment_method: false,
  }
  const renderFresh = () =>
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <SwitchPage />
      </SWRConfig>,
    )

  it('opens on the checkout step with the offer fixed: no plan picker, the offer to the summary and the payment', async () => {
    mockSubscription = granted
    getBillingOffer.mockResolvedValue(OFFER)
    setSearch(`?offer=${OFFER.id}`)
    renderFresh()
    expect(await screen.findByText('Accept your offer')).toBeTruthy()
    expect(screen.queryByText('Select plan')).toBeNull()
    expect(screen.getByTestId('plan-summary').getAttribute('data-offer-id')).toBe(OFFER.id)
    expect(screen.getByTestId('plan-summary').getAttribute('data-renews-on')).toBeTruthy()
    const form = screen.getByTestId('payment-form')
    expect(form.getAttribute('data-offer-id')).toBe(OFFER.id)
    expect(form.getAttribute('data-return-to')).toBe('billing')
    fireEvent.click(screen.getByText('Back to Billing'))
    expect(mockPush).toHaveBeenCalledWith('/settings/organization/billing')
  })

  it('a team with a card on file still accepts through checkout: an offer is never charged in place', async () => {
    mockSubscription = { ...granted, has_payment_method: true }
    getBillingOffer.mockResolvedValue(OFFER)
    setSearch(`?offer=${OFFER.id}`)
    renderFresh()
    expect(await screen.findByText('Accept your offer')).toBeTruthy()
    expect(screen.getByTestId('payment-form').getAttribute('data-offer-id')).toBe(OFFER.id)
  })

  it('an offer that is no longer open sends the team back to Billing', async () => {
    mockSubscription = granted
    getBillingOffer.mockResolvedValue(null)
    setSearch(`?offer=${OFFER.id}`)
    renderFresh()
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/settings/organization/billing'))
    expect(screen.queryByTestId('payment-form')).toBeNull()
  })

  it('a failed read of the offer is an error, never the price list', async () => {
    mockSubscription = granted
    getBillingOffer.mockRejectedValue(new Error('blip'))
    setSearch(`?offer=${OFFER.id}`)
    renderFresh()
    expect(await screen.findByText(/Couldn.t load your offer/)).toBeTruthy()
    expect(screen.queryByTestId('payment-form')).toBeNull()
  })
})
