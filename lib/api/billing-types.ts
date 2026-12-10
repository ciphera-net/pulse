// * The shapes of a team's subscription and of the price catalog (the wire types of /api/billing/subscription and
// * /api/billing/catalog), apart from the calls in ./billing: every edition compiles these, because the plan's readers
// * (lib/plans, the dashboard's site cap, Privacy's retention line) run in the Community Edition too, where a team has
// * no subscription at all and Cloud's billing calls are left out (scripts/community-edition.mjs, LEFT_OUT).

export interface TaxID {
  type: string
  value: string
  country?: string
}

/**
 * Subscription lifecycle status. `''` means never subscribed (free/Personal tier).
 * Mirrors the backend state machine (`internal/billing/state.go`).
 */
export type SubscriptionStatus = 'active' | 'trialing' | 'past_due' | 'canceled' | ''

export interface SubscriptionDetails {
  plan_id: string
  subscription_status: SubscriptionStatus
  /** The calendar date Mollie will next charge, "YYYY-MM-DD", or null when there
   *  is no scheduled charge (a grant, the free tier, a cancelled subscription).
   *
   *  A DATE STRING, never an instant. It replaced current_period_end on 15-08-2026:
   *  that field was a timestamp carrying the checkout's time-of-day, which rendered
   *  as a different day for viewers in different timezones — the billing page showed
   *  "RENEWS Sun, 16/08/2026" for a charge Mollie took on the 15th. A value with no
   *  time-of-day cannot render on the wrong day, so pass it to
   *  formatCalendarDateFull and NEVER to `new Date(...)`.
   *
   *  Optional because a backend older than 15-08-2026 does not send it; absence is
   *  "unknown", to be rendered as an explicit absent state. */
  next_charge_on?: string | null
  /** The calendar date a MANUAL GRANT ends, "YYYY-MM-DD", or null when the org is
   *  not on a grant (every paying subscription, the free tier) or the grant is
   *  perpetual.
   *
   *  A DIFFERENT FACT from next_charge_on, and deliberately a different field
   *  (backend migration 142). Until then the admin grant path wrote a grant's end
   *  date into next_charge_on — the column that means "Mollie will charge here" —
   *  so a granted org's page announced a renewal for a date on which no money would
   *  move. Same rendering rule: pass it to formatCalendarDateFull, NEVER to
   *  `new Date(...)`. */
  grant_expires_on?: string | null
  billing_interval: string
  pageview_limit: number
  has_payment_method: boolean
  /** True when subscription is set to cancel at the end of the current period. */
  cancel_at_period_end?: boolean
  /** ISO timestamp at which a scheduled cancellation takes effect (present when cancel_at_period_end). */
  cancel_effective_at?: string
  /** Number of sites for the org (billing usage). Present when backend supports usage API. */
  sites_count?: number
  /** How many sites the team may have: its plan's, or an accepted offer's own while it pays at it (0: no cap). The
   *  number the server enforces when a site is added (pulse-backend teamSiteLimit); absent from an older server. */
  site_limit?: number
  /** When the payment of the team's open checkout failed, expired or was cancelled at Mollie (pulse-backend migration
   *  299); null when there is none, and absent from an older server. The next checkout clears it, so a value is the
   *  latest checkout's: the page a person returns to after paying says the payment didn't go through from it, at once. */
  checkout_failed_at?: string | null
  /** Pageviews in the current metering window. Sent for EVERY org, including
   *  free-tier ones and orgs with no billing row — it used to be hardcoded to 0
   *  for those, which made the over-cap banner unreachable for exactly the
   *  population most likely to hit a cap. */
  pageview_usage?: number
  /** The runaway backstop: 2x pageview_limit. Crossing pageview_limit costs money
   *  and nothing else — data keeps being collected. Only crossing THIS stops
   *  ingestion. Optional because a backend older than 15-08-2026 does not send it;
   *  treat its absence as "unknown", never as 0 (0 would read as "already over"). */
  pageview_hard_ceiling?: number
  /** The same three numbers under the names that say what they count since 07-11-2026: every event, not only
   *  pageviews. Read these first and fall back to pageview_* (a backend from before sends only those). */
  event_limit?: number
  event_usage?: number
  event_hard_ceiling?: number
  /** Business name from billing (optional). */
  business_name?: string
  /** Tax ID collected on the billing customer (VAT, EIN, etc.). */
  tax_id?: TaxID | null
  /** Account credit balance in cents (from proration credits, etc.). */
  credit_balance?: number
  billing_address?: string
  billing_city?: string
  billing_postal_code?: string
  /** Billing country, ISO-3166 alpha-2.
   *
   *  🔑 Sent unconditionally since 08-09-2026. It used to be reachable only
   *  inside `tax_id`, which is null for an org with no VAT number — so for most
   *  customers the country was invisible to the client, and it is the field at
   *  the top of the checkout form. */
  billing_country?: string
  pending_plan_id?: string
  pending_limit?: number
  pending_interval?: string
  /** When the pending change applies, by the server's own rule (the current plan priced as the change was: at an agreed
   *  price when the team pays one). Absent when it cannot say, or from an older server. */
  pending_change_timing?: 'payment' | 'renewal'
  payment_failed_at?: string
  /** The price agreed with this team, when its subscription was created by accepting an offer: what its first period
   *  cost and what each renewal costs. Absent at the price list. */
  agreed_price?: AgreedPrice | null
  /*
   * "Pay now" (beta `billing-pay-now`, pulse-backend migration 321). Sent for a PAST-DUE team only, read from its
   * billing row and never from Mollie; absent for every other team and from an older server. The failure's own date is
   * payment_failed_at above.
   */
  /** What the failed renewal tried to take, VAT included: the amount "Pay {amount} now" pays. Null while the server
   *  does not know it yet (its billing pass fills it within the hour for a team that was past due before it stored
   *  one). */
  open_amount?: OpenAmount | null
  /** When Pulse next tries the failed renewal again (RFC 3339); absent while no try is ahead. */
  next_try_at?: string
  /** When the team moves to the free plan without a payment (RFC 3339): day 14 after the failure. */
  dunning_ends_at?: string
  /** True while a payment of the open amount is at Mollie (a Pay now's or one of Pulse's tries): a direct debit takes
   *  days. */
  payment_processing?: boolean
  /** True when the team's owner may press "Pay {amount} now", as far as the billing row tells. The route checks it all
   *  again when it is pressed, and asks Mollie what the row cannot tell. */
  pay_now_available?: boolean
}

/** An amount in cents, VAT included, with its currency: the Billing read's open_amount, and the body of a Pay now. */
export interface OpenAmount {
  amount_cents: number
  currency: string
}

/**
 * POST /api/billing/pay-now's 200: what came of the payment. `paid`: the plan is restored. `processing`: charged and
 * not settled yet (a direct debit). `failed`: the saved payment method was declined, and Mollie's checkout for the open
 * amount opens at `checkout_url` (absent when it could not be opened). `checkout`: there is no saved payment method
 * that can be charged, so the checkout opens at once. Refusals and errors are not 200s: see PayNowRefusalCode.
 */
export type PayNowResult =
  | { state: 'paid' }
  | { state: 'processing' }
  | { state: 'failed'; checkout_url?: string }
  | { state: 'checkout'; checkout_url: string }

/**
 * The `code` of a Pay now's 409, when nothing was charged: not past due, cancelling, no open amount, a payment of the
 * open amount already at Mollie, a different open amount (the answer carries the current `open_amount`), or Mollie still
 * retrying the renewal itself. A 502 carries `mollie_unavailable` (nothing charged) or `mollie_unclear` (Mollie may have
 * created the payment).
 */
export type PayNowRefusalCode =
  | 'not_past_due'
  | 'cancelling'
  | 'no_open_amount'
  | 'payment_in_progress'
  | 'amount_changed'
  | 'mollie_retrying'

export type PayNowErrorCode = 'mollie_unavailable' | 'mollie_unclear'

/** An accepted offer's prices, in EUR cents (each with Belgian VAT and without, as the catalog carries them). */
export interface AgreedPrice {
  offer_id: string
  first: CatalogPrice
  renewal: CatalogPrice
  /** The price list's price when the offer was made; null for a custom offer (a size the list does not hold, or a site
   *  limit), whose renewal price stands in for one. */
  list: CatalogPrice | null
  /** The offer's own site limit while the team pays at it; null when it kept the plan's. Absent from an older server. */
  site_limit?: number | null
  /** True while the team's last payment is the one that accepted the offer, so it is in the period its first price
   *  paid for; false from the first renewal on. */
  first_period: boolean
}

/** One plan, limit and interval in the catalog, in EUR cents. `price` includes Belgian VAT (what EU consumers and
 *  Belgian businesses pay); `business_price` is without VAT (EU businesses outside Belgium with a VAT number, and
 *  buyers outside the EU). */
export interface CatalogPrice {
  price: number
  business_price: number
}

export interface CatalogTier {
  limit: number
  month: CatalogPrice
  year: CatalogPrice
}

/** GET /api/billing/catalog: every priced plan's tiers in ascending order of limit. The server owns every price,
 *  the yearly one included; nothing here multiplies. */
export interface PriceCatalog {
  currency: string
  vat_rate: number
  yearly_months: number
  plans: Record<string, CatalogTier[]>
}

export interface VATResult {
  base_amount: string
  vat_rate: number
  vat_amount: string
  total_amount: string
  vat_exempt: boolean
  vat_reason: string
  company_name?: string
  company_address?: string
  vat_error?: 'invalid' | 'service_unavailable'
}
