import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { SWRConfig } from 'swr'
import type { ReactNode } from 'react'

// The plan step with the setup flow's beta (R129 to R131, R134, R135, R138; option P1 as changed, board version 5):
// every state of the sheet, its routes and its one call to pay. Nothing here reaches a server: every read and write is
// stood in for, and SWR gets a fresh cache per render.

const push = vi.fn()
const replace = vi.fn()
const prefetch = vi.fn()
let search = new URLSearchParams()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace, prefetch }),
  useSearchParams: () => search,
}))
// The rise (R145): jsdom has no view transitions, so the real one is a plain move; this spy keeps what it was given.
const rise = vi.fn<(navigate: () => void, from: unknown) => Promise<void>>((navigate) => {
  navigate()
  return Promise.resolve()
})
vi.mock('@/lib/dashboard-rise', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dashboard-rise')>()),
  riseToDashboard: (navigate: () => void, from: unknown) => rise(navigate, from),
}))
// The permission answer is stood in for; the sheet's gate is the real useIsOwner, on the role below (R146), so a test
// can hand `billing.manage` to an admin, as the server's role answer could, and see the sheet stay the owner's.
let canBilling = true
vi.mock('@/lib/auth/permissions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth/permissions')>()),
  useCan: (p: string) => (p === 'billing.manage' ? canBilling : false),
}))
// /me as the server answers it today: no `setup_completed_at` on the team, until a test publishes it.
let meTeam: Record<string, unknown> = { id: 'o1' }
vi.mock('@/lib/api/me', () => ({ getMe: () => Promise.resolve({ user_id: 'u1', teams: [meTeam], default_team_id: 'o1' }) }))

type Pending = { planId: string; interval: string; limit: number } | null
type TestSite = { id: string; domain: string; created_at?: string; install_status?: string; first_event_at?: string | null }
let pendingPlan: Pending = null
// The setup's site. Its first visit is in unless a test says otherwise: the sheet as the setup's last step (R130).
let site: TestSite | null = { id: 's1', domain: 'example.com', install_status: 'active' }
const completeStep = vi.fn()
vi.mock('@/lib/setup/context', () => ({ useSetup: () => ({ pendingPlan, site, completeStep }) }))
// The team's sites, as the setup context reads them (the same key): the sheet reads the newest when the setup holds none.
let sitesList: TestSite[] = []
let sitesLoading = false
vi.mock('@/lib/swr/sites', () => ({ useSites: () => ({ sites: sitesList, isLoading: sitesLoading }) }))
let role = 'owner'
vi.mock('@/lib/auth/context', () => ({ useAuth: () => ({ user: { id: 'u1', org_id: 'o1', role } }) }))

let subscription: Record<string, unknown> | undefined
let subscriptionLoading = false
vi.mock('@/lib/swr/dashboard', () => ({ useSubscription: () => ({ data: subscription, isLoading: subscriptionLoading }) }))
let team: { name: string } | null = { name: 'Northwind Studio' }
let teamLoading = false
vi.mock('@/lib/swr/organizations', () => ({ useOrganization: () => ({ organization: team, isLoading: teamLoading }) }))

const CATALOG = {
  currency: 'EUR',
  vat_rate: 21,
  yearly_months: 10,
  plans: {
    business: [
      { limit: 10000, month: { price: 900, business_price: 744 }, year: { price: 9000, business_price: 7438 } },
      { limit: 100000, month: { price: 1900, business_price: 1570 }, year: { price: 19000, business_price: 15702 } },
      { limit: 250000, month: { price: 2900, business_price: 2397 }, year: { price: 29000, business_price: 23967 } },
    ],
  },
}
const getCatalog = vi.fn()
const calculateVAT = vi.fn()
const createCheckoutSession = vi.fn()
vi.mock('@/lib/api/billing', () => ({
  getCatalog: () => getCatalog(),
  calculateVAT: (...a: unknown[]) => calculateVAT(...a),
  createCheckoutSession: (...a: unknown[]) => createCheckoutSession(...a),
}))
const completeOnboarding = vi.fn()
const completeSetup = vi.fn()
vi.mock('@/lib/api/organization', () => ({
  completeOnboarding: (...a: unknown[]) => completeOnboarding(...a),
  completeSetup: (...a: unknown[]) => completeSetup(...a),
}))
const tracked = { picked: vi.fn(), started: vi.fn(), completed: vi.fn() }
vi.mock('@/lib/welcomeAnalytics', () => ({
  trackPlanPicked: (f: string) => tracked.picked(f),
  trackCheckoutStarted: (f: string) => tracked.started(f),
  trackWelcomeCompleted: (a: boolean) => tracked.completed(a),
}))

// The size: the dashboard's own TierSlider is drawn by its own tests; here it stands in with one size to choose.
vi.mock('@/components/billing/TierSlider', () => ({
  default: ({ value, onChange }: { value: number; onChange: (v: number) => void }) => (
    <div data-testid="tier" data-value={value}>
      <button type="button" onClick={() => onChange(250000)}>
        250k
      </button>
    </div>
  ),
}))
// Facet's own parts, but a native menu for the country (Radix's needs pointer events jsdom lacks).
vi.mock('@ciphera-net/facet', async (importOriginal) => {
  const real = await importOriginal<typeof import('@ciphera-net/facet')>()
  return {
    ...real,
    LoadingOverlay: () => <div data-testid="loading" />,
    Select: ({ id, value, onChange, options, placeholder, error, 'aria-label': label }: { id?: string; value?: string; onChange?: (v: string) => void; options?: { value: string; label: string }[]; placeholder?: string; error?: string; 'aria-label'?: string }) => (
      <div>
        <select id={id} aria-label={label} value={value} onChange={(e) => onChange?.(e.target.value)}>
          <option value="">{placeholder}</option>
          {options?.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        {error && <p>{error}</p>}
      </div>
    ),
  }
})

import { ApiError } from '@/lib/api/client'
import { IN_FLIGHT, METHOD_KEY, NOT_STARTED, PlanSheetPage, VERIFY_FIRST } from '../PlanSheet'

const fresh = ({ children }: { children: ReactNode }) => <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>
const draw = () => render(<PlanSheetPage />, { wrapper: fresh })
const textOf = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()
const foot = (container: HTMLElement) => container.querySelector('[data-sheet-foot]') as HTMLElement
const plans = () => within(screen.getByRole('radiogroup', { name: 'Plan' }))
/** Waits for Business's row to show its price from the list (the foot may show the same figure). */
const rowPriced = (container: HTMLElement, price: string) =>
  waitFor(() => expect(textOf(container.querySelector('[data-plan-price="business"]'))).toBe(price))
const FILLED = { business_name: 'Northwind Studio', billing_address: 'Kerkstraat 1', billing_city: 'Ghent', billing_postal_code: '9000', billing_country: 'BE' }

const realLocation = window.location
beforeEach(() => {
  search = new URLSearchParams()
  pendingPlan = null
  site = { id: 's1', domain: 'example.com', install_status: 'active' }
  sitesList = []
  sitesLoading = false
  subscription = { subscription_status: '', plan_id: 'free' }
  subscriptionLoading = false
  team = { name: 'Northwind Studio' }
  teamLoading = false
  canBilling = true
  role = 'owner'
  meTeam = { id: 'o1' }
  for (const f of [push, replace, prefetch, completeStep, getCatalog, calculateVAT, createCheckoutSession, completeOnboarding, completeSetup, tracked.picked, tracked.started, tracked.completed]) f.mockReset()
  rise.mockClear()
  window.sessionStorage.clear()
  completeSetup.mockResolvedValue(undefined)
  getCatalog.mockResolvedValue(CATALOG)
  calculateVAT.mockResolvedValue({ base_amount: '157.02', vat_rate: 21, vat_amount: '32.98', total_amount: '190.00', vat_exempt: false, vat_reason: '' })
  completeOnboarding.mockResolvedValue(undefined)
})
afterEach(() => {
  Object.defineProperty(window, 'location', { value: realLocation, writable: true })
})

describe('arriving', () => {
  it('a new team arrives with Personal chosen, and the free plan cannot be missed (R131)', async () => {
    const { container } = draw()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Choose a plan for Northwind Studio')
    expect(screen.getByText('Personal is free. Business adds more sites, more events and two years of data.')).toBeTruthy()
    expect(plans().getByRole('radio', { name: /Personal/ }).getAttribute('aria-checked')).toBe('true')
    expect(plans().getByRole('radio', { name: /Business/ }).getAttribute('aria-checked')).toBe('false')
    expect(screen.getByText('5 sites and 10,000 events a month, and Pulse keeps your data for 6 months. It costs nothing and needs no card.')).toBeTruthy()
    expect(screen.getByText('Up to 25 sites. Pulse keeps your data for 2 years, and your emails get a reply within one working day.')).toBeTruthy()
    expect(textOf(container.querySelector('[data-foot-price]'))).toBe('Free You can move to Business any time in Billing.')
    expect(within(foot(container)).getByRole('button').textContent).toBe('Continue for free')
    // No billing details and no payment while Personal is chosen.
    expect(screen.queryByText('Billing details')).toBeNull()
    expect(screen.queryByRole('radiogroup', { name: 'Payment method' })).toBeNull()
    // Business as the approved sheet shows it: yearly at 100,000 events, its price from the list, "2 months free".
    expect(screen.getByTestId('tier').getAttribute('data-value')).toBe('100000')
    expect(screen.getByRole('radio', { name: 'Yearly' }).getAttribute('aria-checked')).toBe('true')
    expect(container.querySelector('[data-plan-yearly]')?.textContent).toBe('2 months free')
    await rowPriced(container, '€190.00 a year')
    expect(tracked.picked).not.toHaveBeenCalled()
  })

  it('a plan brought from the pricing page arrives chosen, with its size and interval, and counts no pick', async () => {
    pendingPlan = { planId: 'business', interval: 'year', limit: 100000 }
    const { container } = draw()
    expect(plans().getByRole('radio', { name: /Business/ }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByTestId('tier').getAttribute('data-value')).toBe('100000')
    // R134: "2 months free" right of the name Business while yearly is chosen.
    expect(container.querySelector('[data-plan-yearly]')?.textContent).toBe('2 months free')
    await rowPriced(container, '€190.00 a year')
    expect(screen.getByText('Billing details')).toBeTruthy()
    expect(screen.getByText('They go on your invoices.')).toBeTruthy()
    // The lab's own markup: the second sentence stands apart by its own padding, not a space.
    expect(textOf(container.querySelector('[data-foot-price]'))).toBe('€190.00 a year, with €32.98 VAT (21%).€157.02 without VAT.')
    expect(screen.getByText('Mollie handles the payment. You can cancel any time.')).toBeTruthy()
    expect(tracked.picked).not.toHaveBeenCalled()
  })

  it('has no billing email anywhere (R138)', () => {
    pendingPlan = { planId: 'business', interval: 'month', limit: 10000 }
    subscription = { subscription_status: '', ...FILLED, billing_email: 'billing@example.com' }
    const { container } = draw()
    expect(screen.queryByText(/billing email/i)).toBeNull()
    expect(container.querySelector('input[type="email"]')).toBeNull()
    expect(container.querySelector('input[autocomplete="email"]')).toBeNull()
    expect(container.innerHTML).not.toContain('billing@example.com')
  })

  it('names no team it could not read', () => {
    team = null
    draw()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Choose a plan')
  })

  it('waits for the team and its plan before it draws a choice', () => {
    subscriptionLoading = true
    const { container } = draw()
    expect(screen.getByTestId('loading')).toBeTruthy()
    expect(container.querySelector('[data-sheet]')).toBeNull()
  })

  it('sends a team that already pays to /switch with the plan it brought, and draws no sheet (finding 1)', async () => {
    for (const status of ['active', 'trialing', 'past_due']) {
      replace.mockReset()
      subscription = { subscription_status: status, plan_id: 'business' }
      pendingPlan = { planId: 'business', interval: 'year', limit: 250000 }
      const { container, unmount } = draw()
      await waitFor(() => expect(replace).toHaveBeenCalledWith('/switch?plan=business&interval=year&limit=250000'))
      expect(container.querySelector('[data-sheet]')).toBeNull()
      unmount()
    }
  })

  it('back from Mollie: says nothing was charged, keeps the choice and the details, and drops only the word', () => {
    search = new URLSearchParams('canceled=true&plan=business&interval=year&limit=100000')
    pendingPlan = { planId: 'business', interval: 'year', limit: 100000 }
    subscription = { subscription_status: '', ...FILLED }
    const replaceState = vi.spyOn(window.history, 'replaceState')
    const { container } = draw()
    const line = container.querySelector('[data-status-of="canceled"]')
    expect(textOf(line)).toBe('You left the payment page, so nothing was charged. Your choices are still here.')
    expect(line?.querySelector('[data-dot="quiet"]')).toBeTruthy()
    expect((screen.getByLabelText('Business name') as HTMLInputElement).value).toBe('Northwind Studio')
    expect((screen.getByLabelText('City') as HTMLInputElement).value).toBe('Ghent')
    expect((screen.getByLabelText('Country') as HTMLSelectElement).value).toBe('BE')
    expect(replaceState).toHaveBeenCalledWith(null, '', '/setup/plan?plan=business&interval=year&limit=100000')
    replaceState.mockRestore()
  })
})

describe('choosing', () => {
  it('a press on Business chooses it, counted once; Personal takes it back', () => {
    draw()
    fireEvent.click(plans().getByRole('radio', { name: /Business/ }))
    expect(plans().getByRole('radio', { name: /Business/ }).getAttribute('aria-checked')).toBe('true')
    expect(tracked.picked).toHaveBeenCalledTimes(1)
    expect(tracked.picked).toHaveBeenCalledWith('setup')
    expect(screen.getByText('Billing details')).toBeTruthy()
    fireEvent.click(plans().getByRole('radio', { name: /Personal/ }))
    expect(screen.queryByText('Billing details')).toBeNull()
  })

  it('choosing a size chooses Business, in place (finding 10)', () => {
    draw()
    fireEvent.click(screen.getByRole('button', { name: '250k' }))
    expect(plans().getByRole('radio', { name: /Business/ }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByTestId('tier').getAttribute('data-value')).toBe('250000')
    expect(tracked.picked).toHaveBeenCalledTimes(1)
  })

  it('the arrow keys move between the two plans', () => {
    draw()
    const personal = plans().getByRole('radio', { name: /Personal/ })
    expect(personal.getAttribute('tabindex')).toBe('0')
    fireEvent.keyDown(personal, { key: 'ArrowDown' })
    const business = plans().getByRole('radio', { name: /Business/ })
    expect(business.getAttribute('aria-checked')).toBe('true')
    expect(document.activeElement).toBe(business)
    fireEvent.keyDown(business, { key: 'ArrowUp' })
    expect(personal.getAttribute('aria-checked')).toBe('true')
  })

  it('"2 months free" stands only while yearly is chosen', async () => {
    const { container } = draw()
    expect(container.querySelector('[data-plan-yearly]')?.textContent).toBe('2 months free')
    fireEvent.click(screen.getByRole('radio', { name: 'Monthly' }))
    expect(container.querySelector('[data-plan-yearly]')).toBeNull()
    await rowPriced(container, '€19.00 a month')
    fireEvent.click(screen.getByRole('radio', { name: 'Yearly' }))
    expect(container.querySelector('[data-plan-yearly]')?.textContent).toBe('2 months free')
  })
})

describe('leaving with Personal', () => {
  it('"Continue for free" finishes the setup and opens the site\'s dashboard', () => {
    draw()
    fireEvent.click(screen.getByRole('button', { name: 'Continue for free' }))
    expect(completeStep).toHaveBeenCalledWith('plan')
    expect(completeStep).toHaveBeenCalledWith('done')
    expect(tracked.completed).toHaveBeenCalledWith(true)
    expect(completeOnboarding).toHaveBeenCalledWith('o1')
    expect(push).toHaveBeenCalledWith('/sites/s1')
  })
  it('"Go to the dashboard" leaves the same way; with no site yet it opens the dashboard and writes nothing', () => {
    site = null
    draw()
    fireEvent.click(screen.getByRole('button', { name: 'Go to the dashboard' }))
    expect(tracked.completed).toHaveBeenCalledWith(false)
    expect(completeOnboarding).not.toHaveBeenCalled()
    expect(push).toHaveBeenCalledWith('/')
  })
})

// R145, R146: the sheet is the onboarding's last step. Its choices finish the onboarding on the server, and the
// dashboard waiting under the sheet rises into the real one.
describe('the last step of the onboarding', () => {
  const SITE_ID = '0b7c2f4e-9a1d-4c3b-8e5f-2a6d9c1b7e30'

  it.each([
    ['an admin, even with billing.manage', 'admin', true],
    ['a member', 'member', false],
  ])('%s never sees it: their dashboard opens instead (R146)', async (_who, who, billing) => {
    role = who
    canBilling = billing
    const { container } = draw()
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/sites/s1'))
    expect(container.querySelector('[data-sheet]')).toBeNull()
  })

  it('a team that pays already goes back to the dashboard it came from, and to /switch only from elsewhere', async () => {
    subscription = { subscription_status: 'active', plan_id: 'business' }
    search = new URLSearchParams(`site=${SITE_ID}`)
    const first = draw()
    await waitFor(() => expect(replace).toHaveBeenCalledWith(`/sites/${SITE_ID}`))
    expect(replace).not.toHaveBeenCalledWith(expect.stringMatching(/^\/switch/))
    first.unmount()
    replace.mockReset()
    search = new URLSearchParams()
    draw()
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/switch'))
  })

  it('a team that pays has chosen: its step is recorded, so its dashboard never sends the owner back here', async () => {
    subscription = { subscription_status: 'active', plan_id: 'business' }
    meTeam = { id: 'o1', setup_completed_at: null }
    search = new URLSearchParams(`site=${SITE_ID}`)
    draw()
    await waitFor(() => expect(completeSetup).toHaveBeenCalledWith('o1'))
    expect(completeSetup).toHaveBeenCalledTimes(1)
    expect(replace).toHaveBeenCalledWith(`/sites/${SITE_ID}`)
  })

  it('records nothing for a paying team the server has recorded already, or on a server without the fact', async () => {
    subscription = { subscription_status: 'active', plan_id: 'business' }
    meTeam = { id: 'o1', setup_completed_at: '2026-12-07T09:00:00Z' }
    search = new URLSearchParams(`site=${SITE_ID}`)
    const first = draw()
    await waitFor(() => expect(replace).toHaveBeenCalledWith(`/sites/${SITE_ID}`))
    await act(async () => new Promise((r) => setTimeout(r, 20)))
    first.unmount()
    meTeam = { id: 'o1' }
    draw()
    await act(async () => new Promise((r) => setTimeout(r, 20)))
    expect(completeSetup).not.toHaveBeenCalled()
  })

  it('the dashboard waits under the sheet, comes up at its foot, and is fetched ahead', async () => {
    const { container } = draw()
    const peek = container.querySelector('.ob-peek') as HTMLElement
    expect(peek).toBeTruthy()
    await waitFor(() => expect(peek.getAttribute('data-peek')).toBe('up'))
    expect(container.querySelector('[data-sheet-scene="dashboard"]')).toBeTruthy()
    expect(prefetch).toHaveBeenCalledWith('/sites/s1')
  })

  it('"Continue for free" rises into the dashboard the address names', async () => {
    search = new URLSearchParams(`site=${SITE_ID}`)
    draw()
    fireEvent.click(screen.getByRole('button', { name: 'Continue for free' }))
    expect(rise).toHaveBeenCalledTimes(1)
    // jsdom lays nothing out: the frame measures 0 wide, which the rise takes as a plain move.
    expect(rise.mock.calls[0][1]).toEqual({ top: 0, left: 0, width: 0 })
    expect(push).toHaveBeenCalledWith(`/sites/${SITE_ID}`)
    expect(completeOnboarding).toHaveBeenCalledWith('o1')
  })

  it('a team with no site yet: nothing waits under the sheet, adding the site comes next, and the onboarding flag is not written', async () => {
    // The setup is still ahead (R251): its next screen opens, as after a confirmed payment ("Add your site").
    site = null
    const { container } = draw()
    expect(container.querySelector('.ob-peek')).toBeNull()
    expect(container.querySelector('[data-sheet-scene="dashboard"]')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Continue for free' }))
    expect(push).toHaveBeenCalledWith('/setup/site')
    expect(completeOnboarding).not.toHaveBeenCalled()
  })

  // The header's "Go to the dashboard" counts as continuing on Personal (R146): both finish the onboarding the same way.
  it.each(['Go to the dashboard', 'Continue for free'])(
    '"%s" records the plan step on the server once the server publishes the fact, and never before',
    async (button) => {
      const before = draw()
      fireEvent.click(screen.getByRole('button', { name: button }))
      expect(completeSetup).not.toHaveBeenCalled()
      before.unmount()
      for (const f of [completeStep, completeOnboarding, push]) f.mockClear()
      meTeam = { id: 'o1', setup_completed_at: null }
      const { container } = draw()
      // The answer from /me arrives first (the sheet asks nothing more for it).
      await act(async () => new Promise((r) => setTimeout(r, 20)))
      fireEvent.click(within(container).getByRole('button', { name: button }))
      expect(completeSetup).toHaveBeenCalledWith('o1')
      expect(completeOnboarding).toHaveBeenCalledWith('o1')
      expect(completeStep).toHaveBeenCalledWith('plan')
      expect(completeStep).toHaveBeenCalledWith('done')
      expect(push).toHaveBeenCalledWith('/sites/s1')
    },
  )
})

describe('paying', () => {
  const ready = () => {
    pendingPlan = { planId: 'business', interval: 'year', limit: 100000 }
    subscription = { subscription_status: '', ...FILLED }
  }

  it('waits for a payment method', async () => {
    ready()
    const { container } = draw()
    const pay = screen.getByRole('button', { name: 'Proceed to payment' }) as HTMLButtonElement
    await rowPriced(container, '€190.00 a year')
    expect(pay.disabled).toBe(true)
    fireEvent.click(screen.getByRole('radio', { name: /Bancontact/ }))
    expect(pay.disabled).toBe(false)
  })

  it('marks the empty fields, says how many, and calls nothing', async () => {
    pendingPlan = { planId: 'business', interval: 'year', limit: 100000 }
    subscription = { subscription_status: '', business_name: 'Northwind Studio', billing_country: 'BE' }
    const { container } = draw()
    await rowPriced(container, '€190.00 a year')
    fireEvent.click(screen.getByRole('radio', { name: /Cards/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Proceed to payment' }))
    expect(screen.getByRole('alert').textContent).toBe('Fill in the 3 marked fields to go on.')
    expect(screen.getByText('Enter the street and number.')).toBeTruthy()
    expect(screen.getByText('Enter the city.')).toBeTruthy()
    expect(screen.getByText('Enter the postal code.')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByLabelText('Address'))
    expect(createCheckoutSession).not.toHaveBeenCalled()
    // Filling two leaves one, in the singular.
    fireEvent.change(screen.getByLabelText('Address'), { target: { value: 'Kerkstraat 1' } })
    fireEvent.change(screen.getByLabelText('City'), { target: { value: 'Ghent' } })
    expect(screen.queryByText('Enter the city.')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Proceed to payment' }))
    expect(screen.getByRole('alert').textContent).toBe('Fill in the marked field to go on.')
  })

  it('starts the checkout with no billing email, back to the setup, and leaves for Mollie', async () => {
    ready()
    Object.defineProperty(window, 'location', { value: { href: '' }, writable: true })
    createCheckoutSession.mockResolvedValue({ url: 'https://checkout.example/pay' })
    const { container } = draw()
    await rowPriced(container, '€190.00 a year')
    fireEvent.click(screen.getByRole('radio', { name: /Cards/ }))
    fireEvent.change(screen.getByLabelText('Business name'), { target: { value: '  Northwind Studio  ' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Proceed to payment' }))
    })
    expect(createCheckoutSession).toHaveBeenCalledTimes(1)
    const body = createCheckoutSession.mock.calls[0][0]
    expect(body).toEqual({
      plan_id: 'business',
      interval: 'year',
      limit: 100000,
      country: 'BE',
      vat_id: undefined,
      method: 'creditcard',
      business_name: 'Northwind Studio',
      address: 'Kerkstraat 1',
      city: 'Ghent',
      postal_code: '9000',
      return_to: 'setup',
    })
    expect(body).not.toHaveProperty('billing_email')
    expect(tracked.started).toHaveBeenCalledWith('setup')
    expect(window.location.href).toBe('https://checkout.example/pay')
  })

  it('says a payment still being confirmed in plain words', async () => {
    ready()
    createCheckoutSession.mockRejectedValue(new ApiError('A payment is already being confirmed.', 409, { code: 'checkout_in_flight' }))
    const { container } = draw()
    await rowPriced(container, '€190.00 a year')
    fireEvent.click(screen.getByRole('radio', { name: /Cards/ }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Proceed to payment' }))
    })
    expect(screen.getByRole('alert').textContent).toBe(IN_FLIGHT)
    expect((screen.getByRole('button', { name: 'Proceed to payment' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('sends a team that started paying elsewhere to /switch', async () => {
    ready()
    createCheckoutSession.mockRejectedValue(new ApiError('There is already an active subscription.', 409, {}))
    const { container } = draw()
    await rowPriced(container, '€190.00 a year')
    fireEvent.click(screen.getByRole('radio', { name: /Cards/ }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Proceed to payment' }))
    })
    expect(replace).toHaveBeenCalledWith('/switch?plan=business&interval=year&limit=100000')
  })

  it('says a checkout that could not start in its own words, never the server\'s', async () => {
    ready()
    createCheckoutSession.mockRejectedValue(new ApiError('Invalid request body', 400, {}))
    const { container } = draw()
    await rowPriced(container, '€190.00 a year')
    fireEvent.click(screen.getByRole('radio', { name: /Cards/ }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Proceed to payment' }))
    })
    expect(screen.getByRole('alert').textContent).toBe(NOT_STARTED)
    expect(screen.queryByText('Invalid request body')).toBeNull()
  })
})

// R275: Mollie's page is a full navigation away, so the sheet a person comes back to is a new one. The plan comes back
// in the address and the details from the server; the method a payment left with comes back from the tab, so one press
// pays again.
describe('the payment method after a trip to Mollie (R275)', () => {
  const ready = () => {
    pendingPlan = { planId: 'business', interval: 'year', limit: 100000 }
    subscription = { subscription_status: '', ...FILLED }
  }
  const proceed = () => screen.getByRole('button', { name: 'Proceed to payment' }) as HTMLButtonElement
  const chosen = () =>
    within(screen.getByRole('radiogroup', { name: 'Payment method' }))
      .getAllByRole('radio')
      .filter((r) => r.getAttribute('aria-checked') === 'true')
      .map((r) => r.getAttribute('data-method'))
  /** A payment that leaves for Mollie with Bancontact, on a sheet then left behind. */
  const leaveWithBancontact = async () => {
    ready()
    Object.defineProperty(window, 'location', { value: { href: '' }, writable: true })
    createCheckoutSession.mockResolvedValue({ url: 'https://checkout.example/pay' })
    const first = draw()
    await rowPriced(first.container, '€190.00 a year')
    fireEvent.click(screen.getByRole('radio', { name: /Bancontact/ }))
    await act(async () => {
      fireEvent.click(proceed())
    })
    expect(window.location.href).toBe('https://checkout.example/pay')
    first.unmount()
    createCheckoutSession.mockClear()
  }

  it('keeps it after a cancel on Mollie\'s page, so one press pays again with it', async () => {
    await leaveWithBancontact()
    search = new URLSearchParams('canceled=true&plan=business&interval=year&limit=100000')
    const replaceState = vi.spyOn(window.history, 'replaceState').mockImplementation(() => {})
    const { container } = draw()
    expect(container.querySelector('[data-status-of="canceled"]')).toBeTruthy()
    await rowPriced(container, '€190.00 a year')
    expect(chosen()).toEqual(['bancontact'])
    expect(proceed().disabled).toBe(false)
    await act(async () => {
      fireEvent.click(proceed())
    })
    expect(createCheckoutSession).toHaveBeenCalledTimes(1)
    expect(createCheckoutSession.mock.calls[0][0]).toMatchObject({ method: 'bancontact', plan_id: 'business', city: 'Ghent' })
    replaceState.mockRestore()
  })

  it('keeps it for "Try again" after a payment that failed (the sheet opens with no cancel word)', async () => {
    await leaveWithBancontact()
    search = new URLSearchParams()
    const { container } = draw()
    expect(container.querySelector('[data-status-of="canceled"]')).toBeNull()
    await rowPriced(container, '€190.00 a year')
    expect(chosen()).toEqual(['bancontact'])
    expect(proceed().disabled).toBe(false)
  })

  it('keeps the method of the last payment that left, and none from a checkout that did not start', async () => {
    await leaveWithBancontact()
    createCheckoutSession.mockRejectedValue(new ApiError('Invalid request body', 400, {}))
    const { container } = draw()
    await rowPriced(container, '€190.00 a year')
    fireEvent.click(screen.getByRole('radio', { name: /Cards/ }))
    await act(async () => {
      fireEvent.click(proceed())
    })
    expect(screen.getByRole('alert').textContent).toBe(NOT_STARTED)
    expect(window.sessionStorage.getItem(METHOD_KEY)).toBe('bancontact')
  })

  it('starts with no method when no payment left from this tab, or when the kept one is not one of the four', async () => {
    ready()
    const first = draw()
    await rowPriced(first.container, '€190.00 a year')
    expect(chosen()).toEqual([])
    expect(proceed().disabled).toBe(true)
    first.unmount()
    for (const kept of ['sepa', 'creditcard ', '<b>creditcard</b>', '']) {
      window.sessionStorage.setItem(METHOD_KEY, kept)
      const { container, unmount } = draw()
      await rowPriced(container, '€190.00 a year')
      expect(chosen()).toEqual([])
      expect(proceed().disabled).toBe(true)
      unmount()
    }
  })

  it('draws the sheet as before when the browser refuses storage', async () => {
    ready()
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    const { container } = draw()
    await rowPriced(container, '€190.00 a year')
    expect(chosen()).toEqual([])
    fireEvent.click(screen.getByRole('radio', { name: /Cards/ }))
    expect(proceed().disabled).toBe(false)
    getItem.mockRestore()
  })
})

describe('the VAT', () => {
  it('asks the server for the chosen country, and shows the price without VAT to a buyer who pays none', async () => {
    pendingPlan = { planId: 'business', interval: 'year', limit: 100000 }
    calculateVAT.mockResolvedValue({ base_amount: '157.02', vat_rate: 0, vat_amount: '0.00', total_amount: '157.02', vat_exempt: true, vat_reason: 'Export outside EU' })
    const { container } = draw()
    fireEvent.change(screen.getByLabelText('Country'), { target: { value: 'CH' } })
    await waitFor(() => expect(textOf(container.querySelector('[data-foot-price]'))).toBe('€157.02 a year, without VAT.'))
    expect(calculateVAT).toHaveBeenLastCalledWith({ plan_id: 'business', interval: 'year', limit: 100000, country: 'CH', vat_id: undefined }, expect.any(AbortSignal))
  })

  it('says when the VAT could not be worked out, and asks again', async () => {
    pendingPlan = { planId: 'business', interval: 'year', limit: 100000 }
    calculateVAT.mockRejectedValue(new Error('down'))
    const { container } = draw()
    fireEvent.change(screen.getByLabelText('Country'), { target: { value: 'DE' } })
    await waitFor(() => expect(container.querySelector('[data-foot-vat="failed"]')).toBeTruthy())
    const line = container.querySelector('[data-foot-vat="failed"]') as HTMLElement
    expect(textOf(line)).toBe("Pulse couldn't work out the VAT for your country. Try again")
    const asked = calculateVAT.mock.calls.length
    calculateVAT.mockResolvedValue({ base_amount: '157.02', vat_rate: 21, vat_amount: '32.98', total_amount: '190.00', vat_exempt: false, vat_reason: '' })
    fireEvent.click(within(line).getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(container.querySelector('[data-foot-vat="failed"]')).toBeNull())
    expect(calculateVAT.mock.calls.length).toBe(asked + 1)
  })

  it('verifies a VAT ID and names its company; an ID edited after its check must be checked again', async () => {
    pendingPlan = { planId: 'business', interval: 'year', limit: 100000 }
    subscription = { subscription_status: '', ...FILLED, billing_country: 'NL' }
    calculateVAT.mockImplementation((p: { vat_id?: string }) =>
      Promise.resolve(
        p.vat_id
          ? { base_amount: '157.02', vat_rate: 0, vat_amount: '0.00', total_amount: '157.02', vat_exempt: true, vat_reason: 'VAT reverse charge', company_name: 'NORTHWIND STUDIO BV' }
          : { base_amount: '157.02', vat_rate: 21, vat_amount: '32.98', total_amount: '190.00', vat_exempt: false, vat_reason: '' },
      ),
    )
    const { container } = draw()
    fireEvent.change(screen.getByLabelText('VAT ID'), { target: { value: 'NL123456789B01' } })
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }))
    await waitFor(() => expect(textOf(container.querySelector('[data-status-of="vat"]'))).toBe('Northwind Studio Bv'))
    expect(screen.getByRole('button', { name: 'Verified' })).toBeTruthy()
    expect(textOf(container.querySelector('[data-foot-price]'))).toBe('€157.02 a year, without VAT.')
    fireEvent.change(screen.getByLabelText('VAT ID'), { target: { value: 'NL123456789B02' } })
    fireEvent.click(screen.getByRole('radio', { name: /Cards/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Proceed to payment' }))
    expect(screen.getByRole('alert').textContent).toBe(VERIFY_FIRST)
    expect(createCheckoutSession).not.toHaveBeenCalled()
  })

  it('says an invalid VAT ID in a dot and words, never a tinted panel', async () => {
    pendingPlan = { planId: 'business', interval: 'year', limit: 100000 }
    subscription = { subscription_status: '', ...FILLED, billing_country: 'DE' }
    calculateVAT.mockResolvedValue({ base_amount: '157.02', vat_rate: 21, vat_amount: '32.98', total_amount: '190.00', vat_exempt: false, vat_reason: '', vat_error: 'invalid' })
    const { container } = draw()
    fireEvent.change(screen.getByLabelText('VAT ID'), { target: { value: 'DE000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }))
    await waitFor(() => expect(textOf(container.querySelector('[data-status-of="vat"]'))).toBe('VAT ID is invalid. 21% VAT will apply.'))
    expect(container.querySelector('[data-status-of="vat"] [data-dot="warn"]')).toBeTruthy()
  })
})

describe('the prices', () => {
  it('say when they could not be loaded, keep the button off, and load again', async () => {
    pendingPlan = { planId: 'business', interval: 'year', limit: 100000 }
    // No country yet, so no estimate of the server's stands in for the list.
    subscription = { subscription_status: '', business_name: 'Northwind Studio' }
    getCatalog.mockRejectedValue(new Error('down'))
    const { container } = draw()
    await waitFor(() => expect(container.querySelector('[data-foot-price="unpriced"]')).toBeTruthy())
    expect(textOf(container.querySelector('[data-foot-price]'))).toBe("Pulse couldn't load the prices. Try again")
    expect(textOf(container.querySelector('[data-plan-price="business"]'))).toBe('')
    fireEvent.click(screen.getByRole('radio', { name: /Cards/ }))
    expect((screen.getByRole('button', { name: 'Proceed to payment' }) as HTMLButtonElement).disabled).toBe(true)
    getCatalog.mockResolvedValue(CATALOG)
    fireEvent.click(within(container.querySelector('[data-foot-price]') as HTMLElement).getByRole('button', { name: 'Try again' }))
    await rowPriced(container, '€190.00 a year')
    expect(textOf(container.querySelector('[data-foot-price]'))).toBe('€190.00 a year, with €32.98 VAT (21%).€157.02 without VAT.')
    expect((screen.getByRole('button', { name: 'Proceed to payment' }) as HTMLButtonElement).disabled).toBe(false)
  })
  it("are the server's estimate once a country is chosen, even while the list is out", async () => {
    pendingPlan = { planId: 'business', interval: 'year', limit: 100000 }
    subscription = { subscription_status: '', ...FILLED }
    getCatalog.mockRejectedValue(new Error('down'))
    const { container } = draw()
    await waitFor(() => expect(textOf(container.querySelector('[data-foot-price]'))).toBe('€190.00 a year, with €32.98 VAT (21%).€157.02 without VAT.'))
  })
})

describe('the words', () => {
  it('carry no dash and no curly quote in any state', async () => {
    pendingPlan = { planId: 'business', interval: 'year', limit: 100000 }
    search = new URLSearchParams('canceled=true')
    const { container } = draw()
    await rowPriced(container, '€190.00 a year')
    fireEvent.click(screen.getByRole('radio', { name: /Cards/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Proceed to payment' }))
    expect(container.textContent).not.toMatch(/[–—‘’“”]/)
  })
})

// R251 (10-12-2026): a person who chose a paid plan meets the sheet right after sign-up, before adding the site and the
// install. The sheet is then not the setup's last step: nothing waits under it, and whatever the person chooses, the
// setup goes on where a confirmed payment's next step would.
describe('the sheet before the rest of the setup (R251)', () => {
  const SITE_ID = '0b7c2f4e-9a1d-4c3b-8e5f-2a6d9c1b7e30'
  const WAITING: TestSite = { id: 's1', domain: 'example.com', install_status: 'never_installed', first_event_at: null }
  beforeEach(() => {
    pendingPlan = { planId: 'business', interval: 'year', limit: 100000 }
    search = new URLSearchParams('plan=business&interval=year&limit=100000')
    site = { ...WAITING }
    meTeam = { id: 'o1', setup_completed_at: null }
  })

  it('arrives with the plan brought chosen, and nothing waits under it', async () => {
    const { container } = draw()
    expect(plans().getByRole('radio', { name: /Business/ }).getAttribute('aria-checked')).toBe('true')
    await rowPriced(container, '€190.00 a year')
    expect(screen.getByRole('button', { name: 'Proceed to payment' })).toBeTruthy()
    expect(container.querySelector('.ob-peek')).toBeNull()
    expect(container.querySelector('[data-sheet-scene="dashboard"]')).toBeNull()
    expect(prefetch).not.toHaveBeenCalledWith('/sites/s1')
  })

  it('pays through the checkout as at the end of the setup, back to the setup\'s own return', async () => {
    subscription = { subscription_status: '', ...FILLED }
    Object.defineProperty(window, 'location', { value: { href: '' }, writable: true })
    createCheckoutSession.mockResolvedValue({ url: 'https://checkout.example/pay' })
    const { container } = draw()
    await rowPriced(container, '€190.00 a year')
    fireEvent.click(screen.getByRole('radio', { name: /Cards/ }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Proceed to payment' }))
    })
    expect(createCheckoutSession).toHaveBeenCalledTimes(1)
    expect(createCheckoutSession.mock.calls[0][0]).toMatchObject({ plan_id: 'business', interval: 'year', limit: 100000, return_to: 'setup' })
    expect(window.location.href).toBe('https://checkout.example/pay')
    // Paying records nothing here: the server records the step when the payment is confirmed.
    expect(completeSetup).not.toHaveBeenCalled()
    expect(completeStep).not.toHaveBeenCalledWith('plan')
  })

  it('"Continue for free" goes on with the setup, the script for the site that waits, and finishes the step on the server', async () => {
    draw()
    // /me's answer arrives first (the server publishes the step's own fact).
    await act(async () => new Promise((r) => setTimeout(r, 20)))
    fireEvent.click(plans().getByRole('radio', { name: /Personal/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue for free' }))
    expect(push).toHaveBeenCalledWith('/setup/install')
    expect(push).not.toHaveBeenCalledWith('/sites/s1')
    // The step is passed, in this visit and on the server, so the sheet after the first visit never comes (R146).
    expect(completeStep).toHaveBeenCalledWith('plan')
    expect(completeSetup).toHaveBeenCalledWith('o1')
    expect(completeOnboarding).toHaveBeenCalledWith('o1')
    // A plain move: nothing waits under the sheet to rise from.
    expect(rise.mock.calls[0][1]).toBeNull()
  })

  it('"Continue for free" with no site yet goes on to adding it; the onboarding flag waits for the site', async () => {
    site = null
    draw()
    await act(async () => new Promise((r) => setTimeout(r, 20)))
    fireEvent.click(plans().getByRole('radio', { name: /Personal/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue for free' }))
    expect(push).toHaveBeenCalledWith('/setup/site')
    expect(completeSetup).toHaveBeenCalledWith('o1')
    expect(completeOnboarding).not.toHaveBeenCalled()
  })

  it('the header\'s "Go to the dashboard" counts as the same choice and opens the dashboard, with a plain move', async () => {
    draw()
    await act(async () => new Promise((r) => setTimeout(r, 20)))
    fireEvent.click(screen.getByRole('button', { name: 'Go to the dashboard' }))
    expect(push).toHaveBeenCalledWith('/sites/s1')
    expect(rise.mock.calls[0][1]).toBeNull()
    expect(completeSetup).toHaveBeenCalledWith('o1')
    expect(completeStep).toHaveBeenCalledWith('plan')
  })

  it('back from a payment that did not go through, or from Mollie\'s page, the setup still goes on after it', async () => {
    // "Try again" on the return sheet opens /setup/plan with the plan; Mollie's cancel address brings the plan back too.
    for (const query of ['plan=business&interval=year&limit=100000', 'canceled=true&plan=business&interval=year&limit=100000']) {
      search = new URLSearchParams(query)
      push.mockClear()
      const { unmount } = draw()
      expect(plans().getByRole('radio', { name: /Business/ }).getAttribute('aria-checked')).toBe('true')
      fireEvent.click(plans().getByRole('radio', { name: /Personal/ }))
      fireEvent.click(screen.getByRole('button', { name: 'Continue for free' }))
      expect(push).toHaveBeenCalledWith('/setup/install')
      unmount()
    }
  })

  it("reads the team's newest site while the setup holds none yet, and waits for the sites to know the step ahead", async () => {
    site = null
    sitesLoading = true
    const first = draw()
    expect(screen.getByTestId('loading')).toBeTruthy()
    expect(first.container.querySelector('[data-sheet]')).toBeNull()
    first.unmount()
    sitesLoading = false
    sitesList = [
      { id: 'old', domain: 'old.example', created_at: '2026-11-01T00:00:00Z', install_status: 'active' },
      { id: 'new', domain: 'new.example', created_at: '2026-12-10T08:00:00Z', install_status: 'never_installed', first_event_at: null },
    ]
    draw()
    fireEvent.click(plans().getByRole('radio', { name: /Personal/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue for free' }))
    expect(push).toHaveBeenCalledWith('/setup/install')
  })

  it('a sheet whose address names its site is the setup\'s last step, as before (R130), and waits for no list', async () => {
    search = new URLSearchParams(`site=${SITE_ID}`)
    pendingPlan = null
    sitesLoading = true
    const { container } = draw()
    expect(container.querySelector('.ob-peek')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Continue for free' }))
    expect(push).toHaveBeenCalledWith(`/sites/${SITE_ID}`)
  })
})
