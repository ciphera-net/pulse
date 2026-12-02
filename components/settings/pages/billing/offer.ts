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

/** A3: the line under the plan while an offer is open. Somebody alone is addressed as themselves (PULSE-59). */
export function offerLine(offer: BillingOffer, now: Date, alone: boolean): string {
  const u = per(offer.billing_interval)
  const until = calendarDay(offer.accept_by, now)
  return (
    `Ciphera offers ${alone ? 'you' : 'this team'} ${formatPlanName(offer.plan_id)} with ${formatCount(offer.event_limit)} events a month, ` +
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

/** Back from Mollie after accepting an offer (the checkout's return_to "billing"). */
export const OFFER_RETURN_WORDS = {
  confirmed: 'Payment confirmed',
  cancelled: 'Nothing was charged, and the offer is still open.',
  notConfirmed: "Your payment isn't confirmed yet. Reload this page in a minute to check again.",
  couldntCheck: "Couldn't check your payment. Reload this page to check again.",
} as const
