// The words a team on a custom deal reads, verbatim as ruled (D15 to D17, 03-12-2026; plan
// Pulse/docs/plans/02-12-2026-discounts-and-custom-quotes-plan.md §6b): the offer line with its sites, the message at a
// limit agreed in an offer, and what a plan change does to an agreed price.
import { describe, it, expect } from 'vitest'
import type { AgreedPrice, BillingOffer } from '@/lib/api/billing'
import { AGREED_LIMIT_NOTICE, agreedLimitToast, agreedPriceEndsLine, offerLine } from '../offer'

const NOW = new Date('2026-12-03T09:00:00Z')
const price = (cents: number) => ({ price: cents, business_price: Math.round(cents / 1.21) })
const OFFER: BillingOffer = {
  id: 'offer-custom',
  plan_id: 'business',
  event_limit: 20_000_000,
  billing_interval: 'year',
  first: price(300000),
  renewal: price(360000),
  list: null,
  accept_by: '2026-12-31',
  status: 'open',
  expired: false,
  created_at: '2026-12-03T08:00:00Z',
}
const AGREED: AgreedPrice = { offer_id: OFFER.id, first: OFFER.first, renewal: OFFER.renewal, list: null, first_period: false }

describe('the words of a custom deal', () => {
  it('D15: an offer with its own site limit names the sites in the size; without one, the line is as before', () => {
    expect(offerLine({ ...OFFER, site_limit: 60 }, NOW, false)).toBe(
      'Ciphera offers this team Business with 20,000,000 events a month and 60 sites, at €3,000.00 for the first year and €3,600.00 a year after that. You can accept it until 31 Dec.',
    )
    expect(offerLine({ ...OFFER, site_limit: null }, NOW, false)).toBe(
      'Ciphera offers this team Business with 20,000,000 events a month, at €3,000.00 for the first year and €3,600.00 a year after that. You can accept it until 31 Dec.',
    )
  })

  it('D16: at a limit agreed in an offer, the remedy is Ciphera', () => {
    expect(AGREED_LIMIT_NOTICE).toBe('Agreed limit reached. Contact Ciphera to add more sites.')
    expect(agreedLimitToast(60)).toBe('Agreed limit reached (60 sites). Contact Ciphera to add more sites.')
  })

  it("D17: a plan change ends the agreed price; the site clause only when the offer gave its own sites", () => {
    expect(agreedPriceEndsLine({ ...AGREED, site_limit: 60 }, 25)).toBe(
      'The price agreed with Ciphera ends when this change applies. The new plan is at its list price, with its own 25 sites.',
    )
    expect(agreedPriceEndsLine({ ...AGREED, site_limit: null }, 25)).toBe(
      'The price agreed with Ciphera ends when this change applies. The new plan is at its list price.',
    )
    // An older server sends no site_limit: no site clause rather than a guess.
    expect(agreedPriceEndsLine(AGREED, 25)).toBe('The price agreed with Ciphera ends when this change applies. The new plan is at its list price.')
  })
})
