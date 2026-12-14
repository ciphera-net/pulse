// The plan step's and the payment return's rules, kept apart from the drawing so each is tested on its own (R129 to
// R132, R138; Pulse/docs/plans/07-12-2026-plan-done-invitations-round.md). Everything here is pure.
import type { PriceCatalog, SubscriptionDetails, VATResult } from '@/lib/api/billing-types'
import type { Site } from '@/lib/api/sites'
import { PLAN_ID_BUSINESS } from '@/lib/plans'

/** A plan brought in the address (`plan`, `interval`, `limit`), as lib/setup/context.tsx validates it. */
export interface PlanChoice {
  planId: string
  interval: string
  limit: number
}

export type Interval = 'month' | 'year'

/** "a year" or "a month", after a price. */
export function periodWords(interval: string): string {
  return interval === 'year' ? 'a year' : 'a month'
}

const query = (plan: PlanChoice | null) =>
  plan ? `?${new URLSearchParams({ plan: plan.planId, interval: plan.interval, limit: String(plan.limit) }).toString()}` : ''

/**
 * A team that pays already has a live subscription: the server refuses it a new checkout (409), and its plan changes
 * on /switch (finding 1). `past_due` counts: /switch sends it on to Billing, where a failed payment is fixed.
 */
export function paysNow(sub: SubscriptionDetails | null | undefined): boolean {
  const status = sub?.subscription_status
  return status === 'active' || status === 'trialing' || status === 'past_due'
}

/** Where a team that already pays goes instead of the plan sheet: /switch, with the plan it brought, as /start/plan sends it. */
export function switchPath(plan: PlanChoice | null): string {
  return `/switch${query(plan)}`
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * The site whose dashboard the plan sheet opens: the one the address names (the dashboard that sent the person there,
 * R146), checked to be a site id and never a path, else the setup's own site, else none (the team's home).
 */
export function sheetSiteId(param: string | null, site: { id: string } | null): string | null {
  if (param && UUID.test(param)) return param
  return site?.id ?? null
}

/**
 * The plan sheet as the onboarding's last step (R146), leading back to a site's dashboard, with the plan brought from
 * the pricing page (`?plan=…&interval=…&limit=…`, as preservePlanParams writes it) when there is one.
 */
export function planSheetAt(siteId: string, planQuery = ''): string {
  const q = new URLSearchParams(planQuery.replace(/^\?/, ''))
  q.set('site', siteId)
  return `/setup/plan?${q.toString()}`
}

/** The plan sheet opened from a site's dashboard, which it leads back to (R146). */
export function planSheetFor(siteId: string): string {
  return planSheetAt(siteId)
}

/** The plan sheet with a plan chosen ("Try again" after a payment), or the sheet alone when the plan is not known. */
export function planSheetPath(plan: PlanChoice | null): string {
  return `/setup/plan${query(plan)}`
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** "7 December 2027" from the server's calendar date "2027-12-07"; null for anything else. Never through `new Date`. */
export function longDay(date: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? '')
  if (!m) return null
  const month = MONTHS[Number(m[2]) - 1]
  return month ? `${Number(m[3])} ${month} ${m[1]}` : null
}

/** Whether a site has had its first visit: the server's record of its first event, or an install status past "never". */
export function hasFirstVisit(site: Pick<Site, 'first_event_at' | 'install_status'>): boolean {
  return Boolean(site.first_event_at) || (site.install_status !== undefined && site.install_status !== 'never_installed')
}

/**
 * The one next step after a confirmed payment (D1, R132): a team with no site adds one, a team whose site waits for
 * its first visit goes back to the setup, and at the end of the setup (the first visit is in) the dashboard opens.
 */
export type NextStep = { kind: 'add-site' } | { kind: 'setup' } | { kind: 'dashboard'; siteId: string }

export function nextAfterPayment(site: Site | null): NextStep {
  if (!site) return { kind: 'add-site' }
  return hasFirstVisit(site) ? { kind: 'dashboard', siteId: site.id } : { kind: 'setup' }
}

export function nextStepPath(next: NextStep): string {
  if (next.kind === 'add-site') return '/setup/site'
  if (next.kind === 'setup') return '/setup/install'
  return `/sites/${next.siteId}`
}

/**
 * The step of the setup still ahead of a plan chosen on the sheet, or null at its end. A person who pays first (R251,
 * pay-first.ts) meets the sheet before adding the site or before its first visit: whatever they choose, the setup goes
 * on there, as after a confirmed payment. At the end of the setup (the first visit is in) nothing is ahead and the
 * dashboard opens (R130).
 */
export function setupAhead(site: Site | null): Exclude<NextStep, { kind: 'dashboard' }> | null {
  const next = nextAfterPayment(site)
  return next.kind === 'dashboard' ? null : next
}

/** The site a setup is about when it holds none of its own: the team's newest, as the setup context adopts it. */
export function newestSite(sites: Site[] | null | undefined): Site | null {
  return [...(sites ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null
}

/**
 * Whether /setup/done draws the payment's return as the sheet (D1) rather than today's page: only with the setup
 * flow's beta, for a return from the checkout, and for a person who is not the team's owner (finding 9: a member is
 * never told the owner has a step left). The owner's own last page without a checkout stays today's.
 */
export function doneOnSheet(beta: boolean | null, fromCheckout: boolean, role: string | null | undefined): boolean {
  if (beta !== true) return false
  return fromCheckout || (!!role && role !== 'owner')
}

// ---------------------------------------------------------------- the price at the sheet's foot

/** What the foot says about the price, with every amount in cents. */
export type FootPrice =
  | { kind: 'loading' }
  | { kind: 'unpriced' }
  | { kind: 'with-vat'; total: number; vat: number; rate: number; net: number }
  | { kind: 'no-vat'; total: number }

/** The server's VAT estimate, with the choice it was asked for. */
export interface Estimate {
  interval: string
  limit: number
  country: string
  vatId: string
  result: VATResult
}

const cents = (amount: string) => Math.round(parseFloat(amount) * 100)

/**
 * The foot's price for Business at `interval` and `limit`. The server's estimate when it is for exactly this choice;
 * else the price list, which already carries the Belgian price with VAT and the price without it. The VAT case (with
 * VAT or without) depends only on the country and the VAT ID, so an estimate for the same two keeps the foot right
 * while a new size or interval is asked: a buyer who pays no VAT never sees the price with VAT flash past.
 */
export function footPrice({
  catalog,
  catalogFailed,
  interval,
  limit,
  country,
  vatId,
  estimate,
}: {
  catalog: PriceCatalog | undefined
  catalogFailed: boolean
  interval: string
  limit: number
  country: string
  vatId: string
  estimate: Estimate | null
}): FootPrice {
  const sameCase = !!estimate && !!country && estimate.country === country && estimate.vatId === vatId
  if (sameCase && estimate.interval === interval && estimate.limit === limit) {
    const r = estimate.result
    return r.vat_exempt
      ? { kind: 'no-vat', total: cents(r.total_amount) }
      : { kind: 'with-vat', total: cents(r.total_amount), vat: cents(r.vat_amount), rate: r.vat_rate, net: cents(r.base_amount) }
  }
  if (!catalog) return catalogFailed ? { kind: 'unpriced' } : { kind: 'loading' }
  const tier = catalog.plans?.[PLAN_ID_BUSINESS]?.find((t) => t.limit === limit)
  const listed = tier ? (interval === 'year' ? tier.year : tier.month) : null
  if (!listed || listed.price <= 0) return { kind: 'unpriced' }
  if (sameCase && estimate.result.vat_exempt) return { kind: 'no-vat', total: listed.business_price }
  return { kind: 'with-vat', total: listed.price, vat: listed.price - listed.business_price, rate: catalog.vat_rate, net: listed.business_price }
}

/** The list price with VAT for one period of Business, in cents; null when the list does not hold it. */
export function listPrice(catalog: PriceCatalog | undefined, limit: number, interval: string): number | null {
  const tier = catalog?.plans?.[PLAN_ID_BUSINESS]?.find((t) => t.limit === limit)
  const listed = tier ? (interval === 'year' ? tier.year : tier.month) : null
  return listed && listed.price > 0 ? listed.price : null
}

/** A company name as VIES answers it, in the casing a person reads: "SA SODIMAS" becomes "Sa Sodimas" (as today's form). */
export function titleCase(s: string): string {
  return s.replace(/\S+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
}
