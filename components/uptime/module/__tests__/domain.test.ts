import { describe, it, expect } from 'vitest'
import type { UptimeDomainFacts } from '@/lib/api/uptime'
import { domainNow, domainView, siteDaysLeft, warnDaysOf } from '../domain'

// A domain expiry check's card (phase 3): R32's answers, R37's five undrawn states, R38's day itself, and the warning's
// email line (R36's send, recorded as warned_at). Every case pins the answer and its line exactly.
//
// MUST FAIL ON: days counted in UTC for a site elsewhere (the email counts the site's days); "Expires in 0 days" or
// "Expired 0 days ago" on the day itself; "Pulse emailed you" before it did, or for another expiry; a fact the registry
// does not publish drawn as a value; the old facts lost when a later read failed, or the retry line missing then; a
// first failed read drawn as facts; the registry's suffix read as the last label (.uk for example.co.uk).

const NOW = Date.parse('2026-12-09T12:00:00Z')
const facts = (over: Partial<UptimeDomainFacts> = {}): UptimeDomainFacts => ({
  monitor_id: 'm1', domain: 'haldencycles.com', read_at: '2026-12-09T11:00:00Z', read_error: null,
  answered_at: '2026-12-09T11:00:00Z', expires_at: '2027-03-14T10:20:31Z', registered_at: '2014-03-14T10:20:31Z',
  registrar: 'Gandi SAS', registrar_url: 'https://www.gandi.net', name_servers: ['ns1.gandi.net', 'ns2.gandi.net'],
  transfer_lock: true, dnssec: false, warned_at: null, ...over,
})
const view = (f: UptimeDomainFacts | null, tz: string | null = 'UTC', warn = 14) => domainView(f, { domain: 'haldencycles.com', warn, tz, now: NOW })

describe("a domain check's answer", () => {
  it('before the first read: Reading the registry', () => {
    const v = view(null)
    expect([v.stage, v.answer, v.line]).toEqual(['reading', 'Reading the registry', "Pulse is reading haldencycles.com's registration. This takes about a minute."])
    expect(v.facts).toEqual([])
  })

  it('a first read the registry did not answer: Reading the registry, with the retry line and no facts', () => {
    const v = view(facts({ read_error: 'read failed: the registry answered 503', answered_at: null, expires_at: null, registrar: null }), 'Europe/Brussels')
    expect([v.stage, v.answer, v.line]).toEqual(['reading', 'Reading the registry', 'The registry did not answer at 12:00. Pulse tries again within six hours.'])
    expect(v.facts).toEqual([])
    expect(v.retry).toBeNull()
  })

  it('no registry service: No registry data, naming the whole suffix', () => {
    const v = view(facts({ domain: 'haldencycles.co.uk', read_error: 'no registry service', answered_at: null, expires_at: null }))
    expect([v.stage, v.answer, v.line]).toEqual(['unpublished', 'No registry data', 'The registry for .co.uk does not publish its records, so Pulse cannot read when haldencycles.co.uk expires.'])
  })

  it('not in the registry: Not registered', () => {
    const v = view(facts({ read_error: 'not found' }))
    expect([v.stage, v.answer, v.line]).toEqual(['unregistered', 'Not registered', 'The registry has no record of haldencycles.com. If it lapsed, register it again with your registrar as soon as you can.'])
  })

  it('no expiry date published: Registered', () => {
    const v = view(facts({ expires_at: null }))
    expect([v.stage, v.answer, v.line]).toEqual(['nodate', 'Registered', 'The registry does not publish when it expires. Pulse checks each day that it is still registered.'])
  })

  it('after the warning: Expires in N days, and when Pulse emails', () => {
    const v = view(facts())
    expect([v.stage, v.answer, v.line, v.daysLeft]).toEqual(['fine', 'Expires in 95 days', 'On Sun 14 Mar 2027. Pulse emails you 14 days before.', 95])
  })

  it('inside the warning: the date and when Pulse emailed, once it did', () => {
    const before = view(facts({ expires_at: '2026-12-19T09:00:00Z' }))
    expect([before.stage, before.answer, before.line]).toEqual(['soon', 'Expires in 10 days', 'On Sat 19 Dec 2026.'])
    const after = view(facts({ expires_at: '2026-12-19T09:00:00Z', warned_at: '2026-12-05T08:00:00Z' }))
    expect(after.line).toBe('On Sat 19 Dec 2026. Pulse emailed you on Sat 5 Dec 2026.')
    expect(view(facts({ expires_at: '2026-12-10T09:00:00Z' })).answer).toBe('Expires in 1 day')
  })

  it('the day itself: Expires today, then Expired today', () => {
    expect(view(facts({ expires_at: '2026-12-09T20:00:00Z' })).answer).toBe('Expires today')
    const gone = view(facts({ expires_at: '2026-12-09T03:00:00Z' }))
    expect([gone.stage, gone.answer, gone.line]).toEqual(['lapsed', 'Expired today', 'On Wed 9 Dec 2026. Renew it with Gandi SAS before the registry releases it.'])
  })

  it('expired: how long ago, and renew with the registrar it names or yours', () => {
    expect(view(facts({ expires_at: '2026-12-06T10:00:00Z' })).answer).toBe('Expired 3 days ago')
    expect(view(facts({ expires_at: '2026-12-08T10:00:00Z', registrar: null })).line).toBe('On Tue 8 Dec 2026. Renew it with your registrar before the registry releases it.')
  })

  it("counts the site's days: Auckland is a day ahead of UTC", () => {
    // 11:00 UTC on 22 Dec is 00:00 on 23 Dec in Auckland, and noon UTC on 9 Dec is 01:00 on 10 Dec there.
    expect(siteDaysLeft('2026-12-22T11:00:00Z', NOW, 'Pacific/Auckland')).toBe(13)
    expect(siteDaysLeft('2026-12-22T11:00:00Z', NOW, 'UTC')).toBe(13)
    expect(siteDaysLeft('2026-12-22T10:59:00Z', NOW, 'Pacific/Auckland')).toBe(12)
    expect(view(facts({ expires_at: '2026-12-22T11:00:00Z' }), 'Pacific/Auckland').line).toBe('On Wed 23 Dec 2026.')
  })
})

describe("a domain check's facts", () => {
  it('lists what the registry published, in order, and leaves out what it did not', () => {
    expect(view(facts()).facts.map((f) => [f.name, f.value, f.line ?? ''])).toEqual([
      ['Domain', 'haldencycles.com', ''], ['Registrar', 'Gandi SAS', ''], ['Registered', '14 Mar 2014', ''],
      ['Name servers', 'ns1.gandi.net', 'ns2.gandi.net'], ['Transfer lock', 'On', ''], ['DNSSEC', 'Not signed', ''],
    ])
    expect(view(facts()).registrarHost).toBe('www.gandi.net')
    const sparse = view(facts({ registrar: null, registrar_url: null, registered_at: null, name_servers: [], transfer_lock: null, dnssec: null }))
    expect(sparse.facts.map((f) => f.key)).toEqual(['domain'])
    expect(sparse.registrarHost).toBe('')
  })

  it('keeps the last facts when a later read failed, with the retry line under them', () => {
    const v = view(facts({ read_at: '2026-12-09T13:02:00Z', read_error: 'read failed: timeout' }), 'Europe/Brussels')
    expect(v.answer).toBe('Expires in 95 days')
    expect(v.facts.length).toBe(6)
    expect(v.retry).toBe('The registry did not answer at 14:02. Pulse tries again within six hours.')
    expect(view(facts()).retry).toBeNull()
  })
})

describe("a domain check's word in the top bar", () => {
  it('says where the domain stands, R38 on the day itself', () => {
    const word = (f: UptimeDomainFacts | null) => domainNow(view(f), f, 'UTC')
    expect(word(facts())).toEqual({ word: 'Registered', rest: 'until Sun 14 Mar 2027, 95 days left' })
    expect(word(facts({ expires_at: '2026-12-19T09:00:00Z' }))).toEqual({ word: 'Expires soon', rest: 'on Sat 19 Dec 2026, 10 days left' })
    expect(word(facts({ expires_at: '2026-12-09T20:00:00Z' }))).toEqual({ word: 'Expires today', rest: 'on Wed 9 Dec 2026' })
    expect(word(facts({ expires_at: '2026-12-09T03:00:00Z' }))).toEqual({ word: 'Expired today', rest: 'on Wed 9 Dec 2026' })
    expect(word(facts({ expires_at: '2026-12-06T10:00:00Z' }))).toEqual({ word: 'Expired', rest: 'on Sun 6 Dec 2026, 3 days ago' })
    expect(word(null)).toEqual({ word: 'Reading the registry', rest: '' })
    expect(word(facts({ read_error: 'not found' }))).toEqual({ word: 'Not registered', rest: '' })
  })

  it("reads the check's warning, the server's 14 when it has none", () => {
    expect(warnDaysOf({ config: { warn: 30 } })).toBe(30)
    expect(warnDaysOf({ config: {} })).toBe(14)
  })
})
