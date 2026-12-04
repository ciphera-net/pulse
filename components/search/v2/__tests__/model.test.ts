import { describe, expect, it } from 'vitest'
import { groupsFor } from '../KeywordsByPage'
import { orderPages, stripOf } from '../IndexBlock'
import { searchFiltersOf } from '../state'
import type { SearchIndexPageV2, SearchPairV2 } from '@/lib/api/searchV2'

const pair = (path: string, query: string, clicks: number, impressions = clicks * 10): SearchPairV2 => ({ path, query, clicks, impressions, position: 3 })

describe('groupsFor: the pages of Keywords by page', () => {
  it("puts each pair in its page's box, the most clicks first, and a keyword on two pages in both", () => {
    const groups = groupsFor([pair('/a', 'shoes', 5), pair('/b', 'shoes', 3), pair('/a', 'boots', 7)], 0)
    expect(groups.map((g) => [g.page, g.v])).toEqual([['/a', 12], ['/b', 3]])
    expect(groups[0].children.map((c) => c.pair.query)).toEqual(['boots', 'shoes'])
    expect(groups[1].children.map((c) => c.pair.query)).toEqual(['shoes'])
    // A tile's key is its page and its keyword: the same keyword in two boxes is two tiles.
    expect(new Set(groups.flatMap((g) => g.children.map((c) => c.key))).size).toBe(3)
  })

  it('folds the pages under the floor into one box, and draws a single small page as itself', () => {
    const many = groupsFor([pair('/big', 'a', 100), pair('/s1', 'b', 1), pair('/s2', 'c', 1)], 0.05)
    expect(many.map((g) => [g.page, g.one, g.v])).toEqual([['/big', true, 100], ['2 other pages', false, 2]])
    const one = groupsFor([pair('/big', 'a', 100), pair('/s1', 'b', 1)], 0.05)
    expect(one.map((g) => [g.page, g.one])).toEqual([['/big', true], ['/s1', true]])
  })

  it('draws no pair without a click', () => {
    expect(groupsFor([pair('/a', 'shown only', 0, 40)], 0)).toEqual([])
  })
})

const page = (path: string, rank: number, state: SearchIndexPageV2['state'], days: SearchIndexPageV2['days'] = []): SearchIndexPageV2 => ({ path, rank, state, coverage: '', last_crawl: null, days })

describe("the index block's order and days", () => {
  it('puts the pages Google does not have first, then the ones kept out on purpose, then the indexed ones, each by rank', () => {
    const order = orderPages([page('/ok1', 0, 'indexed'), page('/no', 1, 'noindex'), page('/gone', 2, 'notfound'), page('/ok2', 3, 'indexed'), page('/out', 4, 'crawled')])
    expect(order.map((p) => p.path)).toEqual(['/gone', '/out', '/no', '/ok1', '/ok2'])
  })

  it('draws the 30 days ending on the last check, a day with no check left empty', () => {
    const strip = stripOf(page('/a', 0, 'indexed', [{ day: '2026-12-03', state: 'indexed' }, { day: '2026-12-01', state: 'crawled' }]), '2026-12-03')
    expect(strip).toHaveLength(30)
    expect(strip[0].day).toBe('2026-11-04')
    expect(strip.at(-1)).toEqual({ day: '2026-12-03', state: 'indexed' })
    expect(strip.at(-2)).toEqual({ day: '2026-12-02', state: null })
    expect(strip.at(-3)).toEqual({ day: '2026-12-01', state: 'crawled' })
  })
})

describe('searchFiltersOf: the Search kinds from the address', () => {
  it('keeps keyword, page, country and device filters and leaves the dashboard-only kinds out', () => {
    expect(searchFiltersOf('v2:keyword|is|shoes,browser|is|Chrome,country|is|NO')).toEqual([
      { dimension: 'keyword', operator: 'is', values: ['shoes'] },
      { dimension: 'country', operator: 'is', values: ['NO'] },
    ])
  })

  it('reads a Match any string as its filters (the Search reads keep what fits every one)', () => {
    expect(searchFiltersOf('any:v2:page|is|/a,device|is|mobile').map((f) => f.dimension)).toEqual(['page', 'device'])
  })

  it('reads nothing from no string', () => {
    expect(searchFiltersOf(null)).toEqual([])
  })
})
