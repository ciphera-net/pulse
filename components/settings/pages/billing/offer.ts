/**
 * Offers on Settings → Billing (PUL-105; Pulse/docs/plans/02-12-2026-discounts-and-custom-quotes-plan.md, ruling D5:
 * A3, B1, C1). An offer is a price Ciphera agreed with one team, made in Warden and accepted at checkout. While one is
 * open, Accept offer is the page's main button and a line under the plan says what it is (A3); the checkout page takes
 * the payment (B1); once paid, the Price figure says what the first period cost and what the plan renews at (C1).
 * Prices arrive in cents, with Belgian VAT and without, as the catalog carries them.
 */
import type { AgreedPrice, BillingOffer } from '@/lib/api/billing'
import { formatPlanName } from '@/lib/plans'
import { formatEuroCents } from '@/lib/utils/money'
import { calendarDay, formatCount } from './planState'

const per = (interval: string) => (interval === 'year' ? 'year' : 'month')

/**
 * A3: the line under the plan while an offer is open. Somebody alone is addressed as themselves (PULSE-59). An offer
 * that carries a site limit names it in the size (ruling D15, 03-12-2026: "…events a month and 60 sites, at…").
 */
export function offerLine(offer: BillingOffer, now: Date, alone: boolean): string {
  const u = per(offer.billing_interval)
  const until = calendarDay(offer.accept_by, now)
  const sites = typeof offer.site_limit === 'number' ? ` and ${formatCount(offer.site_limit)} sites` : ''
  return (
    `Ciphera offers ${alone ? 'you' : 'this team'} ${formatPlanName(offer.plan_id)} with ${formatCount(offer.event_limit)} events a month${sites}, ` +
    `at ${formatEuroCents(offer.first.price)} for the first ${u} and ${formatEuroCents(offer.renewal.price)} a ${u} after that.` +
    (until ? ` You can accept it until ${until}.` : '')
  )
}

/**
 * C1: the Price figure of a team paying an agreed price. In the period its first price paid for, the figure says so and
 * its note says what the plan renews at and when; from the first renewal on, it reads like any price, at the renewal
 * price.
 */
export function agreedPriceFigure(agreed: AgreedPrice, interval: string, renewsOn: string | null): { label: string; value: string; note: string } {
  const u = per(interval)
  if (agreed.first_period) {
    return {
      label: 'Price',
      value: `${formatEuroCents(agreed.first.price)} the first ${u}`,
      note: `${formatEuroCents(agreed.first.business_price)} without VAT. It renews at ${formatEuroCents(agreed.renewal.price)} a ${u}${renewsOn ? ` on ${renewsOn}` : ''}.`,
    }
  }
  return {
    label: 'Price',
    value: `${formatEuroCents(agreed.renewal.price)} a ${u}`,
    note: `${formatEuroCents(agreed.renewal.business_price)} without VAT`,
  }
}

/**
 * At a site limit that comes from the team's agreed offer (ruling D16, 03-12-2026): a list plan has fewer sites,
 * so the remedy is Ciphera, not an upgrade. The notice under the new-site page's title, and the pop-up when it sends the
 * person home (the server's refusal reads as the pop-up).
 */
export const AGREED_LIMIT_NOTICE = 'Agreed limit reached. Contact Ciphera to add more sites.'
export const agreedLimitToast = (limit: number) => `Agreed limit reached (${formatCount(limit)} sites). Contact Ciphera to add more sites.`

/**
 * On the plan-change page, for a team paying an agreed price (ruling D17, 03-12-2026): a change it makes moves
 * it to the price list, whether it applies now or at the renewal. The site clause only when its offer gave it its own
 * site limit, with the new plan's.
 */
export function agreedPriceEndsLine(agreed: AgreedPrice, newPlanSites: number | null): string {
  const sites = typeof agreed.site_limit === 'number' && newPlanSites !== null ? `, with its own ${formatCount(newPlanSites)} sites` : ''
  return `The price agreed with Ciphera ends when this change applies. The new plan is at its list price${sites}.`
}

/** Back from Mollie after accepting an offer (the checkout's return_to "billing"). */
export const OFFER_RETURN_WORDS = {
  confirmed: 'Payment confirmed',
  cancelled: 'Nothing was charged, and the offer is still open.',
  notConfirmed: "Your payment isn't confirmed yet. Reload this page in a minute to check again.",
  couldntCheck: "Couldn't check your payment. Reload this page to check again.",
} as const
