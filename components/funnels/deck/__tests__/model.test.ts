import { describe, it, expect } from 'vitest'
import type { FunnelStats, FunnelStepStats } from '@/lib/api/funnels'
import { biggestDrop, completedSeries, conversionChange, copyableSteps, figuresOf, formatDuration, repeatedMoves, share, siteFiguresOf, stepName, stepTarget, whoRows } from '../model'

const step = (visitors: number, conversion: number | null, name = 'A step', value = '/a'): FunnelStepStats => ({
  step: { order: 0, name, value, type: 'exact', category: 'page' },
  visitors,
  dropoff: null,
  conversion,
  exit_pages: [],
})
const stats = (id: string, ...visitors: number[]): FunnelStats => ({
  funnel_id: id,
  steps: visitors.map((v) => step(v, visitors[0] ? (v / visitors[0]) * 100 : null)),
})

describe('stepName and stepTarget', () => {
  it('names a step by its target while its name is still the default', () => {
    expect(stepName({ name: 'Step 2', value: '/pricing' })).toBe('/pricing')
    expect(stepName({ name: 'Pricing page', value: '/pricing' })).toBe('Pricing page')
  })
  it('says the target in words', () => {
    expect(stepTarget({ category: 'event', type: 'exact', value: 'signup' })).toBe('event signup')
    expect(stepTarget({ category: 'page', type: 'contains', value: '/blog/' })).toBe('contains /blog/')
    expect(stepTarget({ category: 'page', type: 'regex', value: '^/docs/' })).toBe('matches ^/docs/')
    expect(stepTarget({ category: 'page', type: 'exact', value: '/checkout' })).toBe('/checkout')
  })
})

describe('biggestDrop', () => {
  it('finds the move that lost the most visitors, with its share of that step', () => {
    // The demo's Bike purchase, 26-10 to 24-11: 19,484 entered, 1,342, 482, 180.
    expect(biggestDrop(stats('f', 19484, 1342, 482, 180).steps)).toEqual({ at: 0, lost: 18142, pct: 93 })
  })
  it('is null when nobody left, or nobody entered', () => {
    expect(biggestDrop(stats('f', 50, 50).steps)).toBeNull()
    expect(biggestDrop(stats('f', 0, 0, 0).steps)).toBeNull()
  })
  it('keeps the first of two equal drops', () => {
    expect(biggestDrop(stats('f', 100, 50, 0).steps)?.at).toBe(0)
  })
})

describe('figures', () => {
  it('reads entered, completed and conversion from the steps, and their change on the period before', () => {
    const f = figuresOf(stats('f', 200, 20), stats('f', 100, 5))
    expect(f.entered).toBe(200)
    expect(f.completed).toBe(20)
    expect(f.conversion).toBe(10)
    expect(f.enteredChange).toMatchObject({ value: 100 })
    expect(f.conversionChange).toMatchObject({ type: 'pp', value: 5 })
  })
  it('keeps a change that rounds to zero (R136: a grey 0pp, never no mark)', () => {
    const c = conversionChange(stats('f', 19484, 180), stats('f', 20549, 189))
    expect(c).not.toBeNull()
    expect(c).toMatchObject({ type: 'pp', value: 0 })
  })
  it('has no change without a period before', () => {
    expect(figuresOf(stats('f', 200, 20), undefined).conversionChange).toBeNull()
  })
})

describe('siteFiguresOf', () => {
  it('sums every funnel, names the best conversion and the funnel that lost the most', () => {
    const s = siteFiguresOf({ a: stats('a', 1000, 10), b: stats('b', 100, 50) }, undefined)!
    expect(s.entered).toBe(1100)
    expect(s.completed).toBe(60)
    expect(s.conversion).toBeCloseTo(share(60, 1100))
    expect(s.best).toEqual({ id: 'b', conversion: 50 })
    expect(s.worst?.id).toBe('a')
  })
  it('is null until the list has answered, and has no conversion while nobody entered', () => {
    expect(siteFiguresOf(undefined, undefined)).toBeNull()
    expect(siteFiguresOf({ a: stats('a', 0, 0) }, undefined)?.conversion).toBeNull()
  })
})

describe('completedSeries (F11)', () => {
  it("reads the server's own completions a day", () => {
    expect(completedSeries({ dates: ['2026-11-01', '2026-11-02'], completed: [3, 0] })).toEqual([3, 0])
  })
  it('never rebuilds a count from a rate: an answer without the field gives nothing', () => {
    expect(completedSeries({ dates: ['2026-11-01'] })).toBeNull()
    expect(completedSeries({ dates: ['2026-11-01', '2026-11-02'], completed: [3] })).toBeNull()
  })
})

describe('formatDuration', () => {
  it('says a time to the second under ten minutes, to the minute under an hour, then hours and minutes', () => {
    expect(formatDuration(42)).toBe('42s')
    expect(formatDuration(231.5)).toBe('3m 52s')
    expect(formatDuration(119.6)).toBe('2m')
    expect(formatDuration(1385)).toBe('23m')
    expect(formatDuration(3900)).toBe('1h 5m')
    expect(formatDuration(7199)).toBe('2h')
  })
  it('draws an unmeasured time as a dash, never 0s', () => {
    expect(formatDuration(null)).toBe('—')
    expect(formatDuration(undefined)).toBe('—')
  })
})

describe('copyableSteps', () => {
  it('keeps every step as it is, without its order, for a copy', () => {
    const steps = copyableSteps({ steps: [
      { order: 0, name: 'Gravel category', value: '/bikes/gravel', type: 'exact', category: 'page' },
      { order: 1, name: 'Gravel bike added to cart', value: 'add_to_cart', type: '', category: 'event', property_filters: [{ key: 'category', operator: 'is', value: 'gravel' }] },
    ] })
    expect(steps).toEqual([
      { name: 'Gravel category', value: '/bikes/gravel', type: 'exact', category: 'page' },
      { name: 'Gravel bike added to cart', value: 'add_to_cart', type: '', category: 'event', property_filters: [{ key: 'category', operator: 'is', value: 'gravel' }] },
    ])
    expect(steps.every((s) => !('order' in s))).toBe(true)
  })
})

describe('whoRows: the Who block draws no row twice', () => {
  const capital = (v: string) => (v ? v[0].toUpperCase() + v.slice(1) : 'Unknown')
  const entry = (value: string, entrants: number, visitors: number) => ({ value, entrants, visitors, conversion: entrants ? (visitors / entrants) * 100 : null })

  it('makes stored values that read the same one row, with their counts added and the rate from the sums', () => {
    const rows = whoRows([entry('desktop', 50, 20), entry('mobile', 30, 6), entry('Mobile', 10, 6)], capital)
    expect(rows.map((r) => r.name)).toEqual(['Desktop', 'Mobile'])
    const mobile = rows[1]
    expect(mobile).toMatchObject({ entrants: 40, visitors: 12, conversion: 30 })
    // The leading value (most visitors, then entrants) first; a press filters by every one of them.
    expect(mobile.values).toEqual(['mobile', 'Mobile'])
  })

  it('keeps a row of one value exactly as the server sent it, its own rate included', () => {
    const rows = whoRows([{ value: 'desktop', entrants: 3, visitors: 1, conversion: 33.3333 }], capital)
    expect(rows).toEqual([{ name: 'Desktop', values: ['desktop'], entrants: 3, visitors: 1, conversion: 33.3333 }])
  })

  it('orders the rows as the server does, by visitors then entrants, after merging', () => {
    const rows = whoRows([entry('desktop', 40, 10), entry('tablet', 9, 9), entry('mobile', 20, 6), entry('Mobile', 20, 6)], capital)
    expect(rows.map((r) => r.name)).toEqual(['Mobile', 'Desktop', 'Tablet'])
  })

  it('reads an empty value and the stored word for it as one Unknown row', () => {
    const rows = whoRows([entry('', 5, 1), entry('Unknown', 5, 1)], (v) => (v === '' || v === 'Unknown' ? 'Unknown' : v))
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ name: 'Unknown', entrants: 10, visitors: 2, conversion: 20 })
  })

  it('has no rate for a merged row nobody entered', () => {
    expect(whoRows([entry('mobile', 0, 0), entry('Mobile', 0, 0)], capital)[0].conversion).toBeNull()
  })
})

describe('repeatedMoves: two moves of one funnel never read alike', () => {
  const st = (value: string, name = 'Step 1') => ({ name, value })
  it('names the moves whose steps read the same as another move\'s', () => {
    // /a to /b, /b to /a, /a to /b: the first and the last read alike.
    expect([...repeatedMoves([st('/a'), st('/b'), st('/a'), st('/b')])].sort()).toEqual([0, 2])
  })
  it('names none in a funnel whose moves all read apart, a repeated step included', () => {
    expect(repeatedMoves([st('/a'), st('/b'), st('/c')]).size).toBe(0)
    expect(repeatedMoves([st('/a'), st('/b'), st('/a')]).size).toBe(0)
  })
  it('reads a step by the name it is drawn with', () => {
    // Two different targets drawn under one name read alike; one target under two names reads apart.
    expect([...repeatedMoves([st('/a', 'Home'), st('/b'), st('/c', 'Home'), st('/b')])].sort()).toEqual([0, 2])
    expect(repeatedMoves([st('/a', 'Home'), st('/b'), st('/a', 'Landing'), st('/b')]).size).toBe(0)
  })
})
