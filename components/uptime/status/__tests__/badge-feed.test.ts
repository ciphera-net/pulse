import { describe, expect, it } from 'vitest'
import type { MonitorStatus, UptimeMaintenanceWindow } from '@/lib/api/uptime'
import { badgeFigures, badgeSvg } from '../badge'
import { feedItems, statusFeed } from '../feed'
import { statusModel } from '../model'
import { previewBadge, previewPage } from '../preview'
import { NOW, fixture } from './fixture'

const parse = (xml: string, type: DOMParserSupportedType) => new DOMParser().parseFromString(xml, type)

// The status page's badge (R26: Figure, Words, Days) and feed (Subscribe), and the popup's badge preview.
//
// MUST FAIL ON: a badge that is not one SVG document, or carries a check's name unescaped; the page's 90 days not 90 bars,
// or an outage day not coral; the figure not the page's own "uptime in 90 days" (R63); the Days badge wider than about
// 330 px (R68); a light badge in the dark colours, or a dark one changed (R65, R69); the Words badge not the page's
// headline; a feed that is not RSS, carries an outage's cause the page hides, or is out of order; a preview that shows a
// check the page does not, or a notice text the site has not made public, or not in the colours chosen.
describe("the status page's badge", () => {
  const m = statusModel(fixture(), NOW)

  it("reads the page's 90 days across the checks: the page's own figure, each day at its worst", () => {
    const { pct, days } = badgeFigures(m)
    // The very number the page writes as "uptime in 90 days", so a visitor who presses the badge lands on it.
    expect(pct).toBe(m.uptime)
    expect(pct).toBeCloseTo(((3470 / 3480) * 100 + (590 / 600) * 100) / 2, 6)
    expect(days).toHaveLength(90)
    // Mon 7 Dec (an outage on the home page), Tue 8 Dec (all up), today (an outage going on), and a day with no checks.
    expect(days[87]).toBe('down')
    expect(days[88]).toBe('ok')
    expect(days[89]).toBe('down')
    expect(days[0]).toBe('none')
  })

  it('draws each look as one SVG document with its words', () => {
    for (const look of ['figure', 'words', 'days'] as const) {
      const doc = parse(badgeSvg(m, look), 'image/svg+xml')
      expect(doc.querySelector('parsererror'), look).toBeNull()
      expect(doc.documentElement.nodeName).toBe('svg')
      expect(doc.documentElement.getAttribute('height')).toBe('24')
    }
    const figure = parse(badgeSvg(m, 'figure'), 'image/svg+xml')
    expect(figure.querySelector('title')?.textContent).toBe('Uptime, last 90 days: 99.02%')
    expect([...figure.querySelectorAll('text')].map((t) => t.textContent)).toEqual(['Uptime', '99.02%'])
    const words = parse(badgeSvg(m, 'words'), 'image/svg+xml')
    expect(words.querySelector('text')?.textContent).toBe('Checkout is down')
    expect(words.querySelector('circle')?.getAttribute('fill')).toBe('#F8836B')
    const days = parse(badgeSvg(m, 'days'), 'image/svg+xml')
    const bars = [...days.querySelectorAll('rect[height="12"]')]
    expect(bars).toHaveLength(90)
    expect(bars[87].getAttribute('fill')).toBe('#F8836B')
    // R68: narrower bars, so 90 of them keep the badge about 330 px wide.
    expect(bars[0].getAttribute('width')).toBe('1.6')
    expect(Number(bars[1].getAttribute('x')) - Number(bars[0].getAttribute('x'))).toBeCloseTo(2.4, 5)
    expect(days.documentElement.getAttribute('width')).toBe('333')
  })

  it('draws the light badge in its own colours, and leaves the dark one as it was (R65, R69)', () => {
    const ground = (svg: string) => parse(svg, 'image/svg+xml').querySelector('rect')?.getAttribute('fill')
    const hairline = (svg: string) => parse(svg, 'image/svg+xml').querySelector('rect[stroke]')?.getAttribute('stroke')
    for (const look of ['figure', 'words', 'days'] as const) {
      expect(ground(badgeSvg(m, look)), look).toBe('#171717')
      expect(badgeSvg(m, look, 'dark'), look).toBe(badgeSvg(m, look))
      const light = badgeSvg(m, look, 'light')
      expect(parse(light, 'image/svg+xml').querySelector('parsererror'), look).toBeNull()
      expect(ground(light), look).toBe('#ffffff')
      expect(hairline(light), look).toBe('#dddddd')
    }
    const figure = parse(badgeSvg(m, 'figure', 'light'), 'image/svg+xml')
    expect([...figure.querySelectorAll('text')].map((t) => t.getAttribute('fill'))).toEqual(['#525252', '#171717'])
    const days = parse(badgeSvg(m, 'days', 'light'), 'image/svg+xml')
    const bars = [...days.querySelectorAll('rect[height="12"]')]
    // A day with no checks is a pale bar on white; an outage keeps its coral.
    expect(bars[0].getAttribute('fill')).toBe('#e4e4e4')
    expect(bars[87].getAttribute('fill')).toBe('#F8836B')
    // Planned work going on with nothing down: the page's own maintenance ink, which is dark on a light page.
    const working = statusModel(fixture({ incidents: fixture().incidents?.filter((i) => i.ended_at != null) ?? [], checks: fixture().checks.map((c) => ({ ...c, monitor: { ...c.monitor, last_status: 'up' } })) }), NOW)
    expect(working.headline.tone).toBe('maintenance')
    expect(parse(badgeSvg(working, 'words', 'light'), 'image/svg+xml').querySelector('circle')?.getAttribute('fill')).toBe('#262626')
    expect(parse(badgeSvg(working, 'words'), 'image/svg+xml').querySelector('circle')?.getAttribute('fill')).toBe('#d4d4d4')
  })

  it("escapes a check's name in the Words badge", () => {
    const page = fixture()
    page.checks[1].monitor.name = '<script>alert(1)</script> & "co"'
    const svg = badgeSvg(statusModel(page, NOW), 'words')
    expect(svg).not.toContain('<script>')
    const doc = parse(svg, 'image/svg+xml')
    expect(doc.querySelector('parsererror')).toBeNull()
    expect(doc.querySelector('text')?.textContent).toBe('<script>alert(1)</script> & "co" is down')
  })

  it('says No data with no judged check', () => {
    const page = fixture({ checks: fixture().checks.slice(2, 3) })
    expect(badgeSvg(statusModel(page, NOW), 'figure')).toContain('>No data<')
  })
})

describe("the status page's feed", () => {
  it('is RSS with the outage going on, the notices and the history, newest first', () => {
    const m = statusModel(fixture(), NOW)
    const items = feedItems(m)
    expect(items.map((i) => i.title)).toEqual([
      'Planned maintenance: Server move',
      'Checkout is down',
      'Maintenance in progress: Database upgrade',
      'Home page was down',
      'Certificate renewal',
    ])
    expect(items[1].description).toBe('Since Wed 9 Dec, 10:40 CET. The page answered without the text it should show.')
    expect(items[0].description).toBe('Tomorrow, 11:00 to 12:00 CET.')
    expect(items[2].description).toBe('Until 12:00 CET. Checkout pauses for a minute.')
    const doc = parse(statusFeed(m, 'https://pulse.ciphera.net/status/haldencycles.example'), 'application/xml')
    expect(doc.querySelector('parsererror')).toBeNull()
    expect(doc.querySelector('channel > title')?.textContent).toBe('Halden Cycles status')
    expect(doc.querySelectorAll('item')).toHaveLength(5)
    expect(doc.querySelector('item > link')?.textContent).toBe('https://pulse.ciphera.net/status/haldencycles.example')
  })

  it("leaves out the causes and the past incidents the page hides", () => {
    const page = fixture({ show_history: false })
    page.incidents = page.incidents!.map((i) => ({ ...i, cause: '', status_code: null }))
    const items = feedItems(statusModel(page, NOW))
    expect(items.map((i) => i.title)).not.toContain('Home page was down')
    expect(items.find((i) => i.title === 'Checkout is down')?.description).toBe('Since Wed 9 Dec, 10:40 CET.')
  })
})

describe("the popup's badge preview", () => {
  const monitor = (id: string, name: string, kind = 'page') => ({
    monitor: {
      id, site_id: 's', name, url: `https://haldencycles.example/${id}`, check_interval_seconds: 60, expected_status_code: 200, timeout_seconds: 30,
      enabled: true, last_checked_at: null, last_status: 'up', last_response_time_ms: null, tls_expires_at: null, tls_issuer: null,
      tls_checked_at: null, created_at: '', updated_at: '', kind, config: {}, places: ['gva'],
    },
    daily_stats: [], overall_uptime: 100,
  }) as MonitorStatus
  const win = (over: Partial<UptimeMaintenanceWindow>) => ({
    id: 'w', site_id: 's', name: 'Work', starts_at: '', ends_at: '', repeats: 'once', monitor_ids: ['a'], notice_on: false,
    notice_look: 'top', notice_text: 'not public', notice_link: false, ended_occurrence: null, ended_early_at: null, created_at: '',
    updated_at: '', now: null, next: null, last: null, occurrences: [], ...over,
  }) as UptimeMaintenanceWindow
  const input = {
    site: { name: 'Halden Cycles', domain: 'haldencycles.example', timezone: 'Europe/Brussels' },
    monitors: [monitor('a', 'Home page'), monitor('b', 'Checkout'), monitor('c', 'Admin')],
    incidents: [],
    windows: [win({ id: 'w1', monitor_ids: ['a', 'c'] }), win({ id: 'w2', monitor_ids: ['c'] }), win({ id: 'w3', monitor_ids: ['b'], notice_on: true, notice_text: 'Back soon.' })],
    ids: ['b', 'gone', 'a'],
    showHistory: true,
    showMaintenance: true,
    look: 'words' as const,
    theme: 'dark' as const,
    today: '2026-12-09',
    now: NOW,
  }

  it('is the read the server would answer for these settings', () => {
    const page = previewPage(input)
    expect(page.checks.map((c) => c.monitor.id)).toEqual(['b', 'a'])
    expect(JSON.stringify(page)).not.toContain('haldencycles.example/a')
    expect(page.maintenance?.map((w) => [w.id, w.monitor_ids, w.notice_text])).toEqual([['w1', ['a'], ''], ['w3', ['b'], 'Back soon.']])
    expect(previewPage({ ...input, showMaintenance: false }).maintenance).toBeNull()
  })

  it('is drawn as the public badge is, in the colours chosen', () => {
    expect(previewBadge(input)).toBe(badgeSvg(statusModel(previewPage(input), NOW), 'words'))
    expect(previewBadge(input)).toContain('All systems operational')
    expect(previewPage({ ...input, theme: 'light' }).badge_theme).toBe('light')
    expect(previewBadge({ ...input, theme: 'light' })).toBe(badgeSvg(statusModel(previewPage(input), NOW), 'words', 'light'))
  })
})
