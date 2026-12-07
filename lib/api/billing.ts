import apiRequest, { type SendOptions } from './client'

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
  billing_email?: string | null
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
}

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

/** An open offer made to this team (GET /api/billing/offer): a plan, size and interval at a first-period price and a
 *  renewal price, accepted at checkout until `accept_by` (a calendar date, "YYYY-MM-DD", inclusive). */
export interface BillingOffer {
  id: string
  plan_id: string
  event_limit: number
  billing_interval: 'month' | 'year'
  first: CatalogPrice
  renewal: CatalogPrice
  list: CatalogPrice | null
  /** The site limit the team gets with this offer; null keeps the plan's. Absent from an older server. */
  site_limit?: number | null
  accept_by: string
  status: string
  expired: boolean
  created_at: string
}

/** The team's open offer, or null when it has none (or its last day to accept has passed). */
export async function getBillingOffer(): Promise<BillingOffer | null> {
  const res = await apiRequest<{ offer: BillingOffer | null }>('/api/billing/offer')
  return res.offer ?? null
}

export async function getSubscription(): Promise<SubscriptionDetails> {
  return apiRequest<SubscriptionDetails>('/api/billing/subscription')
}

export async function updatePaymentMethod(paymentMethod?: string): Promise<{ url: string }> {
  return apiRequest<{ url: string }>('/api/billing/update-payment-method', {
    method: 'POST',
    body: JSON.stringify({ method: paymentMethod || 'creditcard' }),
  })
}

/**
 * What became of the payment method update the team started last, as the server knows it: `updated` once the webhook
 * stored the new method, `pending` while Mollie or the webhook has not finished, `failed` when Mollie failed, expired
 * or cancelled the payment, `none` when no update is recorded. Asked on the return from Mollie, which sends every
 * outcome but an explicit cancel back to the same address.
 */
export type PaymentMethodUpdateState = 'updated' | 'pending' | 'failed' | 'none'

export async function getPaymentMethodUpdate(): Promise<{ state: PaymentMethodUpdateState }> {
  return apiRequest<{ state: PaymentMethodUpdateState }>('/api/billing/payment-method-update')
}

export interface CancelSubscriptionParams {
  /** If true (default), cancel at end of billing period; if false, cancel immediately. */
  at_period_end?: boolean
}

export async function cancelSubscription(params?: CancelSubscriptionParams, send: SendOptions = {}): Promise<{ ok: boolean; at_period_end: boolean }> {
  return apiRequest<{ ok: boolean; at_period_end: boolean }>('/api/billing/cancel', {
    method: 'POST',
    body: JSON.stringify({ at_period_end: params?.at_period_end ?? true }),
    keepalive: send.keepalive,
  })
}

/** Clears cancel_at_period_end so the subscription continues past the current period. */
export async function resumeSubscription(): Promise<{ ok: boolean; requires_checkout?: boolean }> {
  return apiRequest<{ ok: boolean; requires_checkout?: boolean }>('/api/billing/resume', {
    method: 'POST',
  })
}

export interface ChangePlanParams {
  plan_id: string
  interval: string
  limit: number
}


export interface ChangePlanResult {
  ok: boolean
  /**
   * True when the plan change is contingent on an async payment confirmation
   * (grant-after-payment upgrades). The entitlement is NOT applied yet — it
   * lands when the payment webhook confirms. UI must not imply it took effect.
   */
  pending?: boolean
}

export async function changePlan(params: ChangePlanParams): Promise<ChangePlanResult> {
  return apiRequest<ChangePlanResult>('/api/billing/change-plan', {
    method: 'POST',
    body: JSON.stringify(params),
  })
}

export interface PlanChangeEstimate {
  direction: 'upgrade' | 'downgrade'
  currency: string
  remaining_days?: number
  total_days?: number
  current_plan_label?: string
  // Downgrade fields
  refund_amount?: number
  current_plan_end?: string
  new_plan_start?: string
  new_plan_cost?: number
  new_plan_interval?: string
  // Upgrade fields
  charge_amount?: number
  effective?: string
  next_renewal?: string
  credits_applied?: number
}

export async function estimatePlanChange(params: ChangePlanParams): Promise<PlanChangeEstimate> {
  return apiRequest<PlanChangeEstimate>('/api/billing/estimate-change', {
    method: 'POST',
    body: JSON.stringify(params),
  })
}

export interface CreateCheckoutParams {
  plan_id: string
  interval: string
  limit: number
  country: string
  vat_id?: string
  method?: string
  /** Being removed (R138: invoices go to the team owner's own email). The setup's plan sheet sends none; /switch still
   *  sends its field until that field leaves too (Pulse/docs/plans/07-12-2026-billing-email-removal-plan.md, step 3). */
  billing_email?: string
  business_name: string
  address: string
  city: string
  postal_code: string
  /** Which surface started this checkout — the server maps it to Mollie's
   *  redirect/cancel URLs (a closed enum server-side, never a URL). Absent
   *  means the onboarding wizard, the historical default. "billing" returns to
   *  Settings → Billing, where an offer is accepted. */
  return_to?: 'setup' | 'switch' | 'billing'
  /** Accepts an open offer made to this team: the first payment charges its first price. plan_id, interval and limit
   *  must be the offer's. */
  offer_id?: string
}

export async function createCheckoutSession(params: CreateCheckoutParams): Promise<{ url: string }> {
  return apiRequest<{ url: string }>('/api/billing/checkout', {
    method: 'POST',
    body: JSON.stringify(params),
  })
}

export interface Invoice {
  id: string
  invoice_number: string | null
  amount_cents: number
  vat_cents: number
  total_cents: number
  currency: string
  description: string
  status: string
  document_type?: string
  created_at: string
}

export async function getInvoices(): Promise<Invoice[]> {
  const res = await apiRequest<{ invoices: Invoice[] }>('/api/billing/invoices')
  return res.invoices ?? []
}

/**
 * Download one invoice as a PDF.
 *
 * 🔴 THIS RETURNED 401 FOR NINE DAYS (05-09 → 14-09-2026). It was written in
 * April as a hand-rolled `fetch(url, { credentials: 'include' })`, which was
 * authenticated then. Per-app sessions (S3) moved the credential to an in-memory
 * access token sent as a Bearer and made Pulse's cookies host-only on the app's
 * own origin, so the cookie this relied on stopped reaching the API — and
 * because the call bypassed `apiRequest`, it never picked up the Bearer that
 * every other billing call gets. `getInvoices()` above kept working, which is
 * why the list rendered fine above a button that always failed.
 *
 * ⚠️ It also had a redirect fallback — `window.open(url)` on an opaque redirect
 * — that could not have worked either: a top-level navigation carries no Bearer,
 * so it 401'd too. The endpoint no longer redirects (it streams the bytes,
 * because the invoices bucket has no CORS policy and a cross-origin fetch could
 * not read a presigned URL anyway), so there is nothing left to fall back to.
 *
 * The filename comes from the server, which is the only side that knows the
 * invoice number.
 */
export async function downloadInvoicePDF(invoiceId: string): Promise<void> {
  const { apiRequestBlob } = await import('./client')
  const { blob, filename } = await apiRequestBlob(`/api/billing/invoices/${invoiceId}/pdf`)

  const blobUrl = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = blobUrl
  a.download = filename ?? 'invoice.pdf'
  a.click()
  URL.revokeObjectURL(blobUrl)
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

export interface CalculateVATParams {
  plan_id: string
  interval: string
  limit: number
  country: string
  vat_id?: string
  /** Prices the estimate at an open offer made to this team (its first price), as its checkout charges it. */
  offer_id?: string
}

export async function calculateVAT(params: CalculateVATParams, signal?: AbortSignal): Promise<VATResult> {
  return apiRequest<VATResult>('/api/billing/calculate-vat', {
    method: 'POST',
    body: JSON.stringify(params),
    signal,
  })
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

export async function getCatalog(): Promise<PriceCatalog> {
  return apiRequest<PriceCatalog>('/api/billing/catalog')
}

export async function updateBillingSettings(params: {
  billing_email?: string
  business_name?: string
  country?: string
  vat_id?: string
  address?: string
  city?: string
  postal_code?: string
}): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>('/api/billing/settings', {
    method: 'PATCH',
    body: JSON.stringify(params),
  })
}
