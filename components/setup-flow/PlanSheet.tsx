'use client'

// The plan step (R129 to R131, R134, R135, R138; the round "Plan, done, invitations", option P1 "The sheet" as changed,
// board version 5): one glass sheet in front of the horizon holds the plan, the billing details and the payment method,
// with the price and the button held at the foot of the window. Personal and Business are rows; Business's size is the
// dashboard's own TierSlider (its own menu below `sm`), so the size changes in place (finding 10); "2 months free"
// stands right of the name Business while yearly is chosen. A team arrives with Personal chosen, or with the plan it
// brought from the pricing page. There is no billing email (R138): invoices go to the team owner's own email (R141).
// The lab's drawing: Pulse/docs/data/02-12-2026-onboarding-flow-lab/lab/pdi.tsx (PageP1) and lab/pdi-kit.tsx.
//
// The sheet is the setup's last step (R130), or, for a person who brought a paid plan, the first one after sign-up
// (R251, pay-first.ts): then the setup is still ahead of it, nothing waits under it, and "Continue for free" goes on
// with the setup where a confirmed payment would (setupAhead).
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import useSWR from 'swr'
import { Button, Input, LoadingOverlay, Select, Switcher } from '@ciphera-net/facet'
import TierSlider from '@/components/billing/TierSlider'
import { SkeletonLine } from '@/components/skeleton/primitives'
import { calculateVAT, createCheckoutSession, getCatalog, type SubscriptionDetails } from '@/lib/api/billing'
import { ApiError } from '@/lib/api/client'
import { useIsOwner } from '@/lib/auth/permissions'
import { cdnUrl } from '@/lib/cdn'
import { riseToDashboard } from '@/lib/dashboard-rise'
import { COUNTRY_OPTIONS } from '@/lib/countries'
import {
  BUSINESS_SITE_LIMIT,
  FREE_EVENT_LIMIT,
  FREE_SITE_LIMIT,
  PLAN_ID_BUSINESS,
  formatRetentionMonths,
  getMaxRetentionMonthsForPlan,
} from '@/lib/plans'
import { useSetup } from '@/lib/setup/context'
import { preservePlanParams } from '@/lib/setup/utils'
import { useSubscription } from '@/lib/swr/dashboard'
import { useOrganization } from '@/lib/swr/organizations'
import { useSites } from '@/lib/swr/sites'
import { formatEuroCents } from '@/lib/utils/money'
import { trackCheckoutStarted, trackPlanPicked, trackWelcomeCompleted } from '@/lib/welcomeAnalytics'
import { DashboardPeek } from './peek'
import {
  footPrice,
  listPrice,
  newestSite,
  nextStepPath,
  paysNow,
  periodWords,
  setupAhead,
  sheetSiteId,
  switchPath,
  titleCase,
  type Estimate,
  type FootPrice,
  type Interval,
  type NextStep,
} from './plan'
import { useTeamSetup } from './plan-step'
import { Part, QUIET, SHEET_PANE, SheetHead, SheetPage, StatusWords } from './sheet'

type PlanPick = 'free' | 'business'
type Field = 'business' | 'address' | 'city' | 'postal' | 'country'
interface Billing {
  business: string
  address: string
  city: string
  postal: string
  country: string
  vat: string
}

const REQUIRED: Field[] = ['business', 'address', 'city', 'postal', 'country']
const FIELD_ID: Record<Field | 'vat', string> = {
  business: 'billing-business-name',
  address: 'billing-address',
  city: 'billing-city',
  postal: 'billing-postal-code',
  country: 'billing-country',
  vat: 'billing-vat-id',
}
// The words of the round (R138: P1 as drawn on board version 4/5). Lines the board did not draw are marked "new".
export const MISSING_WORDS: Record<Field, string> = {
  business: 'Enter the business name for the invoice.',
  address: 'Enter the street and number.',
  city: 'Enter the city.',
  postal: 'Enter the postal code.',
  country: 'Choose the country.',
}
const FREE_LINE = `${FREE_SITE_LIMIT} sites and ${FREE_EVENT_LIMIT.toLocaleString('en-GB')} events a month, and Pulse keeps your data for ${formatRetentionMonths(getMaxRetentionMonthsForPlan('free'))}. It costs nothing and needs no card.`
const BUSINESS_LINE = `Up to ${BUSINESS_SITE_LIMIT} sites. Pulse keeps your data for ${formatRetentionMonths(getMaxRetentionMonthsForPlan(PLAN_ID_BUSINESS))}, and your emails get a reply within one working day.`
/** new: one field marked. The drawn line is for several. */
export const missingLine = (n: number) => (n === 1 ? 'Fill in the marked field to go on.' : `Fill in the ${n} marked fields to go on.`)
// Today's line (components/checkout/PaymentForm.tsx), kept.
export const VERIFY_FIRST = 'Please verify your VAT ID, or clear the field to continue without one.'
/** new: today's had a dash and a passive; the second sentence is D1's ruled one. */
export const IN_FLIGHT = "Pulse is still confirming your last payment. If you completed it, your plan starts by itself, and you won't be charged twice."
/** new: in the words of R128's failed send. */
export const NOT_STARTED = "Pulse couldn't start the payment. Try again in a moment."

// Today's four methods (components/checkout/PaymentForm.tsx): SEPA stays out, as there (Mollie refuses it as a first payment).
const METHODS = [
  { id: 'creditcard', label: 'Cards', icons: ['/icons/payment/visa.svg', '/icons/payment/mastercard.svg'] },
  { id: 'bancontact', label: 'Bancontact', icons: ['/icons/payment/bancontact.svg'] },
  { id: 'ideal', label: 'iDEAL', icons: ['/icons/payment/ideal.svg'] },
  { id: 'applepay', label: 'Apple Pay', icons: ['/icons/payment/applepay.svg'] },
]

// R275: the method a payment left for Mollie with stays chosen when the person comes back (a cancel on Mollie's page,
// or "Try again" after a payment that failed), so one press pays again. The plan comes back in the return address
// (pulse-backend checkoutReturnURLs) and the billing details from the server (the checkout saves them first), but
// neither carries the method, and the trip to Mollie is a full navigation that drops the sheet's state. So the tab
// keeps it (sessionStorage: this tab only, gone when it closes), written as the payment leaves and read when a sheet
// is drawn. A stored value is checked against today's four methods: anything else is no method.
export const METHOD_KEY = 'pulse_setup_payment_method'

/** The method this tab's last payment left with, or '' when there is none (or no storage, or not one of the four). */
function keptMethod(): string {
  try {
    const id = window.sessionStorage.getItem(METHOD_KEY)
    return METHODS.find((m) => m.id === id)?.id ?? ''
  } catch {
    return ''
  }
}

function keepMethod(method: string): void {
  try {
    window.sessionStorage.setItem(METHOD_KEY, method)
  } catch {
    // A browser that refuses storage: a person back from Mollie picks the method again, as before.
  }
}

const PRIMARY = 'h-12 w-full rounded-none text-[15px] font-semibold'
/** Business as a team that brought no plan first sees it: the approved sheet's own example. */
const ARRIVAL: { interval: Interval; limit: number } = { interval: 'year', limit: 100000 }

/**
 * `/setup/plan` with the setup flow's beta. Only the team's owner meets the sheet (R146, by the role as the plan step's
 * gate in plan-step.ts): an admin or a member gets their dashboard instead. A team that already pays never meets it
 * either: it has chosen, so its plan step is recorded as passed (the server records it at the first payment; this
 * heals a team it missed, so the dashboard never sends the owner back here), and at the end of its onboarding (the
 * address names the site whose dashboard comes next) its dashboard opens; from the pricing page or Settings it goes to
 * /switch with the plan it brought (finding 1). The sheet waits for the team's plan and its name, so it never draws a
 * choice it then takes back.
 *
 * A sheet whose address names no site may stand before the end of the setup (R251: a person who brought a paid plan
 * pays first). It then waits for the team's sites too, to know the step still ahead: adding a site, or the script on
 * the site that has had no visit yet.
 */
export function PlanSheetPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { pendingPlan, site } = useSetup()
  const { sites, isLoading: sitesLoading } = useSites()
  const owner = useIsOwner()
  const { data: subscription, isLoading: subscriptionLoading } = useSubscription()
  const { organization, isLoading: teamLoading } = useOrganization()
  const { setup, recordSetup } = useTeamSetup()
  const pays = paysNow(subscription)
  const lastStepOf = sheetSiteId(searchParams.get('site'), null)
  // The setup's own site, else the team's newest (the setup context adopts it a render later).
  const setupSite = site ?? newestSite(sites)
  const siteId = sheetSiteId(searchParams.get('site'), setupSite)
  const ahead = lastStepOf ? null : setupAhead(setupSite)

  useEffect(() => {
    if (!owner) router.replace(siteId ? `/sites/${siteId}` : '/')
    else if (pays) router.replace(lastStepOf ? `/sites/${lastStepOf}` : switchPath(pendingPlan))
  }, [owner, lastStepOf, pays, pendingPlan, router, siteId])
  const recorded = useRef(false)
  useEffect(() => {
    if (!owner || !pays || setup.done !== false || recorded.current) return
    recorded.current = true
    recordSetup()
  }, [owner, pays, setup.done, recordSetup])

  if (!owner || subscriptionLoading || teamLoading || pays || (!lastStepOf && sitesLoading)) {
    return <LoadingOverlay logoSrc={cdnUrl('/pulse_icon_no_margins.png')} title="Pulse" />
  }
  return <PlanSheet team={organization?.name ?? null} subscription={subscription ?? null} siteId={siteId} ahead={ahead} />
}

function PlanSheet({
  team,
  subscription,
  siteId,
  ahead,
}: {
  team: string | null
  subscription: SubscriptionDetails | null
  siteId: string | null
  /** The step of the setup still ahead of the sheet (R251), or null when the sheet is its last step. */
  ahead: NextStep | null
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { pendingPlan, completeStep } = useSetup()
  const teamSetup = useTeamSetup()
  // The dashboard the sheet leads to: the site's (R145: it waits under the sheet and rises), or the team's home when
  // the team has no site yet (nothing waits then, and it opens with a plain move). With the setup still ahead (R251)
  // nothing waits under the sheet either, and the setup's next screen opens with a plain move.
  const dashboard = siteId ? `/sites/${siteId}` : '/'
  const waits = !!siteId && !ahead
  const peekRef = useRef<HTMLDivElement | null>(null)
  const [peekUp, setPeekUp] = useState(false)
  useEffect(() => {
    if (!waits) return
    router.prefetch(dashboard)
    // Comes up at the foot once the sheet is drawn, as the setup screen's does at the first visit.
    const frame = requestAnimationFrame(() => setPeekUp(true))
    return () => cancelAnimationFrame(frame)
  }, [dashboard, router, waits])

  // R130: a team comes with Personal chosen, or with the plan it brought from the pricing page (its size and interval).
  // A team without one sees Business as the approved sheet shows it (board version 5): yearly, at 100,000 events.
  const [plan, setPlan] = useState<PlanPick>(pendingPlan ? 'business' : 'free')
  const [interval, pickInterval] = useState<Interval>(pendingPlan ? (pendingPlan.interval === 'year' ? 'year' : 'month') : ARRIVAL.interval)
  const [limit, setLimit] = useState<number>(pendingPlan?.limit ?? ARRIVAL.limit)
  // The billing details the server already holds (the checkout saves them before it leaves for Mollie), so a person back
  // from Mollie, or from a payment that failed, finds them filled in (finding #18). Read once: the sheet is drawn only
  // after the subscription is read.
  const [bill, setBill] = useState<Billing>(() => ({
    business: subscription?.business_name ?? '',
    address: subscription?.billing_address ?? '',
    city: subscription?.billing_city ?? '',
    postal: subscription?.billing_postal_code ?? '',
    country: subscription?.billing_country ?? '',
    vat: subscription?.tax_id?.value ?? '',
  }))
  // A stored VAT ID passed the VIES check before it was stored (pulse-backend refuses to store one it did not, F-A33).
  const [verifiedVat, setVerifiedVat] = useState(() => subscription?.tax_id?.value ?? '')
  // The method the tab's last payment left with (R275, keptMethod), so a person back from Mollie pays again in one press.
  const [method, setMethod] = useState(keptMethod)
  const [missing, setMissing] = useState<Field[]>([])
  const [payError, setPayError] = useState<string | null>(null)
  const [paying, setPaying] = useState(false)
  const inFlight = useRef(false)

  // Back from Mollie's page without paying: the cancel address brings the choice home (pulse-backend
  // checkoutReturnURLs), and the sheet says nothing was charged. The address keeps the choice, not the word.
  const [canceled] = useState(() => searchParams.get('canceled') === 'true')
  const cleaned = useRef(false)
  useEffect(() => {
    if (!canceled || cleaned.current) return
    cleaned.current = true
    window.history.replaceState(null, '', `/setup/plan${preservePlanParams(searchParams)}`)
  }, [canceled, searchParams])

  // DELIBERATE, as in today's payment form: a page restored from the back-forward cache (Back from Mollie) must let the
  // person pay again; the ref and the state still guard two presses at once.
  useEffect(() => {
    const reset = (e: PageTransitionEvent) => {
      if (e.persisted) {
        inFlight.current = false
        setPaying(false)
      }
    }
    window.addEventListener('pageshow', reset)
    return () => window.removeEventListener('pageshow', reset)
  }, [])

  const { data: catalog, error: catalogError, mutate: retryCatalog } = useSWR('plan-catalog', getCatalog)

  // The server's VAT estimate for Business in the chosen country (and VAT ID, once verified). Superseded asks are
  // aborted, and only the latest answer is kept, as in today's summary. Whether one is on its way, or failed, follows
  // from the choice it was asked for, so nothing is set while the choice changes.
  const [estimate, setEstimate] = useState<Estimate | null>(null)
  const [failedAsk, setFailedAsk] = useState<string | null>(null)
  const [estimateNonce, setEstimateNonce] = useState(0)
  const estimateSeq = useRef(0)
  const business = plan === 'business'
  const ask = business && bill.country ? `${interval}|${limit}|${bill.country}|${verifiedVat}|${estimateNonce}` : null
  useEffect(() => {
    if (!business || !bill.country) return
    const asked = { interval, limit, country: bill.country, vatId: verifiedVat }
    const key = `${interval}|${limit}|${bill.country}|${verifiedVat}|${estimateNonce}`
    const seq = ++estimateSeq.current
    const controller = new AbortController()
    calculateVAT({ plan_id: PLAN_ID_BUSINESS, interval, limit, country: bill.country, vat_id: verifiedVat || undefined }, controller.signal)
      .then((result) => {
        if (seq === estimateSeq.current) setEstimate({ ...asked, result })
      })
      .catch(() => {
        if (seq === estimateSeq.current) setFailedAsk(key)
      })
    return () => controller.abort()
  }, [business, interval, limit, bill.country, verifiedVat, estimateNonce])
  const answered =
    !!estimate && estimate.interval === interval && estimate.limit === limit && estimate.country === bill.country && estimate.vatId === verifiedVat
  const estimateFailed = ask !== null && failedAsk === ask
  const asking = ask !== null && !answered && !estimateFailed

  const price = footPrice({ catalog, catalogFailed: !!catalogError, interval, limit, country: bill.country, vatId: verifiedVat, estimate })
  const rowPrice = listPrice(catalog, limit, interval)

  const pick = (to: PlanPick) => {
    if (plan === to) return
    // A paid plan picked (the billing steps' count, as today's plan cards count it).
    if (to === 'business') trackPlanPicked('setup')
    setPlan(to)
    setPayError(null)
  }

  const setField = (key: keyof Billing) => (value: string) => {
    setBill((b) => ({ ...b, [key]: value }))
    if (key !== 'vat') setMissing((m) => m.filter((k) => k !== key))
    // A VAT ID edited after its check is not the one checked: the estimate goes back to 21% until it is verified again.
    if (key === 'vat' && verifiedVat && value !== verifiedVat) setVerifiedVat('')
    setPayError(null)
  }

  // Leaving with Personal ("Continue for free", or the header's way out, which counts as the same choice): the
  // onboarding is finished as /setup/done finishes it (the step, the welcome counted as completed, the team's
  // onboarding written on the server), and the dashboard rises from under the sheet (R145, R146). With the setup still
  // ahead (R251), "Continue for free" opens its next screen (`to`) instead, as a confirmed payment's next step does.
  const finish = (to: string = dashboard) => {
    completeStep('plan')
    completeStep('done')
    trackWelcomeCompleted(Boolean(siteId))
    teamSetup.finishOnServer({ hasSite: Boolean(siteId) })
    const frame = peekRef.current?.getBoundingClientRect()
    void riseToDashboard(() => router.push(to), frame ? { top: frame.top, left: frame.left, width: frame.width } : null)
  }

  // The first empty field takes the focus once its mark is drawn: Facet's Input draws a field with an error in a box of
  // its own, so the field the press found is not the one that shows the mark.
  const focusNext = useRef<Field | null>(null)
  useEffect(() => {
    const key = focusNext.current
    if (!key) return
    focusNext.current = null
    const el = document.getElementById(FIELD_ID[key])
    el?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
    el?.focus({ preventScroll: true })
  }, [missing])

  const pay = async () => {
    if (inFlight.current) return
    setPayError(null)
    const gaps = REQUIRED.filter((k) => !bill[k].trim())
    if (gaps.length > 0) {
      focusNext.current = gaps[0]
      setMissing(gaps)
      return
    }
    setMissing([])
    // Never a VAT ID edited after its check: the total shown (21%) and the total charged (no VAT) would disagree.
    if (bill.vat.trim() !== '' && bill.vat !== verifiedVat) {
      setPayError(VERIFY_FIRST)
      return
    }
    inFlight.current = true
    setPaying(true)
    try {
      // No billing email (R138): the checkout sends none, and the team owner's own email gets the invoices (R141).
      const { url } = await createCheckoutSession({
        plan_id: PLAN_ID_BUSINESS,
        interval,
        limit,
        country: bill.country,
        vat_id: verifiedVat || undefined,
        method,
        business_name: bill.business.trim(),
        address: bill.address.trim(),
        city: bill.city.trim(),
        postal_code: bill.postal.trim(),
        return_to: 'setup',
      })
      trackCheckoutStarted('setup')
      keepMethod(method)
      window.location.href = url
    } catch (err) {
      inFlight.current = false
      setPaying(false)
      if (err instanceof ApiError && err.status === 409) {
        if (err.data?.code === 'checkout_in_flight') {
          setPayError(IN_FLIGHT)
          return
        }
        // The team pays already (another tab paid): its plan changes on /switch, as on arrival.
        router.replace(switchPath({ planId: PLAN_ID_BUSINESS, interval, limit }))
        return
      }
      setPayError(NOT_STARTED)
    }
  }

  return (
    <SheetPage
      width={560}
      data="plan"
      dashboard={waits ? <DashboardPeek up={peekUp} frameRef={peekRef} /> : undefined}
      right={
        <button type="button" onClick={() => finish()} className={QUIET} data-sheet-leave="">
          Go to the dashboard
        </button>
      }
    >
      {canceled && (
        <div className="mb-6">
          <StatusWords tone="quiet" words="You left the payment page, so nothing was charged." rest="Your choices are still here." data="canceled" />
        </div>
      )}
      <SheetHead title={team ? `Choose a plan for ${team}` : 'Choose a plan'} line="Personal is free. Business adds more sites, more events and two years of data." />
      <section className="pt-8" data-sheet-part="plan">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[15px] font-semibold text-white">Plan</h2>
          <Switcher
            size="sm"
            tone="solid"
            aria-label="Billing interval"
            options={[
              { value: 'month', label: 'Monthly' },
              { value: 'year', label: 'Yearly' },
            ]}
            value={interval}
            onChange={(v) => pickInterval(v === 'year' ? 'year' : 'month')}
          />
        </div>
        <PlanRows plan={plan} pick={pick} interval={interval} limit={limit} setLimit={setLimit} price={rowPrice} priceKnown={!!catalog || !!catalogError} />
      </section>
      {business && (
        <>
          <Part title="Billing details" line="They go on your invoices." data="billing">
            <BillingFields
              bill={bill}
              setField={setField}
              missing={missing}
              verifiedVat={verifiedVat}
              verify={() => setVerifiedVat(bill.vat)}
              estimate={estimate}
              asking={asking}
            />
          </Part>
          <Part title="Payment method" data="method">
            <Methods
              method={method}
              setMethod={(m) => {
                setMethod(m)
                setPayError(null)
              }}
            />
          </Part>
        </>
      )}
      <div className="sticky bottom-0 z-10 -mx-5 -mb-6 mt-8 border-t border-white/[0.08] bg-[#0d0d0d] px-5 pb-5 pt-4 sm:-mx-8 sm:-mb-8 sm:px-8" data-sheet-foot={plan}>
        {business ? (
          <PriceLine price={price} interval={interval} retry={() => retryCatalog()} />
        ) : (
          <p className="text-sm text-neutral-400" data-foot-price="free">
            <span className="text-lg font-semibold text-white">Free</span> You can move to Business any time in Billing.
          </p>
        )}
        {business && estimateFailed && (
          <p className="mt-1.5 text-xs text-neutral-400" data-foot-vat="failed">
            Pulse couldn&apos;t work out the VAT for your country.{' '}
            <button type="button" onClick={() => setEstimateNonce((n) => n + 1)} className="text-neutral-200 underline-offset-4 hover:text-white hover:underline">
              Try again
            </button>
          </p>
        )}
        <div className="mt-3">
          {business ? (
            <>
              {(missing.length > 0 || payError) && (
                <p role="alert" className="mb-3 text-sm text-red-400" data-foot-alert={missing.length > 0 ? 'missing' : 'pay'}>
                  {missing.length > 0 ? missingLine(missing.length) : payError}
                </p>
              )}
              <Button
                onClick={pay}
                disabled={!method || paying || price.kind === 'loading' || price.kind === 'unpriced'}
                isLoading={paying}
                className={PRIMARY}
                data-sheet-pay=""
              >
                Proceed to payment
              </Button>
              <p className="mt-2.5 text-center text-xs text-neutral-500" data-sheet-mollie="">
                Mollie handles the payment. You can cancel any time.
              </p>
            </>
          ) : (
            <Button onClick={() => finish(ahead ? nextStepPath(ahead) : dashboard)} className={PRIMARY} data-sheet-free="">
              Continue for free
            </Button>
          )}
        </div>
      </div>
    </SheetPage>
  )
}

/** The foot's price: with VAT and without, without VAT for a buyer who pays none, or why there is no price. */
function PriceLine({ price, interval, retry }: { price: FootPrice; interval: Interval; retry: () => void }) {
  const total = (cents: number) => <span className="text-lg font-semibold tabular-nums text-white">{formatEuroCents(cents)}</span>
  if (price.kind === 'loading') {
    return (
      <div className="flex h-7 items-center" data-foot-price="loading">
        <SkeletonLine className="h-3.5 w-64 max-w-full" />
      </div>
    )
  }
  if (price.kind === 'unpriced') {
    return (
      <p className="text-sm text-neutral-400" data-foot-price="unpriced">
        Pulse couldn&apos;t load the prices.{' '}
        <button type="button" onClick={retry} className="text-neutral-200 underline-offset-4 hover:text-white hover:underline">
          Try again
        </button>
      </p>
    )
  }
  if (price.kind === 'no-vat') {
    return (
      <p className="text-sm text-neutral-400" data-foot-price="no-vat">
        {total(price.total)} {periodWords(interval)}, without VAT.
      </p>
    )
  }
  return (
    <p className="text-sm text-neutral-400" data-foot-price="with-vat">
      {total(price.total)} {periodWords(interval)}, with {formatEuroCents(price.vat)} VAT ({price.rate}%).
      <span className="block text-xs text-neutral-500 sm:inline sm:pl-1">{formatEuroCents(price.net)} without VAT.</span>
    </p>
  )
}

/** A radio's own dot: a ring, filled orange when chosen (colour in a small dot, never a tinted tile). */
function Radio({ on }: { on: boolean }) {
  return (
    <span aria-hidden className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${on ? 'border-brand-orange' : 'border-neutral-600'}`}>
      {on && <span className="h-2 w-2 rounded-full bg-brand-orange" />}
    </span>
  )
}

const ARROWS = ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight']

/**
 * The two plans as rows. Business holds its size: choosing a size chooses Business, and its price follows it. Each row's
 * top is its radio; the size sits under it in the same row, so no control is nested in another.
 */
function PlanRows({
  plan,
  pick,
  interval,
  limit,
  setLimit,
  price,
  priceKnown,
}: {
  plan: PlanPick
  pick: (p: PlanPick) => void
  interval: Interval
  limit: number
  setLimit: (n: number) => void
  price: number | null
  priceKnown: boolean
}) {
  const freeRef = useRef<HTMLButtonElement>(null)
  const businessRef = useRef<HTMLButtonElement>(null)
  const box = (on: boolean) => `${SHEET_PANE} transition-colors ${on ? '!border-white/[0.28]' : 'hover:bg-white/[0.07]'}`
  const radio = 'flex w-full items-start gap-3.5 px-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-orange'
  const keys = (e: KeyboardEvent) => {
    if (!ARROWS.includes(e.key)) return
    e.preventDefault()
    const to: PlanPick = plan === 'free' ? 'business' : 'free'
    pick(to)
    const target = to === 'free' ? freeRef : businessRef
    target.current?.focus()
  }
  return (
    <div role="radiogroup" aria-label="Plan" className="space-y-3" data-plan-rows="">
      <div className={box(plan === 'free')} data-plan-row="free">
        <button ref={freeRef} type="button" role="radio" aria-checked={plan === 'free'} tabIndex={plan === 'free' ? 0 : -1} onClick={() => pick('free')} onKeyDown={keys} className={`${radio} py-4`}>
          <Radio on={plan === 'free'} />
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-4">
              <span className="text-[15px] font-medium text-white">Personal</span>
              <span className="shrink-0 text-[15px] font-medium text-white" data-plan-price="free">
                Free
              </span>
            </span>
            <span className="mt-1 block text-sm text-neutral-400">{FREE_LINE}</span>
          </span>
        </button>
      </div>
      {/* A press anywhere in the row chooses Business, as a press on its size does. */}
      <div className={`${box(plan === 'business')} cursor-pointer`} onClick={() => pick('business')} data-plan-row="business">
        <button
          ref={businessRef}
          type="button"
          role="radio"
          aria-checked={plan === 'business'}
          tabIndex={plan === 'business' ? 0 : -1}
          onClick={(e) => {
            e.stopPropagation()
            pick('business')
          }}
          onKeyDown={keys}
          className={`${radio} pt-4`}
        >
          <Radio on={plan === 'business'} />
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-4">
              {/* R134, corrected 07-12-2026: "2 months free" right of the name, while yearly is chosen; on a phone it
                  wraps under the name. */}
              <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                <span className="text-[15px] font-medium text-white">Business</span>
                {interval === 'year' && (
                  <span className="text-sm font-medium text-brand-orange" data-plan-yearly="">
                    2 months free
                  </span>
                )}
              </span>
              <span className="shrink-0 text-[15px] font-medium tabular-nums text-white" data-plan-price="business">
                {price !== null ? (
                  <>
                    {formatEuroCents(price)} <span className="text-sm font-normal text-neutral-400">{periodWords(interval)}</span>
                  </>
                ) : !priceKnown ? (
                  <SkeletonLine className="h-3.5 w-24" />
                ) : null}
              </span>
            </span>
            <span className="mt-1 block text-sm text-neutral-400">{BUSINESS_LINE}</span>
          </span>
        </button>
        {/* R131, R135: the dashboard's own slider, as the pricing page and /switch draw it; below `sm` its own menu. */}
        <div className="pb-4 pl-[2.875rem] pr-4 pt-4" onClick={(e) => e.stopPropagation()} data-plan-tier="">
          <TierSlider
            value={limit}
            onChange={(v) => {
              setLimit(v)
              pick('business')
            }}
          />
        </div>
      </div>
    </div>
  )
}

function Label({ htmlFor, children, aside }: { htmlFor?: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-1.5 flex items-baseline justify-between gap-3">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-neutral-200">
        {children}
      </label>
      {aside}
    </div>
  )
}

/**
 * The billing details: one control under each label (finding 12), Facet's Input and Select, the browser's own
 * autofill names. `missing` marks the fields a press of the button found empty.
 */
function BillingFields({
  bill,
  setField,
  missing,
  verifiedVat,
  verify,
  estimate,
  asking,
}: {
  bill: Billing
  setField: (key: keyof Billing) => (value: string) => void
  missing: Field[]
  verifiedVat: string
  verify: () => void
  estimate: Estimate | null
  asking: boolean
}) {
  const input = (key: Exclude<Field, 'country'>, label: string, placeholder: string, autoComplete: string) => (
    <div data-billing-field={key}>
      <Label htmlFor={FIELD_ID[key]}>{label}</Label>
      <Input
        id={FIELD_ID[key]}
        value={bill[key]}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => setField(key)(e.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        error={missing.includes(key) ? MISSING_WORDS[key] : undefined}
      />
    </div>
  )
  return (
    <div className="space-y-4" data-billing="">
      {input('business', 'Business name', 'Your company', 'organization')}
      {input('address', 'Address', 'Street and number', 'street-address')}
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,10rem)]">
        {input('city', 'City', 'City', 'address-level2')}
        {input('postal', 'Postal code', 'Postal code', 'postal-code')}
      </div>
      <div data-billing-field="country">
        {/* The label names the menu's own button (finding 12: no label without its control). */}
        <Label htmlFor={FIELD_ID.country}>Country</Label>
        <Select
          id={FIELD_ID.country}
          aria-label="Country"
          value={bill.country}
          onChange={setField('country')}
          placeholder="Choose a country"
          options={COUNTRY_OPTIONS.map((c) => ({ value: c.value, label: c.label }))}
          error={missing.includes('country') ? MISSING_WORDS.country : undefined}
        />
      </div>
      <VatField vat={bill.vat} country={bill.country} setVat={setField('vat')} verifiedVat={verifiedVat} verify={verify} estimate={estimate} asking={asking} />
    </div>
  )
}

/**
 * The VAT ID and its check, as today's summary words it: a valid ID names its company (VIES's answer), an invalid one
 * or a check that could not run says which VAT applies. Colour lives in the dot, never in a tinted panel.
 */
function VatField({
  vat,
  country,
  setVat,
  verifiedVat,
  verify,
  estimate,
  asking,
}: {
  vat: string
  country: string
  setVat: (v: string) => void
  verifiedVat: string
  verify: () => void
  estimate: Estimate | null
  asking: boolean
}) {
  const checked = verifiedVat !== '' && verifiedVat === vat
  // The estimate for this very ID and country, or none yet.
  const result = checked && estimate && estimate.vatId === verifiedVat && estimate.country === country ? estimate.result : null
  const valid = checked && !!result?.company_name
  const verifying = checked && asking && !result
  let note: ReactNode = null
  if (valid && result?.company_name) {
    // The button says "Verified"; the line names whom VIES knows the ID as, so a person sees it is the right one.
    note = <StatusWords tone="good" words={titleCase(result.company_name)} data="vat" />
  } else if (checked && result && !result.vat_exempt) {
    // Today's three lines (components/checkout/PlanSummary.tsx), each a dot and words.
    note =
      country === 'BE' ? (
        <StatusWords tone="warn" words="Belgian businesses are subject to 21% VAT." data="vat" />
      ) : result.vat_error === 'service_unavailable' ? (
        <StatusWords tone="warn" words="VAT verification service is temporarily unavailable." rest="21% VAT will apply for now." data="vat" />
      ) : (
        <StatusWords tone="warn" words="VAT ID is invalid." rest="21% VAT will apply." data="vat" />
      )
  }
  return (
    <div data-billing-field="vat">
      <Label htmlFor={FIELD_ID.vat} aside={<span className="text-xs text-neutral-500">Optional</span>}>
        VAT ID
      </Label>
      <div className="flex gap-2">
        <Input id={FIELD_ID.vat} value={vat} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setVat(e.target.value)} placeholder="e.g. DE123456789" autoComplete="off" />
        <Button
          type="button"
          variant="outline"
          onClick={verify}
          disabled={!vat.trim() || !country || verifying || valid}
          isLoading={verifying}
          className="h-11 shrink-0 rounded-none px-4 text-sm"
          data-vat-verify=""
        >
          {valid ? 'Verified' : 'Verify'}
        </Button>
      </div>
      {note && <div className="mt-2.5">{note}</div>}
    </div>
  )
}

/** Today's four methods, each a row with a dot when chosen (a radio group: arrows move, the chosen one is the stop). */
function Methods({ method, setMethod }: { method: string; setMethod: (m: string) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const keys = (e: KeyboardEvent, i: number) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const to = (i + step + METHODS.length) % METHODS.length
    setMethod(METHODS[to].id)
    refs.current[to]?.focus()
  }
  return (
    // One column on a phone: two columns of 155 px cut "Bancontact" and "Apple Pay" (the round's first walk).
    <div role="radiogroup" aria-label="Payment method" className="grid grid-cols-1 gap-2 sm:grid-cols-2" data-methods="">
      {METHODS.map((m, i) => {
        const on = method === m.id
        return (
          <button
            key={m.id}
            ref={(el) => {
              refs.current[i] = el
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on || (!method && i === 0) ? 0 : -1}
            onClick={() => setMethod(m.id)}
            onKeyDown={(e) => keys(e, i)}
            className={`flex h-12 min-w-0 items-center gap-2.5 px-3 text-left text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-orange ${SHEET_PANE} ${on ? '!border-white/[0.28] text-white' : 'text-neutral-300 hover:bg-white/[0.07]'}`}
            data-method={m.id}
          >
            <Radio on={on} />
            <span className="flex shrink-0 items-center gap-1 bg-white px-1.5 py-1">
              {m.icons.map((icon) => (
                // eslint-disable-next-line @next/next/no-img-element -- the payment marks are fixed CDN files, as today's form draws them
                <img key={icon} src={cdnUrl(icon)} alt="" className="h-4 w-auto" />
              ))}
            </span>
            <span className="min-w-0">{m.label}</span>
          </button>
        )
      })}
    </div>
  )
}
