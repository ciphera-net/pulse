// A domain expiry check's page (beta uptime-module, phase 3): what the card says, from the registry's last read alone
// (lib/api/uptime.ts UptimeDomainFacts) and the check's "Warn me". Pure, so every state can be tested without a page.
//
// The card is round 13b's A (owner ruling R32: one card, the answer first, the facts in two columns; the lab's
// Pulse/docs/data/23-11-2026-uptime-page/lab/round/v13/SimplePage.tsx). The states R32 did not draw are R37 (ruled
// 08-12-2026, every one variant A), the day itself is R38 ("Expires today", "Expired today"), and the warning's email is
// R36 (pulse-backend's checker sends it; the read's warned_at says when). Days are the SITE's calendar days, as the
// email counts them (pulse-backend internal/uptime/domains.go, domainDaysLeft): a day starts at the site's midnight.
import { safeTimeZone, zoneDayKey } from '@/lib/utils/siteTime'
import type { UptimeDomainFacts, UptimeMonitor } from '@/lib/api/uptime'

/** The check's "Warn me" in days (7, 14 or 30; round 6), from its stored settings; the server's default when absent. */
export function warnDaysOf(m: Pick<UptimeMonitor, 'config'>): number {
  const w = m.config?.warn
  return typeof w === 'number' && w > 0 ? w : 14
}

/**
 * Where the domain stands, which colours the answer:
 *  - reading: not read yet, or a first read the registry did not answer (R37)
 *  - unpublished: the TLD publishes no registry service (R37 "No registry data")
 *  - unregistered: the registry has no record of the domain (R37 "Not registered", coral)
 *  - nodate: registered, but the registry publishes no expiry date (R32's "Registered")
 *  - fine: expires after the warning; soon: inside it; today: later today (R38); lapsed: expired, today included
 */
export type DomainStage = 'reading' | 'unpublished' | 'unregistered' | 'nodate' | 'fine' | 'soon' | 'today' | 'lapsed'

export interface DomainFact {
  key: 'domain' | 'registrar' | 'registered' | 'servers' | 'lock' | 'dnssec'
  name: string
  value: string
  line?: string
}

export interface DomainView {
  stage: DomainStage
  /** The answer, the card's first line. */
  answer: string
  /** The sentence under it. */
  line: string
  /** Site days to the expiry day: 0 on the day itself, negative once past; null with no date. */
  daysLeft: number | null
  /** The facts as last read; empty before any read answered. A fact the registry does not publish is left out. */
  facts: DomainFact[]
  /** The line under the facts when the last read got no answer but earlier facts are kept (R37). */
  retry: string | null
  /** The registrar's host, for its favicon; '' when the registry names no web address for it. */
  registrarHost: string
}

const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`
/** "Tue 22 Dec 2026", in the site's zone (the lab's longDate). */
export const longDate = (iso: string, tz: string | null) =>
  new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: safeTimeZone(tz) }).replace(',', '')
/** "22 Dec 2026", in the site's zone. */
export const shortDate = (iso: string, tz: string | null) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: safeTimeZone(tz) })
const clock = (iso: string, tz: string | null) =>
  new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: safeTimeZone(tz) })

/** Site days from now's day to the day an instant falls on, both in the site's zone. */
export function siteDaysLeft(iso: string, now: number, tz: string | null): number {
  const day = (k: string) => Date.parse(`${k}T00:00:00Z`)
  return Math.round((day(zoneDayKey(new Date(iso), tz)) - day(zoneDayKey(new Date(now), tz))) / 86_400_000)
}

/** The part of the domain its registry serves: example.co.uk's is .co.uk. */
const suffixOf = (domain: string) => (domain.includes('.') ? domain.slice(domain.indexOf('.') + 1) : domain)

const hostOfUrl = (url: string | null) => {
  if (!url) return ''
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}

function factsOf(f: UptimeDomainFacts, tz: string | null): DomainFact[] {
  const out: DomainFact[] = [{ key: 'domain', name: 'Domain', value: f.domain }]
  if (f.registrar) out.push({ key: 'registrar', name: 'Registrar', value: f.registrar })
  if (f.registered_at) out.push({ key: 'registered', name: 'Registered', value: shortDate(f.registered_at, tz) })
  const servers = f.name_servers ?? []
  if (servers.length > 0) out.push({ key: 'servers', name: 'Name servers', value: servers[0], ...(servers.length > 1 ? { line: servers.slice(1).join(', ') } : {}) })
  if (f.transfer_lock != null) out.push({ key: 'lock', name: 'Transfer lock', value: f.transfer_lock ? 'On' : 'Off' })
  if (f.dnssec != null) out.push({ key: 'dnssec', name: 'DNSSEC', value: f.dnssec ? 'Signed' : 'Not signed' })
  return out
}

/**
 * The card for a domain check. `facts` is the read: undefined is never passed (the page shows its skeleton while it
 * loads), null means the registry has not been read for this domain yet.
 */
export function domainView(facts: UptimeDomainFacts | null, opts: { domain: string; warn: number; tz: string | null; now: number }): DomainView {
  const { domain, warn, tz, now } = opts
  const reading = 'Reading the registry'
  const retryLine = (f: UptimeDomainFacts) => `The registry did not answer at ${clock(f.read_at, tz)}. Pulse tries again within six hours.`
  if (!facts) {
    return { stage: 'reading', answer: reading, line: `Pulse is reading ${domain}'s registration. This takes about a minute.`, daysLeft: null, facts: [], retry: null, registrarHost: '' }
  }
  const error = facts.read_error
  const answered = facts.answered_at != null
  const kept = answered ? factsOf(facts, tz) : []
  const registrarHost = answered ? hostOfUrl(facts.registrar_url) : ''
  if (error === 'no registry service') {
    return { stage: 'unpublished', answer: 'No registry data', line: `The registry for .${suffixOf(facts.domain)} does not publish its records, so Pulse cannot read when ${facts.domain} expires.`, daysLeft: null, facts: kept, retry: null, registrarHost }
  }
  if (error === 'not found') {
    return { stage: 'unregistered', answer: 'Not registered', line: `The registry has no record of ${facts.domain}. If it lapsed, register it again with your registrar as soon as you can.`, daysLeft: null, facts: kept, retry: null, registrarHost }
  }
  if (!answered) {
    // A first read the registry did not answer (R37: "Reading the registry" with the retry line).
    return { stage: 'reading', answer: reading, line: retryLine(facts), daysLeft: null, facts: [], retry: null, registrarHost: '' }
  }
  // Answered, or a later read failed with these facts kept (R37: the facts as last read, the retry line under them).
  const retry = error ? retryLine(facts) : null
  if (!facts.expires_at) {
    return { stage: 'nodate', answer: 'Registered', line: 'The registry does not publish when it expires. Pulse checks each day that it is still registered.', daysLeft: null, facts: kept, retry, registrarHost }
  }
  const on = `On ${longDate(facts.expires_at, tz)}.`
  const left = siteDaysLeft(facts.expires_at, now, tz)
  const passed = Date.parse(facts.expires_at) <= now
  const renewWith = facts.registrar ? `Renew it with ${facts.registrar} before the registry releases it.` : 'Renew it with your registrar before the registry releases it.'
  if (passed) {
    return { stage: 'lapsed', answer: left === 0 ? 'Expired today' : `Expired ${days(-left)} ago`, line: `${on} ${renewWith}`, daysLeft: left, facts: kept, retry, registrarHost }
  }
  // The warning's email: "Pulse emailed you on <date>" once it went (warned_at, for this expiry only), else when it will.
  const emailed = facts.warned_at ? ` Pulse emailed you on ${longDate(facts.warned_at, tz)}.` : ''
  if (left > warn) {
    return { stage: 'fine', answer: `Expires in ${days(left)}`, line: `${on} Pulse emails you ${warn} days before.`, daysLeft: left, facts: kept, retry, registrarHost }
  }
  return { stage: left === 0 ? 'today' : 'soon', answer: left === 0 ? 'Expires today' : `Expires in ${days(left)}`, line: `${on}${emailed}`, daysLeft: left, facts: kept, retry, registrarHost }
}

/** The top bar's word for a domain check, where a page check says Operational or Down (the lab's ExpiryNow). */
export function domainNow(v: DomainView, facts: UptimeDomainFacts | null, tz: string | null): { word: string; rest: string } {
  const at = facts?.expires_at ? longDate(facts.expires_at, tz) : ''
  switch (v.stage) {
    case 'reading': return { word: 'Reading the registry', rest: '' }
    case 'unpublished': return { word: 'No registry data', rest: '' }
    case 'unregistered': return { word: 'Not registered', rest: '' }
    case 'nodate': return { word: 'Registered', rest: 'the registry publishes no expiry date' }
    case 'lapsed': return { word: v.answer === 'Expired today' ? 'Expired today' : 'Expired', rest: v.answer === 'Expired today' ? `on ${at}` : `on ${at}, ${days(-(v.daysLeft as number))} ago` }
    case 'today': return { word: 'Expires today', rest: `on ${at}` }
    case 'soon': return { word: 'Expires soon', rest: `on ${at}, ${days(v.daysLeft as number)} left` }
    default: return { word: 'Registered', rest: `until ${at}, ${days(v.daysLeft as number)} left` }
  }
}
