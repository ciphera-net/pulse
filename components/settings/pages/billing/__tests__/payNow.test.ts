// Pay now on Billing (beta billing-pay-now; R164, R231, R232): the line and the button for each state, and what the
// page does with each answer. Pure: `now` is passed in, nothing is requested.
import { describe, it, expect } from 'vitest'
import type { SubscriptionDetails } from '@/lib/api/billing'
import { ApiError } from '@/lib/api/client'
import {
  afterPayNow,
  afterPayNowError,
  KEEP_PAGE,
  MOLLIE_RETRYING_LINE,
  PAY_NOW_NOT_STARTED,
  PAY_NOW_UNCONFIRMED,
  PAY_NOW_WORDS,
  PROCESSING_AMOUNT_UNKNOWN_LINE,
  openAmountWords,
  payNowView,
  type PayNowNotice,
} from '../payNow'

const NOW = new Date('2026-12-09T03:00:00Z')

// A team whose renewal was declined on 8 Dec (04:35 UTC), €15.00 open, day 14 on 22 Dec: the board's case.
const pastDue: SubscriptionDetails = {
  plan_id: 'business',
  subscription_status: 'past_due',
  billing_interval: 'month',
  next_charge_on: null,
  pageview_limit: 50000,
  has_payment_method: true,
  payment_failed_at: '2026-12-08T04:35:28Z',
  open_amount: { amount_cents: 1500, currency: 'EUR' },
  dunning_ends_at: '2026-12-22T04:35:28Z',
  payment_processing: false,
  pay_now_available: true,
}

const view = (
  sub: SubscriptionDetails,
  { alone = false, notice = null, paying = false }: { alone?: boolean; notice?: PayNowNotice | null; paying?: boolean } = {},
) => payNowView(sub, { now: NOW, alone, notice, paying })

describe("R231's words, verbatim", () => {
  it('fill to its sentences', () => {
    expect(PAY_NOW_WORDS.noTryAhead('8 Dec', '22 Dec')).toBe(
      'Your payment on 8 Dec failed. Pay now to keep your plan. Without a payment, the team moves to the free plan on 22 Dec.',
    )
    expect(PAY_NOW_WORDS.tryAhead('8 Dec', '10 Dec')).toBe('Your payment on 8 Dec failed. Pulse tries again on 10 Dec, or you can pay now.')
    expect(PAY_NOW_WORDS.processing('€15.00')).toBe('A payment of €15.00 is being processed.')
    expect(PAY_NOW_WORDS.button('€15.00')).toBe('Pay €15.00 now')
    expect(PAY_NOW_WORDS.declined).toBe('Your card was declined. Paying with another card opens next.')
  })

  it('every word still waiting for a ruling says so, and cannot pass for a sentence', () => {
    for (const pending of [MOLLIE_RETRYING_LINE, PROCESSING_AMOUNT_UNKNOWN_LINE, PAY_NOW_NOT_STARTED, PAY_NOW_UNCONFIRMED]) {
      expect(pending).toMatch(/^PENDING OWNER WORDS \(.+\)$/)
    }
    expect(MOLLIE_RETRYING_LINE).toBe('PENDING OWNER WORDS (mollie_retrying)')
  })
})

describe('openAmountWords', () => {
  it('writes the open amount as the page writes amounts', () => {
    expect(openAmountWords({ amount_cents: 1500, currency: 'EUR' })).toBe('€15.00')
    expect(openAmountWords({ amount_cents: 2783, currency: 'EUR' })).toBe('€27.83')
    expect(openAmountWords({ amount_cents: 1234567, currency: 'EUR' })).toBe('€12,345.67')
  })

  it('names nothing it cannot state: unknown, not positive, or in no currency Intl knows', () => {
    expect(openAmountWords(null)).toBeNull()
    expect(openAmountWords(undefined)).toBeNull()
    expect(openAmountWords({ amount_cents: 0, currency: 'EUR' })).toBeNull()
    expect(openAmountWords({ amount_cents: -1500, currency: 'EUR' })).toBeNull()
    expect(openAmountWords({ amount_cents: Number.NaN, currency: 'EUR' })).toBeNull()
    expect(openAmountWords({ amount_cents: 1500, currency: '' })).toBeNull()
    expect(openAmountWords({ amount_cents: 1500, currency: 'not a currency' })).toBeNull()
  })
})

describe('payNowView: the line and the button', () => {
  it('no try ahead (the board case): R231 line with the day of the move, and the button', () => {
    expect(view(pastDue)).toEqual({
      line: 'Your payment on 8 Dec failed. Pay now to keep your plan. Without a payment, the team moves to the free plan on 22 Dec.',
      button: { label: 'Pay €15.00 now', disabled: false },
    })
  })

  it('somebody alone is never addressed as a team', () => {
    expect(view(pastDue, { alone: true }).line).toBe(
      'Your payment on 8 Dec failed. Pay now to keep your plan. Without a payment, you move to the free plan on 22 Dec.',
    )
  })

  it('a try ahead: R231 line with the next try, and the button', () => {
    expect(view({ ...pastDue, next_try_at: '2026-12-10T04:35:28Z' })).toEqual({
      line: 'Your payment on 8 Dec failed. Pulse tries again on 10 Dec, or you can pay now.',
      button: { label: 'Pay €15.00 now', disabled: false },
    })
  })

  it('days are the UTC days billing runs on, with the year once it is another year', () => {
    const late = { ...pastDue, payment_failed_at: '2026-12-28T23:30:00Z', next_try_at: '2027-01-01T23:30:00Z' }
    expect(view(late, {}).line).toBe('Your payment on 28 Dec failed. Pulse tries again on 1 Jan 2027, or you can pay now.')
  })

  it('a payment being processed: R231 line with the amount, and no button, whatever else the read says', () => {
    expect(view({ ...pastDue, payment_processing: true, pay_now_available: false })).toEqual({
      line: 'A payment of €15.00 is being processed.',
      button: null,
    })
    expect(view({ ...pastDue, payment_processing: true, next_try_at: '2026-12-10T04:35:28Z' }).button).toBeNull()
  })

  it('a payment being processed with no amount known: the pending words, never "A payment of null"', () => {
    expect(view({ ...pastDue, payment_processing: true, open_amount: null })).toEqual({
      line: PROCESSING_AMOUNT_UNKNOWN_LINE,
      button: null,
    })
  })

  it('just declined: the declined words and the button off while Mollie opens', () => {
    expect(view(pastDue, { notice: 'declined' })).toEqual({
      line: 'Your card was declined. Paying with another card opens next.',
      button: { label: 'Pay €15.00 now', disabled: true },
    })
  })

  it('refused because Mollie still retries: the pending words and the button off', () => {
    expect(view(pastDue, { notice: 'mollie_retrying' })).toEqual({
      line: MOLLIE_RETRYING_LINE,
      button: { label: 'Pay €15.00 now', disabled: true },
    })
  })

  it('while the press is being answered the button is off and the line stays', () => {
    expect(view(pastDue, { paying: true })).toEqual({
      line: PAY_NOW_WORDS.noTryAhead('8 Dec', '22 Dec'),
      button: { label: 'Pay €15.00 now', disabled: true },
    })
  })

  it('Pay now not offered, or its amount not known: the page keeps its own line and shows no button', () => {
    expect(view({ ...pastDue, pay_now_available: false })).toEqual(KEEP_PAGE)
    expect(view({ ...pastDue, pay_now_available: undefined })).toEqual(KEEP_PAGE)
    expect(view({ ...pastDue, open_amount: null })).toEqual(KEEP_PAGE)
    expect(view({ ...pastDue, open_amount: undefined })).toEqual(KEEP_PAGE)
    // A refusal the server no longer offers Pay now for is not shown as a disabled button either.
    expect(view({ ...pastDue, pay_now_available: false }, { notice: 'mollie_retrying' })).toEqual(KEEP_PAGE)
  })

  it('a fact a line needs and the read lacks keeps the page\'s own line', () => {
    expect(view({ ...pastDue, payment_failed_at: undefined })).toEqual(KEEP_PAGE)
    expect(view({ ...pastDue, payment_failed_at: 'not a date' })).toEqual(KEEP_PAGE)
    expect(view({ ...pastDue, dunning_ends_at: undefined })).toEqual(KEEP_PAGE)
    // An unreadable next try is no try ahead, and the line says when the team moves.
    expect(view({ ...pastDue, next_try_at: 'soon' }).line).toBe(PAY_NOW_WORDS.noTryAhead('8 Dec', '22 Dec'))
  })
})

describe('afterPayNow: a 200', () => {
  const MOLLIE = 'https://www.mollie.com/checkout/select-method/7UhSN1zuXS'

  it('paid and processing read the plan again', () => {
    expect(afterPayNow({ state: 'paid' })).toEqual({ kind: 'reread' })
    expect(afterPayNow({ state: 'processing' })).toEqual({ kind: 'reread' })
  })

  it('declined with a checkout: the declined words, then Mollie', () => {
    expect(afterPayNow({ state: 'failed', checkout_url: MOLLIE })).toEqual({ kind: 'leave', url: MOLLIE, declined: true })
  })

  it('declined with no checkout: the plan is read again', () => {
    expect(afterPayNow({ state: 'failed' })).toEqual({ kind: 'reread' })
    expect(afterPayNow({ state: 'failed', checkout_url: '' })).toEqual({ kind: 'reread' })
  })

  it('no saved payment method to charge: straight to Mollie, no words', () => {
    expect(afterPayNow({ state: 'checkout', checkout_url: MOLLIE })).toEqual({ kind: 'leave', url: MOLLIE, declined: false })
  })

  it('the browser is sent to an https address only', () => {
    expect(afterPayNow({ state: 'checkout', checkout_url: 'javascript:alert(1)' })).toEqual({ kind: 'reread' })
    expect(afterPayNow({ state: 'checkout', checkout_url: 'http://www.mollie.com/checkout' })).toEqual({ kind: 'reread' })
    expect(afterPayNow({ state: 'failed', checkout_url: 'not a url' })).toEqual({ kind: 'reread' })
  })

  it('an answer this page does not know reads the plan again', () => {
    expect(afterPayNow({ state: 'later' } as unknown as Parameters<typeof afterPayNow>[0])).toEqual({ kind: 'reread' })
    expect(afterPayNow(undefined)).toEqual({ kind: 'reread' })
  })
})

describe('afterPayNowError: anything else', () => {
  const refused = (code: string, extra: Record<string, unknown> = {}) => new ApiError('Conflict', 409, { error: 'x', code, ...extra })

  it('a 409 charged nothing: the plan is read again and nothing is said', () => {
    for (const code of ['payment_in_progress', 'not_past_due', 'cancelling', 'no_open_amount']) {
      expect(afterPayNowError(refused(code)), code).toEqual({ kind: 'reread' })
    }
    expect(afterPayNowError(refused('amount_changed', { open_amount: { amount_cents: 1900, currency: 'EUR' } }))).toEqual({ kind: 'reread' })
    expect(afterPayNowError(new ApiError('Conflict', 409, {}))).toEqual({ kind: 'reread' })
  })

  it('mollie_retrying is said on the line', () => {
    expect(afterPayNowError(refused('mollie_retrying'))).toEqual({ kind: 'notice', notice: 'mollie_retrying' })
  })

  it('refused before anything was charged: not started', () => {
    for (const status of [400, 401, 403, 404, 429, 500]) {
      expect(afterPayNowError(new ApiError('x', status, { error: 'x' })), String(status)).toEqual({ kind: 'error', words: PAY_NOW_NOT_STARTED })
    }
    expect(afterPayNowError(new ApiError('Bad gateway', 502, { error: 'x', code: 'mollie_unavailable' }))).toEqual({
      kind: 'error',
      words: PAY_NOW_NOT_STARTED,
    })
  })

  it('an outcome the page cannot know: unconfirmed', () => {
    expect(afterPayNowError(new ApiError('Bad gateway', 502, { error: 'x', code: 'mollie_unclear' }))).toEqual({
      kind: 'error',
      words: PAY_NOW_UNCONFIRMED,
    })
    expect(afterPayNowError(new ApiError('Network error', 0))).toEqual({ kind: 'error', words: PAY_NOW_UNCONFIRMED })
    for (const status of [502, 503, 504]) {
      expect(afterPayNowError(new ApiError('x', status, {})), String(status)).toEqual({ kind: 'error', words: PAY_NOW_UNCONFIRMED })
    }
    expect(afterPayNowError(new Error('Unexpected end of JSON input'))).toEqual({ kind: 'error', words: PAY_NOW_UNCONFIRMED })
  })
})
