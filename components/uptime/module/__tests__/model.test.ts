import { describe, expect, it } from 'vitest'
import type { MonitorStatus, UptimeDailyStat, UptimeIncident, UptimeMonitor, UptimeResponseTimesResponse } from '@/lib/api/uptime'
import { uptimeChecksPerSite, uptimeMaxPlaces, uptimeMinIntervalSeconds, uptimePlacesFor } from '@/lib/plans'
import {
  availabilityOver, averageOver, checkDays, checkInfo, checkModel, checkRows, downtimeIn, episodesOf, everyWords, hoursIn,
  hoursOf, lateWords, placesOf, statusOf, targetOf, windowOf, HOURS_KEPT,
} from '../model'
import { formatSiteTime } from '@/lib/utils/siteTime'
import { hostOf } from '../CheckIcon'
import { minutesAround, plainOf } from '../IncidentDialog'
import { dayWords } from '../StatusTiles'

// The Uptime module's page (beta uptime-module): every figure it draws comes from these functions, over the server's
// reads alone. A Brussels site, so the site days are not UTC days.

const TZ = 'Europe/Brussels'
const NOW = Date.parse('2026-12-07T15:30:00Z')

function monitor(over: Partial<UptimeMonitor> = {}): UptimeMonitor {
  return {
    id: 'm1', site_id: 's1', name: 'Home page', url: 'https://example.com/', check_interval_seconds: 300,
    expected_status_code: 200, timeout_seconds: 30, enabled: true, last_checked_at: '2026-12-07T15:29:00Z',
    last_status: 'up', last_response_time_ms: 210, tls_expires_at: null, tls_issuer: null, tls_checked_at: null,
    created_at: '2026-09-01T00:00:00Z', updated_at: '2026-09-01T00:00:00Z', kind: 'page', config: {}, places: ['gva'],
    ...over,
  }
}

function day(date: string, over: Partial<UptimeDailyStat> = {}): UptimeDailyStat {
  return {
    monitor_id: 'm1', date, total_checks: 288, successful_checks: 288, failed_checks: 0, degraded_checks: 0,
    inconclusive_checks: 0, avg_response_time_ms: 200, min_response_time_ms: 120, max_response_time_ms: 900,
    p50_response_time_ms: 190, p95_response_time_ms: 400, uptime_percentage: 100, ...over,
  }
}

function incident(over: Partial<UptimeIncident> = {}): UptimeIncident {
  return {
    id: 'i1', monitor_id: 'm1', started_at: '2026-12-05T13:05:00Z', ended_at: '2026-12-05T13:52:00Z', status: 'down',
    first_error_message: 'unexpected status code: 502 (expected 200)', first_status_code: 502, failed_checks: 10, ...over,
  }
}

describe('a check and its episodes', () => {
  it('keeps the episodes of its own monitor, newest first, and lists an old slow episode with the unseen ones', () => {
    const eps = episodesOf([
      incident({ id: 'a', started_at: '2026-12-01T10:00:00Z' }),
      incident({ id: 'b', monitor_id: 'm2', started_at: '2026-12-02T10:00:00Z' }),
      incident({ id: 'c', status: 'degraded', started_at: '2026-12-03T10:00:00Z' }),
    ], 'm1')
    expect(eps.map((e) => e.id)).toEqual(['c', 'a'])
    expect(eps[0].kind).toBe('inconclusive')
    expect(eps[1].kind).toBe('down')
  })

  it('is paused when stopped, else what its open episode is, else operational', () => {
    const open = episodesOf([incident({ ended_at: null })], 'm1')
    const unseen = episodesOf([incident({ ended_at: null, status: 'inconclusive' })], 'm1')
    const closed = episodesOf([incident()], 'm1')
    expect(statusOf({ enabled: false }, open)).toBe('paused')
    expect(statusOf({ enabled: true }, open)).toBe('down')
    expect(statusOf({ enabled: true }, unseen)).toBe('inconclusive')
    expect(statusOf({ enabled: true }, closed)).toBe('operational')
  })

  it('says how often in words', () => {
    expect(everyWords(60)).toBe('every minute')
    expect(everyWords(300)).toBe('every 5 minutes')
    expect(everyWords(3600)).toBe('every hour')
    expect(everyWords(7200)).toBe('every 2 hours')
    expect(everyWords(120)).toBe('every 2 minutes')
  })
})

describe('site days', () => {
  const window = windowOf({ start: '2026-12-04', end: '2026-12-07' }, TZ, NOW)

  it('cuts the window at the site\'s midnights and never past now', () => {
    expect(window.startMs).toBe(Date.parse('2026-12-03T23:00:00Z'))
    expect(window.endMs).toBe(NOW)
  })

  it('draws every day of the window, an outage clipped to its day, and a day with no checks as none', () => {
    const days = checkDays(
      [day('2026-12-04'), day('2026-12-05', { successful_checks: 278, failed_checks: 10 }), day('2026-12-07')],
      episodesOf([incident()], 'm1'),
      window, TZ, NOW,
    )
    expect(days.map((d) => d.key)).toEqual(['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'])
    expect(days[1]).toMatchObject({ state: 'down', outages: 1, downtimeMin: 47 })
    expect(days[1].availability).toBeCloseTo((278 / 288) * 100, 6)
    expect(days[2]).toMatchObject({ state: 'none', availability: null, avgMs: null })
    expect(days[0]).toMatchObject({ state: 'ok', availability: 100, avgMs: 200, p95Ms: 400, maxMs: 900 })
    expect(days[0].dateObj.toISOString()).toBe('2026-12-04T00:00:00.000Z')
  })

  it('marks a day slow when an answer took over 5 s, and a day of only "couldn\'t check" as unseen', () => {
    const days = checkDays(
      [day('2026-12-04', { max_response_time_ms: 6200 }), day('2026-12-05', { successful_checks: 0, inconclusive_checks: 288, min_response_time_ms: null, avg_response_time_ms: 0 })],
      [], window, TZ, NOW,
    )
    expect(days[0].state).toBe('slow')
    expect(days[1]).toMatchObject({ state: 'unseen', availability: null, avgMs: null })
  })

  it('weighs a day by its checks: availability adds up and down, the average leaves out what could not be seen', () => {
    const stats = [day('2026-12-04', { successful_checks: 99, failed_checks: 1, total_checks: 100, avg_response_time_ms: 100 }), day('2026-12-05', { successful_checks: 300, total_checks: 400, inconclusive_checks: 100, avg_response_time_ms: 400 })]
    expect(availabilityOver(stats)).toBeCloseTo((399 / 400) * 100, 6)
    expect(averageOver(stats)).toBeCloseTo((100 * 100 + 400 * 300) / 400, 6)
    expect(averageOver([day('2026-12-04', { min_response_time_ms: null, avg_response_time_ms: 0 })])).toBeNull()
  })

  it('adds up the downtime inside a window, an ongoing outage up to now', () => {
    const eps = episodesOf([incident({ started_at: '2026-12-07T15:00:00Z', ended_at: null })], 'm1')
    expect(downtimeIn(eps, window, NOW)).toBe(30 * 60)
  })
})

describe('the tiles and the picked check', () => {
  const range = { start: '2026-12-04', end: '2026-12-07' }
  const status: MonitorStatus[] = [
    { monitor: monitor(), daily_stats: [day('2026-12-05', { successful_checks: 278, failed_checks: 10 })], overall_uptime: 0 },
    { monitor: monitor({ id: 'm2', name: 'Checkout', url: 'https://example.com/checkout', check_interval_seconds: 60, places: null, kind: undefined }), daily_stats: [], overall_uptime: 0 },
  ]

  it('draws a row a check, in the server\'s order, each with its own episodes', () => {
    const rows = checkRows(status, [incident(), incident({ id: 'i2', monitor_id: 'm2', ended_at: null })], windowOf(range, TZ, NOW), TZ, NOW)
    expect(rows.map((r) => r.check.name)).toEqual(['Home page', 'Checkout'])
    expect(rows[0].status).toBe('operational')
    expect(rows[1].status).toBe('down')
    expect(rows[1].check).toMatchObject({ kind: 'page', every: 'every minute', places: ['gva'] })
    expect(rows[1].availability).toBeNull()
  })

  it('takes Slowest 5% from the server\'s exact summary, and the hours only when answered by the hour', () => {
    const hourly: UptimeResponseTimesResponse = {
      granularity: 'hour', start_date: range.start, end_date: range.end,
      buckets: [{ bucket_start: '2026-12-05T10:00:00+01:00', samples: 12, avg_response_time_ms: 210, p50_response_time_ms: 200, p95_response_time_ms: 380, min_response_time_ms: 150, max_response_time_ms: 420, failed_checks: 1, degraded_checks: 0, inconclusive_checks: 1 }],
      summary: { samples: 1000, avg_response_time_ms: 205, p50_response_time_ms: 190, p95_response_time_ms: 377, failed_checks: 10, degraded_checks: 0 },
    }
    const m = checkModel({ monitor: monitor(), stats: status[0].daily_stats ?? [], incidents: [incident()], times: hourly, checks: [], range, before: null, tz: TZ, now: NOW })
    expect(m.p95Ms).toBe(377)
    expect(m.hours).toHaveLength(1)
    expect(m.hours?.[0]).toMatchObject({ up: 10, failed: 1, unseen: 1 })
    expect(m.hours?.[0].date.toISOString()).toBe('2026-12-05T09:00:00.000Z')
    expect(m.outages).toBe(1)
    expect(m.downtimeSeconds).toBe(47 * 60)
    expect(m.before).toBeNull()

    expect(hoursOf({ ...hourly, granularity: 'day' })).toEqual({ hours: [], missing: HOURS_KEPT })
    expect(hoursOf(undefined)).toEqual({ hours: null, missing: null })
  })

  it('is waiting for the period before until it is read, and compares with it once it is', () => {
    const base = { monitor: monitor(), stats: [day('2026-12-05')], incidents: [], times: undefined, checks: undefined, range, tz: TZ, now: NOW }
    expect(checkModel({ ...base, before: undefined }).before).toBeUndefined()
    const prev = checkModel({ ...base, before: { stats: [day('2026-11-30', { avg_response_time_ms: 300 })], incidents: [], range: { start: '2026-11-30', end: '2026-12-03' } } }).before
    expect(prev?.avgMs).toBe(300)
    expect(prev?.days).toHaveLength(4)
  })
})

describe('what a day and an incident say', () => {
  it('words a day by what happened in it', () => {
    expect(dayWords({ key: 'k', dateObj: new Date(0), state: 'none', availability: null, outages: 0, downtimeMin: 0, avgMs: null, p95Ms: null, maxMs: null })).toBe('No checks')
    expect(dayWords({ key: 'k', dateObj: new Date(0), state: 'down', availability: 96.5, outages: 1, downtimeMin: 47, avgMs: 200, p95Ms: 400, maxMs: 900 })).toBe('96.50% · 1 outage, 47 m')
    expect(dayWords({ key: 'k', dateObj: new Date(0), state: 'slow', availability: 100, outages: 0, downtimeMin: 0, avgMs: 200, p95Ms: 400, maxMs: 6200 })).toBe('100% · slow, 6.20 s at worst')
  })

  it('draws the minutes around an incident in 90 bars, the incident lit', () => {
    const e = episodesOf([incident()], 'm1')[0]
    const bars = minutesAround(e, NOW)
    expect(bars).toHaveLength(90)
    expect(bars.filter((b) => b.state === 'down').length).toBe(47)
    expect(bars.every((b) => b.ms === 60_000)).toBe(true)
  })

  it('says what happened in one plain sentence', () => {
    const [down] = episodesOf([incident()], 'm1')
    const [timeout] = episodesOf([incident({ first_error_message: 'request failed: Get "https://example.com/": context deadline exceeded', first_status_code: null })], 'm1')
    const [unseen] = episodesOf([incident({ status: 'inconclusive', first_error_message: 'bot check: cloudflare (status 403)', first_status_code: 403 })], 'm1')
    expect(plainOf(down, 'page', 30)).toBe("Your site's server answered with an error, 502, so the page did not load.")
    expect(plainOf(timeout, 'page', 30)).toBe("Your site's server sent no answer for 30 seconds, so Pulse stopped waiting.")
    expect(plainOf(unseen, 'page', 30)).toMatch(/^Something answered in place of your site/)
  })

  // Phase 2's kinds. MUST FAIL ON: a word or a record's answers read by the looser matches ("refused" in a word, an
  // answer naming a timeout); a port check worded as a page that did not load.
  it('says what happened to a word, an API, a port and a DNS check', () => {
    const of = (msg: string, code: number | null = 200) => episodesOf([incident({ first_error_message: msg, first_status_code: code })], 'm1')[0]
    expect(plainOf(of('word not found: "Payment refused"'), 'keyword', 30)).toBe('The page answered but did not say "Payment refused", so Pulse counted the check as down.')
    expect(plainOf(of('answer missing: ""status":"ok""'), 'api', 30)).toBe('The endpoint answered but its answer did not contain "status":"ok", so Pulse counted the check as down.')
    expect(plainOf(of('record mismatch: A answered 192.0.2.1 (expected 203.0.113.7)', null), 'dns', 30)).toBe('The A record pointed to 192.0.2.1 instead of 203.0.113.7, so Pulse counted the check as down.')
    expect(plainOf(of('record missing: no MX record', null), 'dns', 30)).toBe('The name had no MX record, so Pulse counted the check as down.')
    expect(plainOf(of('request failed: dial tcp 203.0.113.7:587: connect: connection refused', null), 'port', 30)).toBe('The server refused the connection, so the port is closed.')
    expect(plainOf(of('request failed: dial tcp 203.0.113.7:587: i/o timeout', null), 'port', 30)).toBe('The server did not take the connection within 30 seconds.')
    expect(plainOf(of('no ping: expected every 3600 s, at most 900 s late', null), 'heartbeat', 30)).toBe('No call came in time, so Pulse counted the job as down until the next call.')
  })
})

describe('what a check asks, as the page writes it', () => {
  const monitor = (kind: string, url: string, config: Record<string, unknown>) => ({ kind, url, config }) as Pick<UptimeMonitor, 'kind' | 'url' | 'config'>
  it('writes a port check with its port and a DNS check with its record, and reads their host back for the favicon', () => {
    expect(targetOf(monitor('page', 'https://example.com/', {}))).toBe('https://example.com/')
    expect(targetOf(monitor('port', 'mail.example.com', { port: 587 }))).toBe('mail.example.com:587')
    expect(targetOf(monitor('dns', '_dmarc.example.com', { record: 'TXT', points_to: 'p=reject' }))).toBe('_dmarc.example.com (TXT record)')
    expect(hostOf('https://shop.example.com/checkout')).toBe('shop.example.com')
    expect(hostOf('mail.example.com:587')).toBe('mail.example.com')
    expect(hostOf('example.com (A record)')).toBe('example.com')
    expect(hostOf('')).toBe('')
  })

  // Phase 3. MUST FAIL ON: a heartbeat's address (its secret) as the target the picker and the actions line show; a
  // heartbeat said as "from Geneva" (it comes to Pulse); "every 24 hours" for a daily job.
  it('writes a heartbeat as the call it waits for, every day in words, and how late it may be', () => {
    expect(targetOf(monitor('heartbeat', '', { grace: 900 }))).toBe('a call from your job')
    expect(everyWords(86400)).toBe('every day')
    expect([300, 900, 3600, 7200].map(lateWords)).toEqual(['5 minutes', '15 minutes', '1 hour', '2 hours'])
    const beat = {
      id: 'hb', site_id: 'site-1', name: 'Nightly backup', url: '', check_interval_seconds: 86400, expected_status_code: 200,
      timeout_seconds: 30, enabled: true, last_checked_at: null, last_status: 'up', last_response_time_ms: null,
      tls_expires_at: null, tls_issuer: null, tls_checked_at: null, created_at: '', updated_at: '', kind: 'heartbeat',
      config: { grace: 900 }, places: ['gva'], heartbeat_token: '0123456789abcdef0123456789abcdef',
    } as UptimeMonitor
    expect(checkInfo(beat)).toMatchObject({ target: 'a call from your job', every: 'every day', late: 'up to 15 minutes late' })
    expect(checkInfo({ ...beat, kind: 'page', url: 'https://example.com/', config: {} }).late).toBeUndefined()
  })
})

describe('uptime\'s plan limits (owner rulings R33 and R40), as the server holds them', () => {
  it('gives free, solo and no plan free\'s limits, and every other plan Business\'s', () => {
    for (const id of [null, undefined, '', 'free', 'solo']) {
      expect([uptimeChecksPerSite(id), uptimeMinIntervalSeconds(id), uptimePlacesFor(id), uptimeMaxPlaces(id)]).toEqual([3, 300, ['gva'], 1])
    }
    for (const id of ['business', 'team', 'pioneer', 'opensource', 'startups', 'nonprofit', 'price_123', 'something-new']) {
      expect([uptimeChecksPerSite(id), uptimeMinIntervalSeconds(id), uptimePlacesFor(id), uptimeMaxPlaces(id)])
        .toEqual([10, 60, ['gva', 'fra', 'lon', 'iad', 'sin'], 3])
    }
  })

  it('hands the same list of places on every call, so an open popup never starts over on a page render', () => {
    expect(uptimePlacesFor('business')).toBe(uptimePlacesFor('team'))
    expect(uptimePlacesFor('free')).toBe(uptimePlacesFor(null))
  })
})

// Phase 4 (R40): each place's own figures, from the hourly read's summaries. MUST FAIL ON: a place's uptime counting
// "couldn't check" on either side; figures drawn from the daily path (no raw checks there) or before the read answers.
describe('each place\'s own figures', () => {
  const hourly = (places: UptimeResponseTimesResponse['places']): UptimeResponseTimesResponse =>
    ({ granularity: 'hour', buckets: [], summary: null, places, start_date: '2026-12-01', end_date: '2026-12-07' })
  it('takes uptime from the place\'s own up and failed checks, and its average answer', () => {
    expect(placesOf(hourly([
      { place: 'gva', checks: 100, up: 99, failed: 1, avg_response_ms: 210 },
      { place: 'sin', checks: 100, up: 90, failed: 0, avg_response_ms: null },
      { place: 'fra', checks: 4, up: 0, failed: 0, avg_response_ms: null },
    ]))).toEqual([
      { place: 'gva', checks: 100, availability: 99, avgMs: 210 },
      { place: 'sin', checks: 100, availability: 100, avgMs: null },
      { place: 'fra', checks: 4, availability: null, avgMs: null },
    ])
  })
  it('has none on the daily path, before the read answers, or from a server without places', () => {
    expect(placesOf(undefined)).toBeNull()
    expect(placesOf({ ...hourly([]), granularity: 'day' })).toBeNull()
    expect(placesOf({ ...hourly([]), places: undefined })).toBeNull()
    expect(placesOf(hourly([]))).toEqual([])
  })
})

// Today, Yesterday and any one day are one site day, one point, and a chart needs two (12-12-2026: the deck drew an empty
// box for both). The deck draws them by the hour instead, from the hours the server cut in the site's zone.
describe('a one-day range draws its deck by the hour', () => {
  const today = { start: '2026-12-07', end: '2026-12-07' }
  // NOW is 16:30 in Brussels: today's hours run from midnight (23:00 UTC the day before) to the 16:00 hour.
  const bucket = (start: string, avg: number, samples = 12) => ({
    bucket_start: start, samples, avg_response_time_ms: avg, p50_response_time_ms: avg, p95_response_time_ms: avg * 2,
    min_response_time_ms: avg, max_response_time_ms: avg * 3, failed_checks: 0, degraded_checks: 0, inconclusive_checks: 0,
  })
  const byHour = (range: { start: string; end: string }, buckets: UptimeResponseTimesResponse['buckets']): UptimeResponseTimesResponse => ({
    granularity: 'hour', start_date: range.start, end_date: range.end, buckets, summary: null,
  })
  const todays = byHour(today, [bucket('2026-12-07T10:00:00+01:00', 210), bucket('2026-12-07T11:00:00+01:00', 250), bucket('2026-12-07T16:00:00+01:00', 300)])
  // An outage from 10:10 to 10:40, and one going on since 16:20.
  const outages = [
    incident({ id: 'o1', started_at: '2026-12-07T09:10:00Z', ended_at: '2026-12-07T09:40:00Z' }),
    incident({ id: 'o2', started_at: '2026-12-07T15:20:00Z', ended_at: null }),
  ]
  const base = { monitor: monitor(), stats: [day('2026-12-07')], incidents: outages, checks: [], tz: TZ, now: NOW }

  it('lays out every hour from the site\'s midnight to now, a gap where no check ran', () => {
    const m = checkModel({ ...base, times: todays, range: today, before: null })
    expect(m.hourly).toHaveLength(17)
    expect(m.hourly?.[0].dateObj.toISOString()).toBe('2026-12-06T23:00:00.000Z')
    expect(formatSiteTime(m.hourly![0].dateObj, TZ)).toBe('00:00')
    expect(formatSiteTime(m.hourly![16].dateObj, TZ)).toBe('16:00')
    expect(m.hourly?.[1]).toMatchObject({ avgMs: null, p95Ms: null, outages: null, downtimeMin: null })
    expect(m.hourly?.[10]).toMatchObject({ avgMs: 210, p95Ms: 420, outages: 1, downtimeMin: 30 })
    expect(m.hourly?.[11]).toMatchObject({ avgMs: 250, outages: 0, downtimeMin: 0 })
    // The outage going on counts up to now: 16:20 to 16:30.
    expect(m.hourly?.[16]).toMatchObject({ avgMs: 300, outages: 1, downtimeMin: 10 })
  })

  it('draws a longer range by the day, and a one-day range by the day while its hours load or when none was measured', () => {
    const week = { start: '2026-12-01', end: '2026-12-07' }
    expect(checkModel({ ...base, times: byHour(week, todays.buckets), range: week, before: null }).hourly).toBeNull()
    expect(checkModel({ ...base, times: undefined, range: today, before: null }).hourly).toBeNull()
    expect(checkModel({ ...base, times: byHour(today, []), range: today, before: null }).hourly).toBeNull()
    expect(checkModel({ ...base, times: byHour(today, [bucket('2026-12-07T10:00:00+01:00', 210, 0)]), range: today, before: null }).hourly).toBeNull()
    const old = checkModel({ ...base, times: { ...todays, granularity: 'day' }, range: today, before: null })
    expect(old.hourly).toBeNull()
    expect(old.hoursMissing).toBe(HOURS_KEPT)
  })

  it('reads the day before by the hour for the dashed line: all 24 of its hours', () => {
    const yesterday = { start: '2026-12-06', end: '2026-12-06' }
    const before = { stats: [day('2026-12-06')], incidents: [], range: yesterday, times: byHour(yesterday, [bucket('2026-12-06T10:00:00+01:00', 400)]) }
    const m = checkModel({ ...base, times: todays, range: today, before })
    expect(m.before?.hours).toHaveLength(24)
    expect(m.before?.hours?.[10]).toMatchObject({ avgMs: 400, outages: 0 })
    expect(m.before?.hours?.[9].avgMs).toBeNull()
    // A longer range keeps its days and reads no hours of the period before.
    const week = { start: '2026-12-01', end: '2026-12-07' }
    expect(checkModel({ ...base, times: todays, range: week, before: { ...before, range: { start: '2026-11-24', end: '2026-11-30' } } }).before?.hours).toBeNull()
  })

  it('has 25 hours on the day the clocks go back, and 23 on the day they go forward', () => {
    const later = Date.parse('2026-11-01T12:00:00Z')
    const back = windowOf({ start: '2026-10-25', end: '2026-10-25' }, TZ, later)
    const forward = windowOf({ start: '2026-03-29', end: '2026-03-29' }, TZ, later)
    const one = (start: string) => [{ date: new Date(start), ms: 3_600_000, samples: 4, up: 4, failed: 0, unseen: 0, avgMs: 100, p50Ms: 100, p95Ms: 100, minMs: 100, maxMs: 100 }]
    expect(hoursIn(back, one('2026-10-25T08:00:00Z'), [], later)).toHaveLength(25)
    expect(hoursIn(forward, one('2026-03-29T08:00:00Z'), [], later)).toHaveLength(23)
  })
})
