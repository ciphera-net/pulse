import { describe, it, expect } from 'vitest'
import type { JourneyFlow } from '@/lib/api/journeys'
import { apiStepOf, defaultName, draftOf, hostOf, periodWords, problemOf, readyMadeFunnels, validate, type Draft } from '../editor'

// The beta editor's pure half (R154, R155: a card for each step). What this pins:
//   - a saved step and a card go both ways without loss: an outbound-link step (the event outbound_link with one "url
//     contains" filter, R141 (5)) is an Outbound link card; any other outbound_link step stays an Event card with its
//     filters; old "Step N" names show as blank (the placeholder names the step);
//   - what a card saves: trimmed, an unnamed step named for the reader, a link by its host;
//   - what stops a save, keyed by the card's own id (F12: an error stays on its card when another card goes);
//   - the patterns the server refuses (RE2: no look-around, no back-reference, F10);
//   - the ready-made funnels come from the site's own data: its most common path and its busiest events (R141 (6)).

const card = (patch: Partial<Draft> = {}): Draft => ({ id: 1, kind: 'page', match: 'exact', value: '/pricing', name: '', filters: [], ...patch })

describe('draftOf and apiStepOf', () => {
  it('reads an outbound-link step as an Outbound link card and writes it back the same', () => {
    const saved = { name: 'Went to strava.com', category: 'event' as const, type: 'exact', value: 'outbound_link', property_filters: [{ key: 'url', operator: 'contains' as const, value: 'strava.com' }] }
    const d = draftOf(saved, 7)
    expect(d).toEqual({ id: 7, kind: 'outbound', match: 'exact', value: 'strava.com', name: 'Went to strava.com', filters: [] })
    expect(apiStepOf(d, [])).toEqual(saved)
  })

  it('keeps any other outbound_link step as an Event card, its filters intact', () => {
    const saved = { name: 'Out', category: 'event' as const, type: 'exact', value: 'outbound_link', property_filters: [{ key: 'url', operator: 'is' as const, value: 'https://a.com/' }, { key: 'page_path', operator: 'is' as const, value: '/' }] }
    const d = draftOf(saved, 1)
    expect(d.kind).toBe('event')
    expect(apiStepOf(d, [])).toEqual(saved)
  })

  it('reads a page step with its match, and an old "Step N" name as blank', () => {
    expect(draftOf({ name: 'Step 2', category: 'page', type: 'contains', value: '/blog/' }, 3)).toEqual({ id: 3, kind: 'page', match: 'contains', value: '/blog/', name: '', filters: [] })
    expect(draftOf({ name: 'Pricing', type: 'regex', value: '^/p' }, 4).match).toBe('regex')
    expect(draftOf({ name: 'Pricing', type: 'weird', value: '/p' }, 4).match).toBe('exact')
  })

  it('trims what it saves and names an unnamed step for the reader', () => {
    expect(apiStepOf(card({ value: ' /pricing ' }), [])).toEqual({ name: 'Pricing', category: 'page', type: 'exact', value: '/pricing' })
    expect(apiStepOf(card({ kind: 'event', value: 'signup', filters: [{ key: ' plan ', operator: 'is', value: ' pro ' }] }), [{ value: 'signup', label: 'Signed up', count: 3 }]))
      .toEqual({ name: 'Signed up', category: 'event', type: 'exact', value: 'signup', property_filters: [{ key: 'plan', operator: 'is', value: 'pro' }] })
    expect(apiStepOf(card({ kind: 'outbound', value: 'https://www.strava.com/routes' }), []).property_filters).toEqual([{ key: 'url', operator: 'contains', value: 'strava.com' }])
    expect(apiStepOf(card({ name: '  My step ' }), []).name).toBe('My step')
  })

  it('names a page by its last word, the home page Home, a pattern by itself', () => {
    expect(defaultName({ kind: 'page', match: 'exact', value: '/' }, [])).toBe('Home')
    expect(defaultName({ kind: 'page', match: 'exact', value: '/bikes/e-bikes' }, [])).toBe('E bikes')
    expect(defaultName({ kind: 'page', match: 'regex', value: '^/docs/.*' }, [])).toBe('^/docs/.*')
    // An event without a name of its own reads as the dashboard names it.
    expect(defaultName({ kind: 'event', match: 'exact', value: 'add_to_cart' }, [])).toBe('Add to cart')
    expect(hostOf('HTTPS://www.Komoot.com/tour/1?x=1')).toBe('Komoot.com')
  })
})

describe('problemOf and validate', () => {
  it('refuses a page address without its slash, and the patterns RE2 cannot run', () => {
    expect(problemOf(card({ value: 'pricing' }))).toMatch(/starts with a slash/)
    expect(problemOf(card({ match: 'contains', value: 'pricing' }))).toBeNull()
    expect(problemOf(card({ match: 'regex', value: '^/(?!admin)' }))).toMatch(/looks ahead or behind/)
    expect(problemOf(card({ match: 'regex', value: '(a)\\1' }))).toMatch(/refers back/)
    expect(problemOf(card({ match: 'regex', value: '^/(docs' }))).toMatch(/not complete/)
    expect(problemOf(card({ kind: 'event', value: 'no slash needed' }))).toBeNull()
  })

  it('keys every error by the card id, so it stays on its card when another card goes (F12)', () => {
    const drafts = [card({ id: 10 }), card({ id: 11, value: '' }), card({ id: 12, kind: 'event', value: 'signup', filters: [{ key: ' ', operator: 'is', value: 'x' }] })]
    expect(validate('', drafts)).toEqual({ name: 'Give the funnel a name.', 'step-11': 'Enter a page address, such as /pricing.', 'step-12': 'Every filter needs a property.' })
    // The first card removed: the errors still name cards 11 and 12, never positions.
    expect(Object.keys(validate('f', drafts.slice(1)))).toEqual(['step-11', 'step-12'])
    expect(validate('f', [card({ id: 5 })])).toEqual({ 'step-5': 'A funnel needs at least two steps.' })
    expect(validate('f', [card({ id: 1, kind: 'outbound', value: '' }), card({ id: 2 })])).toEqual({ 'step-1': 'Enter where the link goes, such as strava.com.' })
    expect(validate('f', [card({ id: 1 }), card({ id: 2, kind: 'event', value: 'signup' })])).toEqual({})
  })
})

describe('readyMadeFunnels', () => {
  // Three columns of the Journeys flow: / then /pricing or /blog, then /signup. Links are [hop, from, to, sessions].
  const flow: JourneyFlow = {
    depth: 3,
    total_sessions: 100,
    columns: [
      { total_sessions: 100, pages: 2, top: [['/', 70], ['/blog', 30]], other_sessions: 0, other_pages: 0 },
      { total_sessions: 60, pages: 2, top: [['/pricing', 40], ['/blog', 20]], other_sessions: 0, other_pages: 0 },
      { total_sessions: 30, pages: 2, top: [['/signup', 25], ['/', 5]], other_sessions: 0, other_pages: 0 },
    ],
    links: [[0, 0, 0, 40], [0, 0, 1, 20], [0, 1, 1, 15], [0, 1, -1, 9], [1, 0, 0, 25], [1, 0, 1, 5]],
  }
  // The busiest events are the ones Pulse writes by itself (the interactions script's clicks, downloads, outbound
  // clicks): never a ready-made funnel's goal.
  const events = [{ value: 'pulse_click', count: 5000 }, { value: 'file_download', count: 1200 }, { value: 'outbound_link', count: 900 }, { value: 'signup', label: 'Signed up', count: 50 }, { value: 'purchase', count: 80 }, { value: 'newsletter', count: 5 }]

  it('offers the most common path and the busiest page of entry before each of the two busiest events of the site\'s own', () => {
    expect(readyMadeFunnels(flow, events, [])).toEqual([
      { name: 'Home → Pricing → Signup', steps: [
        { name: 'Home', category: 'page', type: 'exact', value: '/' },
        { name: 'Pricing', category: 'page', type: 'exact', value: '/pricing' },
        { name: 'Signup', category: 'page', type: 'exact', value: '/signup' },
      ] },
      { name: 'Home → Purchase', steps: [{ name: 'Home', category: 'page', type: 'exact', value: '/' }, { name: 'Purchase', category: 'event', type: 'exact', value: 'purchase' }] },
      { name: 'Home → Signed up', steps: [{ name: 'Home', category: 'page', type: 'exact', value: '/' }, { name: 'Signed up', category: 'event', type: 'exact', value: 'signup' }] },
    ])
  })

  it('never repeats a page in a path, skips (other), and with under two events offers a second path', () => {
    // From /blog the busiest next page is /blog itself (not offered twice) and the next is (other): a one-page path is
    // no funnel, so the second offer is skipped too.
    const r = readyMadeFunnels(flow, [], [])
    expect(r.map((x) => x.name)).toEqual(['Home → Pricing → Signup'])
    const noFlow = readyMadeFunnels(null, [{ value: 'signup', count: 3 }], [{ value: '/start', count: 9 }])
    expect(noFlow.map((x) => x.name)).toEqual(['Start → Signup'])
  })

  it('offers nothing for a site without visits or events', () => {
    expect(readyMadeFunnels(null, [], [])).toEqual([])
  })
})

describe('periodWords', () => {
  const now = new Date('2026-12-02T10:00:00Z')
  it('names the dates the counts cover', () => {
    expect(periodWords({ start: '2026-11-03', end: '2026-12-02' }, undefined, now)).toBe('From 3 Nov to 2 Dec')
    expect(periodWords({ start: '2026-12-02', end: '2026-12-02' }, undefined, now)).toBe('On 2 Dec')
    expect(periodWords({ start: '2025-12-01', end: '2026-01-01' }, undefined, now)).toBe('From 1 Dec 2025 to 1 Jan')
    expect(periodWords(undefined, 'all', now)).toBe('Over all time')
    expect(periodWords(undefined, undefined, now)).toBeNull()
  })
})
