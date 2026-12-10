import { describe, it, expect } from 'vitest'
import type { UptimeMaintenanceWindow } from '@/lib/api/uptime'
import { fmtUptimePct } from '@/components/uptime/uptimeMetrics'
import { fieldsOf, orderedWindows, plannedDays, readTime, repeatWords, workOn } from '../maintenance'
import type { CheckDay } from '../model'
import { dayWords } from '../StatusTiles'

// Planned work's words and days on the Uptime module's page (beta uptime-module, phase 5; round 8, R19 to R22). What
// this pins, with every occurrence the server's (the page never works out a repeat itself):
//   - how a window repeats, said from its first day in the SITE's zone (a start late on Monday UTC is a Tuesday in
//     Brussels), with the right ordinal on every day of a month;
//   - a time typed as "2:00", "0200", "2.00", "2h00" or "02:00" reads as 02:00, and nothing else is a time;
//   - the tiles' days: past work as its span, the work going on as "from" its start even when it started after the
//     page's own clock (the server's `now` decides), nothing still to come, two windows on one day both, in time order;
//   - the Maintenance tab's order: work going on, then what is coming (soonest first), then what is done (latest first);
//   - the popup's fields from a window: its first day and times in the site's zone.

const TZ = 'Europe/Brussels'

function win(over: Partial<UptimeMaintenanceWindow>): UptimeMaintenanceWindow {
  return {
    id: 'w1', site_id: 'site-1', name: 'Database upgrade', starts_at: '2026-12-09T01:00:00Z', ends_at: '2026-12-09T02:00:00Z',
    repeats: 'once', monitor_ids: ['m1'], notice_on: false, notice_look: 'top', notice_text: '', notice_link: false,
    ended_occurrence: null, ended_early_at: null, created_at: '', updated_at: '',
    now: null, next: null, last: null, occurrences: [], ...over,
  }
}
const occ = (start: string, end: string) => ({ start, end })

describe('how a window repeats', () => {
  it('says nothing for a window that happens once', () => {
    expect(repeatWords(win({ repeats: 'once' }), TZ)).toBeNull()
  })

  it('names the weekday of its first day in the site\'s zone', () => {
    expect(repeatWords(win({ repeats: 'weekly', starts_at: '2026-12-08T05:00:00Z' }), TZ)).toBe('Tuesdays')
    // 23:30 on Monday in UTC is 00:30 on Tuesday in Brussels.
    expect(repeatWords(win({ repeats: 'weekly', starts_at: '2026-12-07T23:30:00Z' }), TZ)).toBe('Tuesdays')
    expect(repeatWords(win({ repeats: 'weekly', starts_at: '2026-12-07T23:30:00Z' }), 'UTC')).toBe('Mondays')
  })

  it('gives a monthly window its day with the right ordinal', () => {
    const on = (day: number) => repeatWords(win({ repeats: 'monthly', starts_at: `2026-12-${String(day).padStart(2, '0')}T10:00:00Z` }), TZ)
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 31].map(on)).toEqual([
      'Monthly on the 1st', 'Monthly on the 2nd', 'Monthly on the 3rd', 'Monthly on the 4th', 'Monthly on the 11th',
      'Monthly on the 12th', 'Monthly on the 13th', 'Monthly on the 21st', 'Monthly on the 22nd', 'Monthly on the 23rd',
      'Monthly on the 31st',
    ])
  })
})

describe('a typed time', () => {
  it('reads the ways people write a time as HH:MM (R19)', () => {
    expect(['2:00', '0200', '2.00', '2h00', '02:00', ' 23:59 '].map(readTime)).toEqual(['02:00', '02:00', '02:00', '02:00', '02:00', '23:59'])
  })

  it('reads nothing else as a time', () => {
    expect(['24:00', '12:60', 'noon', '2', '2:5', '', '1:000'].map(readTime)).toEqual([null, null, null, null, null, null, null])
  })
})

describe('the tiles\' days of planned work', () => {
  const NOW = Date.parse('2026-12-09T12:00:00Z')

  it('says past work as its span and leaves out work still to come', () => {
    const w = win({ occurrences: [occ('2026-12-08T00:00:00Z', '2026-12-08T01:00:00Z'), occ('2026-12-10T00:00:00Z', '2026-12-10T01:00:00Z')] })
    expect([...plannedDays([w], 'm1', NOW, TZ)]).toEqual([['2026-12-08', '01:00 to 02:00']])
  })

  it('says the work going on as from its start, by the server\'s word, even when it started after the page\'s clock', () => {
    const going = occ('2026-12-09T13:00:00Z', '2026-12-09T14:00:00Z')
    const w = win({ now: going, occurrences: [going] })
    expect(plannedDays([w], 'm1', NOW, TZ).get('2026-12-09')).toBe('from 14:00')
  })

  it('gives a day with two windows both spans in time order, and nothing of a window that does not cover the check', () => {
    const later = win({ id: 'w4', occurrences: [occ('2026-12-08T05:00:00Z', '2026-12-08T06:00:00Z')] })
    const earlier = win({ id: 'w1', occurrences: [occ('2026-12-08T00:00:00Z', '2026-12-08T01:00:00Z')] })
    const other = win({ id: 'w3', monitor_ids: ['m2'], occurrences: [occ('2026-12-07T00:00:00Z', '2026-12-07T01:00:00Z')] })
    const days = plannedDays([later, earlier, other], 'm1', NOW, TZ)
    expect([...days]).toEqual([['2026-12-08', '01:00 to 02:00, 06:00 to 07:00']])
  })
})

describe('a tile\'s label on a day of planned work', () => {
  const day = (over: Partial<CheckDay>): CheckDay => ({
    key: '2026-12-08', dateObj: new Date('2026-12-08T00:00:00Z'), state: 'ok', availability: 100, outages: 0, downtimeMin: 0,
    avgMs: 120, p95Ms: 200, maxMs: 300, ...over,
  })

  it('says the work after what the day was, whatever the day was', () => {
    expect(dayWords(day({ planned: '01:00 to 02:00' }))).toBe(`${fmtUptimePct(100)} · planned work 01:00 to 02:00`)
    expect(dayWords(day({ state: 'down', availability: 99.5, outages: 1, downtimeMin: 5, planned: '01:00 to 02:00, 06:00 to 06:15' })))
      .toBe(`${fmtUptimePct(99.5)} · 1 outage, 5 m · planned work 01:00 to 02:00, 06:00 to 06:15`)
    expect(dayWords(day({ state: 'none', availability: null, planned: 'from 01:00' }))).toBe('No checks · planned work from 01:00')
  })

  it('says nothing of planned work on a day without it', () => {
    expect(dayWords(day({}))).toBe(fmtUptimePct(100))
    expect(dayWords(day({ state: 'none', availability: null }))).toBe('No checks')
  })
})

describe('the Maintenance tab\'s order', () => {
  it('puts work going on first, then what is coming soonest first, then what is done latest first', () => {
    const list = [
      win({ id: 'done-old', last: occ('2026-12-01T01:00:00Z', '2026-12-01T02:00:00Z') }),
      win({ id: 'coming-late', repeats: 'weekly', next: occ('2026-12-20T01:00:00Z', '2026-12-20T02:00:00Z') }),
      win({ id: 'going', now: occ('2026-12-09T11:00:00Z', '2026-12-09T13:00:00Z') }),
      win({ id: 'coming-soon', next: occ('2026-12-12T01:00:00Z', '2026-12-12T02:00:00Z') }),
      win({ id: 'done-recent', last: occ('2026-12-05T01:00:00Z', '2026-12-05T02:00:00Z') }),
      win({ id: 'never' }),
      win({ id: 'elsewhere', monitor_ids: ['m2'], next: occ('2026-12-10T01:00:00Z', '2026-12-10T02:00:00Z') }),
    ]
    expect(orderedWindows(list, 'm1').map((x) => [x.w.id, x.phase])).toEqual([
      ['going', 0], ['coming-soon', 1], ['coming-late', 1], ['done-recent', 2], ['done-old', 2],
    ])
  })

  it('finds the work going on for a check, and none for a check it does not cover', () => {
    const going = win({ id: 'going', now: occ('2026-12-09T11:00:00Z', '2026-12-09T13:00:00Z') })
    const coming = win({ id: 'coming', next: occ('2026-12-12T01:00:00Z', '2026-12-12T02:00:00Z') })
    expect(workOn([coming, going], 'm1')?.id).toBe('going')
    expect(workOn([coming, going], 'm2')).toBeNull()
  })
})

describe('the popup\'s fields from a window', () => {
  it('reads its first day and times in the site\'s zone', () => {
    expect(fieldsOf(win({ starts_at: '2026-12-09T01:00:00Z', ends_at: '2026-12-09T02:00:00Z' }), TZ)).toEqual({ day: '2026-12-09', from: '02:00', to: '03:00' })
    expect(fieldsOf(win({ starts_at: '2026-12-08T23:30:00Z', ends_at: '2026-12-09T00:30:00Z' }), TZ)).toEqual({ day: '2026-12-09', from: '00:30', to: '01:30' })
  })
})
