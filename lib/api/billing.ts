import apiRequest, { type SendOptions } from './client'
import type { SubscriptionDetails, CatalogPrice, OpenAmount, PayNowResult, PriceCatalog, VATResult } from './billing-types'
// * The subscription's and the price catalog's shapes live in ./billing-types, which every edition compiles: the readers
// * of a team's plan run in the Community Edition too, where a team has none (lib/swr/dashboard-cloud.ts).
export type {
  TaxID,
  SubscriptionStatus,
  SubscriptionDetails,
  AgreedPrice,
  CatalogPrice,
  CatalogTier,
  PriceCatalog,
  VATResult,
  OpenAmount,
  PayNowResult,
  PayNowRefusalCode,
  PayNowErrorCode,
} from './billing-types'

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

/**
 * What an `updated` checkout did, as the server recorded it: a plain change of the payment method, the open amount
 * paid and the plan restored, or the open amount paid with nothing restored. A server older than this build sends none.
 */
export type PaymentMethodUpdateOutcome = 'method_updated' | 'plan_restored' | 'paid_not_restored'

export interface PaymentMethodUpdateStatus {
  state: PaymentMethodUpdateState
  outcome?: PaymentMethodUpdateOutcome
}

export async function getPaymentMethodUpdate(): Promise<PaymentMethodUpdateStatus> {
  return apiRequest<PaymentMethodUpdateStatus>('/api/billing/payment-method-update')
}

/**
 * "Pay now": pays a past-due team's open amount with its saved payment method, or answers with
 * Mollie's checkout for it. `amount` is the open amount the page shows (the Billing read's `open_amount`), sent as it
 * came: the server charges nothing unless Mollie states the same amount now. A 409 (nothing charged), 400, 403, 500 or
 * 502 throws an ApiError carrying the answer's `code`; the server waits up to 8 s for a card to settle, within the
 * client's 30 s for a write.
 */
export async function payNow(amount: OpenAmount): Promise<PayNowResult> {
  return apiRequest<PayNowResult>('/api/billing/pay-now', {
    method: 'POST',
    body: JSON.stringify({ amount_cents: amount.amount_cents, currency: amount.currency }),
  })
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

export async function getCatalog(): Promise<PriceCatalog> {
  return apiRequest<PriceCatalog>('/api/billing/catalog')
}

export async function updateBillingSettings(params: {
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
