import type { OpenAmount, PayNowResult, SubscriptionDetails } from '@/lib/api/billing'
import { ApiError } from '@/lib/api/client'
import { formatMoneyCents } from '@/lib/utils/money'
import { utcDay } from './planState'

/**
 * "Pay now" on Billing (rulings R164, R231, R232): a past-due team's owner pays the open amount from the payment method
 * row, right before "Update payment method", and the past-due line says what is ahead. Kept apart from the drawing like
 * planState.ts, and pure: the page passes `now` in.
 */

/** The beta (pulse-backend's internal/features/betas.json, "Pay now"). Off, the page is exactly as it was before it. */
export const PAY_NOW_FLAG = 'billing-pay-now'

/**
 * R231's words, verbatim: the past-due line for the owner in each state, the button, and the line just after a declined
 * Pay now. Dates are written as the rest of the page writes them ("8 Dec"), amounts as "€15.00". The status word
 * before them stays "Past due" in every state.
 */
export const PAY_NOW_WORDS = {
  noTryAhead: (failedOn: string, movesOn: string) =>
    `Your payment on ${failedOn} failed. Pay now to keep your plan. Without a payment, the team moves to the free plan on ${movesOn}.`,
  tryAhead: (failedOn: string, nextTry: string) =>
    `Your payment on ${failedOn} failed. Pulse tries again on ${nextTry}, or you can pay now.`,
  processing: (amount: string) => `A payment of ${amount} is being processed.`,
  button: (amount: string) => `Pay ${amount} now`,
  declined: 'Your card was declined. Paying with another card opens next.',
} as const

/**
 * R231's no-try-ahead line for somebody alone, who is billed as themselves and never addressed as a team (PULSE-59):
 * "the team moves" becomes "you move", as the cancelling line words it. Not in R231 itself: it waits for its ruling
 * with the words below.
 */
export const noTryAheadAlone = (failedOn: string, movesOn: string) =>
  `Your payment on ${failedOn} failed. Pay now to keep your plan. Without a payment, you move to the free plan on ${movesOn}.`

/*
 * Words not ruled yet. Each is one constant holding a placeholder until its words are ruled; nothing ships with one.
 */

/** The line after a Pay now refused because Mollie still retries the failed direct debit itself (409 mollie_retrying):
 *  paying now could pay twice, so the button stays off. */
export const MOLLIE_RETRYING_LINE = 'PENDING OWNER WORDS (mollie_retrying)'

/** The processing line when the open amount is not known yet (the read's open_amount is null while a payment of it is
 *  at Mollie): R231's sentence has no amount to name. */
export const PROCESSING_AMOUNT_UNKNOWN_LINE = 'PENDING OWNER WORDS (processing, amount unknown)'

/** A Pay now the server refused before anything was charged: a 400, 401, 403, 404 (the beta closed meanwhile), 429,
 *  500, or 502 mollie_unavailable. */
export const PAY_NOW_NOT_STARTED = 'PENDING OWNER WORDS (pay now not started)'

/** A Pay now whose outcome the page cannot know: no answer at all (a dropped connection, the client's timeout), a 502
 *  mollie_unclear (Mollie may have created the payment), or a gateway's 502, 503 or 504. The payment may be on its way,
 *  so the page reads the plan again and says to check before trying again. */
export const PAY_NOW_UNCONFIRMED = 'PENDING OWNER WORDS (pay now unconfirmed)'

/** How long the declined line shows before Mollie's page replaces it, so it can be read. */
export const DECLINED_PAUSE_MS = 2_000

/**
 * The open amount as the page writes amounts ("€15.00"), or null when there is none to name: unknown (null), not a
 * positive amount, or a currency the formatter does not know.
 */
export function openAmountWords(open: OpenAmount | null | undefined): string | null {
  if (!open || typeof open.amount_cents !== 'number' || !Number.isFinite(open.amount_cents) || open.amount_cents <= 0) return null
  if (typeof open.currency !== 'string' || open.currency === '') return null
  try {
    return formatMoneyCents(open.amount_cents, open.currency)
  } catch {
    // Intl refuses a code that is not a currency.
    return null
  }
}

/** What the page itself learned from a Pay now and keeps until it is left: declined (Mollie's page opens next), or
 *  refused because Mollie still retries the renewal itself. */
export type PayNowNotice = 'declined' | 'mollie_retrying'

export interface PayNowView {
  /** The words after "Past due · ", or null to keep the page's own past-due line (planState.ts). */
  line: string | null
  /** "Pay €15.00 now", right before Update payment method; null for none. */
  button: { label: string; disabled: boolean } | null
}

/** The page as it was before Pay now: its own past-due line and no button. */
export const KEEP_PAGE: PayNowView = { line: null, button: null }

/**
 * The owner's past-due line and the Pay button, for a past-due team with the beta on (the page asks only then). In
 * order: just declined (the declined words, the button off while Mollie's page opens); a payment of the open amount at
 * Mollie (the processing words, no button); Pay now not offered by the server (the page's own line, no button: R231's
 * lines both ask to pay now); refused because Mollie still retries (its words, the button off); a try ahead; none ahead.
 * A fact a line needs and the read lacks keeps the page's own line, so no line names a date or an amount it does not
 * have.
 */
export function payNowView(
  sub: SubscriptionDetails,
  { now, alone, notice, paying }: { now: Date; alone: boolean; notice: PayNowNotice | null; paying: boolean },
): PayNowView {
  const amount = openAmountWords(sub.open_amount)
  const button = (disabled: boolean) => (amount ? { label: PAY_NOW_WORDS.button(amount), disabled } : null)

  if (notice === 'declined') return { line: PAY_NOW_WORDS.declined, button: button(true) }
  if (sub.payment_processing === true) {
    return { line: amount ? PAY_NOW_WORDS.processing(amount) : PROCESSING_AMOUNT_UNKNOWN_LINE, button: null }
  }
  if (sub.pay_now_available !== true || !amount) return KEEP_PAGE
  if (notice === 'mollie_retrying') return { line: MOLLIE_RETRYING_LINE, button: button(true) }

  const failedOn = utcDay(sub.payment_failed_at, now)
  if (!failedOn) return KEEP_PAGE
  const nextTry = utcDay(sub.next_try_at, now)
  if (nextTry) return { line: PAY_NOW_WORDS.tryAhead(failedOn, nextTry), button: button(paying) }
  const movesOn = utcDay(sub.dunning_ends_at, now)
  if (!movesOn) return KEEP_PAGE
  return {
    line: alone ? noTryAheadAlone(failedOn, movesOn) : PAY_NOW_WORDS.noTryAhead(failedOn, movesOn),
    button: button(paying),
  }
}

/** What the page does once a Pay now is answered. */
export type PayNowStep =
  /** Read the plan again: paid (the plan is restored), processing (the processing line shows), or refused with
   *  nothing charged. */
  | { kind: 'reread' }
  /** Go to Mollie's checkout, as Update payment method does; after a decline, with the declined words first. */
  | { kind: 'leave'; url: string; declined: boolean }
  /** Refused because Mollie still retries the renewal itself. */
  | { kind: 'notice'; notice: 'mollie_retrying' }
  /** Say so, then read the plan again. */
  | { kind: 'error'; words: string }

/** Mollie's checkout address, when the answer carries one the page may send the browser to (https only). */
function checkoutAddress(url: unknown): string | null {
  if (typeof url !== 'string' || url === '') return null
  try {
    return new URL(url).protocol === 'https:' ? url : null
  } catch {
    return null
  }
}

/** A 200 from POST /api/billing/pay-now. An answer this page does not know reads the plan again. */
export function afterPayNow(result: PayNowResult | null | undefined): PayNowStep {
  if (result?.state === 'failed' || result?.state === 'checkout') {
    const url = checkoutAddress(result.checkout_url)
    // A declined payment with no checkout (it could not be opened): the plan is read again.
    return url ? { kind: 'leave', url, declined: result.state === 'failed' } : { kind: 'reread' }
  }
  return { kind: 'reread' }
}

/**
 * Anything but a 200. A 409 charged nothing: the plan is read again, and only mollie_retrying is said. A gateway's or
 * Mollie's unclear answer and no answer at all may hide a payment on its way; anything else charged nothing.
 */
export function afterPayNowError(err: unknown): PayNowStep {
  if (!(err instanceof ApiError)) return { kind: 'error', words: PAY_NOW_UNCONFIRMED }
  const code = typeof err.data?.code === 'string' ? err.data.code : null
  if (err.status === 409) return code === 'mollie_retrying' ? { kind: 'notice', notice: 'mollie_retrying' } : { kind: 'reread' }
  if (err.status === 0) return { kind: 'error', words: PAY_NOW_UNCONFIRMED }
  if (err.status >= 502 && err.status <= 504 && code !== 'mollie_unavailable') return { kind: 'error', words: PAY_NOW_UNCONFIRMED }
  return { kind: 'error', words: PAY_NOW_NOT_STARTED }
}
