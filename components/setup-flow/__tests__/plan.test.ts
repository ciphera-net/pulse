import { describe, expect, it } from 'vitest'
import type { PriceCatalog, SubscriptionDetails, VATResult } from '@/lib/api/billing'
import type { Site } from '@/lib/api/sites'
import {
  doneOnSheet,
  footPrice,
  hasFirstVisit,
  listPrice,
  longDay,
  newestSite,
  nextAfterPayment,
  nextStepPath,
  paysNow,
  periodWords,
  planSheetAt,
  planSheetFor,
  planSheetPath,
  setupAhead,
  sheetSiteId,
  switchPath,
  titleCase,
  type Estimate,
} from '../plan'

// The plan step's and the payment return's rules (R129 to R132; Pulse/docs/plans/07-12-2026-plan-done-invitations-round.md).

const CATALOG: PriceCatalog = {
  currency: 'EUR',
  vat_rate: 21,
  yearly_months: 10,
  plans: {
    business: [
      { limit: 10000, month: { price: 900, business_price: 744 }, year: { price: 9000, business_price: 7438 } },
      { limit: 100000, month: { price: 1900, business_price: 1570 }, year: { price: 19000, business_price: 15702 } },
    ],
  },
}
const sub = (status: SubscriptionDetails['subscription_status']) => ({ subscription_status: status }) as SubscriptionDetails
const vat = (r: Partial<VATResult>): VATResult => ({ base_amount: '157.02', vat_rate: 21, vat_amount: '32.98', total_amount: '190.00', vat_exempt: false, vat_reason: '', ...r })
const site = (s: Partial<Site>) => ({ id: 's1', domain: 'example.com', name: 'Example', created_at: '2026-12-01T00:00:00Z', uptime_enabled: false, ...s }) as Site

describe('who already pays (finding 1)', () => {
  it('is a team with a live subscription: active, trialing, or past due', () => {
    expect(paysNow(sub('active'))).toBe(true)
    expect(paysNow(sub('trialing'))).toBe(true)
    expect(paysNow(sub('past_due'))).toBe(true)
  })
  it('is not a team on Personal, a cancelled one, or one whose plan is not known', () => {
    expect(paysNow(sub(''))).toBe(false)
    expect(paysNow(sub('canceled'))).toBe(false)
    expect(paysNow(undefined)).toBe(false)
    expect(paysNow(null)).toBe(false)
  })
})

describe('the addresses', () => {
  const plan = { planId: 'business', interval: 'year', limit: 100000 }
  it('sends a team that pays to /switch with the plan it brought, as /start/plan does', () => {
    expect(switchPath(plan)).toBe('/switch?plan=business&interval=year&limit=100000')
    expect(switchPath(null)).toBe('/switch')
  })
  it('opens the sheet with a plan chosen, or the sheet alone', () => {
    expect(planSheetPath(plan)).toBe('/setup/plan?plan=business&interval=year&limit=100000')
    expect(planSheetPath(null)).toBe('/setup/plan')
  })
})

describe('the sheet as the onboarding\'s last step (R146)', () => {
  const ID = '0b7c2f4e-9a1d-4c3b-8e5f-2a6d9c1b7e30'
  it('leads back to the site the address names, checked to be a site id and never a path', () => {
    expect(sheetSiteId(ID, null)).toBe(ID)
    expect(sheetSiteId(ID, { id: 'other' })).toBe(ID)
    expect(sheetSiteId('/settings', { id: 's1' })).toBe('s1')
    expect(sheetSiteId('https://example.com', null)).toBeNull()
    expect(sheetSiteId(null, { id: 's1' })).toBe('s1')
    expect(sheetSiteId(null, null)).toBeNull()
  })
  it('names the site, with the plan brought from the pricing page when there is one', () => {
    expect(planSheetFor(ID)).toBe(`/setup/plan?site=${ID}`)
    expect(planSheetAt(ID, '?plan=business&interval=year&limit=100000')).toBe(`/setup/plan?plan=business&interval=year&limit=100000&site=${ID}`)
    expect(planSheetAt(ID, '')).toBe(`/setup/plan?site=${ID}`)
  })
})

describe('words', () => {
  it('names the period after a price', () => {
    expect(periodWords('year')).toBe('a year')
    expect(periodWords('month')).toBe('a month')
  })
  it('writes the server\'s calendar day in full, never through a clock', () => {
    expect(longDay('2027-12-07')).toBe('7 December 2027')
    expect(longDay('2028-02-29')).toBe('29 February 2028')
    expect(longDay('2027-13-01')).toBeNull()
    expect(longDay('2027-12-07T00:00:00Z')).toBeNull()
    expect(longDay(null)).toBeNull()
    expect(longDay(undefined)).toBeNull()
  })
  it("writes VIES's company names as a person reads them", () => {
    expect(titleCase('SA SODIMAS')).toBe('Sa Sodimas')
  })
})

describe('the next step after a confirmed payment (D1)', () => {
  it('adds a site when there is none', () => {
    expect(nextAfterPayment(null)).toEqual({ kind: 'add-site' })
    expect(nextStepPath({ kind: 'add-site' })).toBe('/setup/site')
  })
  it('goes back to the setup while the site waits for its first visit', () => {
    const waiting = site({ install_status: 'never_installed', first_event_at: null })
    expect(hasFirstVisit(waiting)).toBe(false)
    expect(nextAfterPayment(waiting)).toEqual({ kind: 'setup' })
    expect(nextStepPath({ kind: 'setup' })).toBe('/setup/install')
  })
  it('opens the dashboard at the end of the setup, once the first visit is in', () => {
    expect(nextAfterPayment(site({ install_status: 'active' }))).toEqual({ kind: 'dashboard', siteId: 's1' })
    expect(nextAfterPayment(site({ install_status: 'stalled' }))).toEqual({ kind: 'dashboard', siteId: 's1' })
    expect(nextAfterPayment(site({ first_event_at: '2026-12-07T08:00:00Z' }))).toEqual({ kind: 'dashboard', siteId: 's1' })
    expect(nextStepPath({ kind: 'dashboard', siteId: 's1' })).toBe('/sites/s1')
  })
})

// R251: a person who brought a paid plan meets the sheet before the end of the setup; whatever they choose on it, the
// setup goes on where a confirmed payment would.
describe('the setup ahead of the sheet (R251)', () => {
  it('is adding a site when there is none, and the script while the site waits for its first visit', () => {
    expect(setupAhead(null)).toEqual({ kind: 'add-site' })
    expect(setupAhead(site({ install_status: 'never_installed', first_event_at: null }))).toEqual({ kind: 'setup' })
  })
  it('is nothing at the end of the setup: the sheet is its last step (R130)', () => {
    expect(setupAhead(site({ install_status: 'active' }))).toBeNull()
    expect(setupAhead(site({ first_event_at: '2026-12-07T08:00:00Z' }))).toBeNull()
  })
  it("is about the team's newest site when the setup holds none of its own", () => {
    const older = site({ id: 'old', created_at: '2026-11-01T00:00:00Z', install_status: 'active' })
    const newer = site({ id: 'new', created_at: '2026-12-09T00:00:00Z', install_status: 'never_installed' })
    expect(newestSite([older, newer])?.id).toBe('new')
    expect(newestSite([newer, older])?.id).toBe('new')
    expect(newestSite([])).toBeNull()
    expect(newestSite(undefined)).toBeNull()
  })
})

describe('where /setup/done draws the sheet', () => {
  it('never without the beta, or before it is known', () => {
    expect(doneOnSheet(false, true, 'owner')).toBe(false)
    expect(doneOnSheet(null, true, 'member')).toBe(false)
  })
  it('for a return from the checkout, and for a person who is not the owner (finding 9)', () => {
    expect(doneOnSheet(true, true, 'owner')).toBe(true)
    expect(doneOnSheet(true, false, 'member')).toBe(true)
    expect(doneOnSheet(true, false, 'admin')).toBe(true)
  })
  it("leaves the owner's own last page without a checkout to today's page, and an unknown role too", () => {
    expect(doneOnSheet(true, false, 'owner')).toBe(false)
    expect(doneOnSheet(true, false, undefined)).toBe(false)
  })
})

describe('the price at the foot', () => {
  const base = { catalog: CATALOG, catalogFailed: false, interval: 'year', limit: 100000, country: '', vatId: '', estimate: null }
  it('is the list price with Belgian VAT, and without it, before a country is chosen', () => {
    expect(footPrice(base)).toEqual({ kind: 'with-vat', total: 19000, vat: 3298, rate: 21, net: 15702 })
    expect(footPrice({ ...base, interval: 'month' })).toEqual({ kind: 'with-vat', total: 1900, vat: 330, rate: 21, net: 1570 })
  })
  it("is the server's estimate when it is for exactly this choice", () => {
    const estimate: Estimate = { interval: 'year', limit: 100000, country: 'DE', vatId: '', result: vat({ vat_rate: 19, vat_amount: '30.34', base_amount: '159.66' }) }
    expect(footPrice({ ...base, country: 'DE', estimate })).toEqual({ kind: 'with-vat', total: 19000, vat: 3034, rate: 19, net: 15966 })
  })
  it('is the price without VAT for a buyer who pays none, at once for a new size (no price with VAT flashes past)', () => {
    const exempt = vat({ vat_exempt: true, vat_rate: 0, vat_amount: '0.00', total_amount: '157.02', vat_reason: 'VAT reverse charge' })
    const estimate: Estimate = { interval: 'year', limit: 100000, country: 'DE', vatId: 'DE123456789', result: exempt }
    expect(footPrice({ ...base, country: 'DE', vatId: 'DE123456789', estimate })).toEqual({ kind: 'no-vat', total: 15702 })
    // Another size, its estimate not in yet: the same VAT case, the list's price without VAT.
    expect(footPrice({ ...base, limit: 10000, country: 'DE', vatId: 'DE123456789', estimate })).toEqual({ kind: 'no-vat', total: 7438 })
    // Another VAT ID: the case is not known for it, so the list price with VAT stands until the server answers.
    expect(footPrice({ ...base, country: 'DE', vatId: '', estimate }).kind).toBe('with-vat')
  })
  it('waits while the price list loads, and says so when it failed', () => {
    expect(footPrice({ ...base, catalog: undefined })).toEqual({ kind: 'loading' })
    expect(footPrice({ ...base, catalog: undefined, catalogFailed: true })).toEqual({ kind: 'unpriced' })
    expect(footPrice({ ...base, limit: 2500000 })).toEqual({ kind: 'unpriced' })
  })
  it("reads the row's list price with VAT for one period, or nothing", () => {
    expect(listPrice(CATALOG, 100000, 'year')).toBe(19000)
    expect(listPrice(CATALOG, 100000, 'month')).toBe(1900)
    expect(listPrice(CATALOG, 2500000, 'month')).toBeNull()
    expect(listPrice(undefined, 100000, 'month')).toBeNull()
  })
})
