import { describe, expect, it } from 'vitest'
import { causeWords, entryLine, statusModel, whenWords } from '../model'
import { NOW, TZ, fixture } from './fixture'

// The public status page's model (phase 6): the server's read turned into what the page, its feed and its badge draw.
//
// MUST FAIL ON: a domain expiry check drawn as a row (it has no days); a check's status taken from its outages, so a
// check down now reads Operational when the page hides past incidents; an outage's day drawn green when the history is
// hidden; work going on not said in a row and the headline; planned work beyond seven days as a notice; past incidents
// listed when the page hides them, or done work when it hides planned work; the ongoing outage in the history; the
// cause words lost or the checker's text shown.
describe('the public status page model', () => {
  it('draws the shown checks in the page order, leaving out a domain expiry check', () => {
    const m = statusModel(fixture(), NOW)
    expect(m.checks.map((c) => c.row.check.id)).toEqual(['home', 'pay', 'job'])
    expect(m.checks.every((c) => c.row.days.length === 90)).toBe(true)
    expect(m.checks[0].row.check.target).toBe('')
  })

  it("takes each check's status from its confirmed status, with work going on in it", () => {
    const m = statusModel(fixture(), NOW)
    expect(m.checks.map((c) => c.status)).toEqual(['maintenance', 'down', 'operational'])
    expect(m.headline).toEqual({ word: 'Checkout is down', tone: 'down' })

    const quiet = statusModel(fixture({ show_history: false, incidents: [] }), NOW)
    expect(quiet.checks[1].status).toBe('down')

    const calm = fixture()
    calm.checks[1].monitor.last_status = 'up'
    expect(statusModel(calm, NOW).headline).toEqual({ word: 'Planned maintenance in progress', tone: 'maintenance' })
    calm.maintenance = []
    expect(statusModel(calm, NOW).headline).toEqual({ word: 'All systems operational', tone: 'up' })
    calm.checks[0].monitor.last_status = 'inconclusive'
    expect(statusModel(calm, NOW).checks[0].status).toBe('inconclusive')
    calm.checks[0].monitor.enabled = false
    expect(statusModel(calm, NOW).checks[0].status).toBe('paused')
  })

  it("draws an outage's day red whatever the history switch", () => {
    for (const show_history of [true, false]) {
      const page = fixture({ show_history })
      if (!show_history) page.incidents = page.incidents!.map((i) => ({ ...i, cause: '', status_code: null }))
      const home = statusModel(page, NOW).checks[0].row
      const monday = home.days.find((d) => d.key === '2026-12-07')!
      expect(monday.state, `history ${show_history}`).toBe('down')
      expect(monday.outages).toBe(1)
      expect(monday.downtimeMin).toBe(10)
    }
  })

  it('says a day of planned work in its label, and the figures over 90 and 30 days', () => {
    const m = statusModel(fixture(), NOW)
    const home = m.checks[0]
    expect(home.row.days.find((d) => d.key === '2026-12-06')?.planned).toBe('11:00 to 12:00')
    expect(home.row.days.find((d) => d.key === '2026-12-09')?.planned).toBe('from 10:00')
    expect(home.row.availability).toBeCloseTo((3470 / 3480) * 100, 6)
    expect(home.recent).toBeCloseTo((3470 / 3480) * 100, 6)
    expect(home.avgMs).toBe(200)
    expect(m.checks[2].avgMs).toBeNull()
    expect(m.uptime).toBeCloseTo(((3470 / 3480) * 100 + (590 / 600) * 100) / 2, 6)
    expect(m.places).toEqual(['gva', 'fra'])
  })

  it('shows work going on and coming in seven days as notices, soonest first', () => {
    const m = statusModel(fixture(), NOW)
    expect(m.notices.map((n) => [n.work.id, n.going])).toEqual([['w-now', true], ['w-next', false]])
    expect(m.notices[0].checks).toEqual([{ id: 'home', name: 'Home page', kind: 'page' }])
    expect(whenWords(m.notices[0], NOW, TZ)).toBe('Until 12:00 CET')
    expect(whenWords(m.notices[1], NOW, TZ)).toBe('Tomorrow, 11:00 to 12:00 CET')

    const far = fixture()
    far.maintenance![1].next = { start: new Date(NOW + 8 * 86_400_000).toISOString(), end: new Date(NOW + 8 * 86_400_000 + 3_600_000).toISOString() }
    expect(statusModel(far, NOW).notices.map((n) => n.work.id)).toEqual(['w-now'])
    expect(statusModel(fixture({ show_maintenance: false }), NOW).notices).toEqual([])
  })

  it('lists ended outages and done work as history, newest first, each list only when the page shows it', () => {
    const m = statusModel(fixture(), NOW)
    expect(m.history.map((e) => [e.kind, e.key])).toEqual([['down', 'i-old'], ['work', 'w-done:2026-12-06T10:00:00.000Z']])
    expect(m.history[0]).toMatchObject({ title: 'Home page was down', cause: 'The server answered with an error (503).' })
    expect(entryLine(m.history[0], TZ)).toBe('Mon 7 Dec, 14:00 to 14:10')
    expect(entryLine(m.history[1], TZ)).toBe('Sun 6 Dec, 11:00 to 12:00, planned maintenance')
    expect(m.ongoing).toEqual([{ key: 'i-now', title: 'Checkout is down', at: Date.parse('2026-12-09T09:40:00Z'), cause: 'The page answered without the text it should show.' }])

    expect(statusModel(fixture({ show_history: false }), NOW).history.map((e) => e.kind)).toEqual(['work'])
    expect(statusModel(fixture({ show_maintenance: false }), NOW).history.map((e) => e.kind)).toEqual(['down'])
  })

  it('puts every cause class in plain words, and none for a hidden cause', () => {
    expect(causeWords('late', null, 'heartbeat', 30)).toBe('The job did not check in on time.')
    expect(causeWords('error', 502, 'page', 30)).toBe('The server answered with an error (502).')
    expect(causeWords('timeout', null, 'page', 20)).toBe('The server sent no answer for 20 seconds.')
    expect(causeWords('refused', null, 'port', 30)).toBe('The server refused the connection.')
    expect(causeWords('dns', null, 'dns', 30)).toBe('The address could not be found.')
    expect(causeWords('mismatch', null, 'dns', 30)).toBe('The address pointed somewhere else.')
    expect(causeWords('content', null, 'api', 30)).toBe('The service answered without the data it should send.')
    expect(causeWords('unreachable', null, 'page', 30)).toBe('The site could not be reached.')
    expect(causeWords('', null, 'page', 30)).toBeUndefined()
  })
})
