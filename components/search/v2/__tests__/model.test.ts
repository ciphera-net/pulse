import { describe, expect, it } from 'vitest'
import { fieldFor, groupsFor, headed, layout } from '../KeywordsByPage'
import { checkedSince, dayMonth, orderPages, stripOf } from '../IndexBlock'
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

/** An invented site from a seed: pages with one to four keywords, a skewed share of the clicks. */
function inventedPairs(seed: number): SearchPairV2[] {
  let x = (seed * 2654435761) % 4294967296
  const rnd = () => { x = (x * 1664525 + 1013904223) % 4294967296; return x / 4294967296 }
  const pages = 8 + Math.floor(rnd() * 30)
  const out: SearchPairV2[] = []
  for (let p = 0; p < pages; p++) {
    const kws = 1 + Math.floor(rnd() * 4)
    for (let k = 0; k < kws; k++) out.push({ path: `/p${p}`, query: `k${p}-${k}`, clicks: Math.max(1, Math.round(Math.pow(rnd(), 3) * 12)), impressions: 10, position: 5 })
  }
  return out
}

describe('fieldFor: every box of Keywords by page carries its name', () => {
  // Seed 14 leaves a page a 42 px wide sliver, seed 21 a 34 px high one: drawn bare, with no name (seen on a real site).
  it.each([14, 21])('folds a page with no room for its name into the other pages (seed %i)', (seed) => {
    const pairs = inventedPairs(seed)
    const plain = layout(groupsFor(pairs, 0.017), 1040, 470)
    expect(plain.some((n) => !headed(n))).toBe(true)

    const { groups, nodes } = fieldFor(pairs, 0.017, 1040, 470)
    expect(nodes.every(headed)).toBe(true)
    const clicks = pairs.reduce((a, p) => a + p.clicks, 0)
    expect(groups.reduce((a, g) => a + g.v, 0)).toBe(clicks)
    expect(groups.filter((g) => g.tail)).toHaveLength(1)
  })

  it('leaves a field whose boxes all carry their names as it is', () => {
    const pairs = [pair('/a', 'shoes', 30), pair('/b', 'boots', 20), pair('/c', 'socks', 10)]
    expect(fieldFor(pairs, 0.017, 1040, 470).groups.map((g) => g.page)).toEqual(['/a', '/b', '/c'])
  })
})

describe('checkedSince', () => {
  const day = (d: string) => ({ day: d, state: 'indexed' as const })
  const at = (path: string, days: string[]) => ({ ...page(path, 0, 'indexed', days.map(day)) })
  it('is the first checked day while the 30 days hold days before it', () => {
    expect(checkedSince([at('/a', ['2026-12-05', '2026-12-04']), at('/b', ['2026-12-05'])], '2026-12-05')).toBe('2026-12-04')
  })
  it('is null once the strip is whole, with no answer, or with no check', () => {
    // 30 days ending 3 January start on 5 December: a check since 4 December fills them all.
    expect(checkedSince([at('/a', ['2026-12-04', '2027-01-03'])], '2027-01-03')).toBeNull()
    expect(checkedSince([at('/a', [])], '2026-12-05')).toBeNull()
    expect(checkedSince([at('/a', ['2026-12-05'])], null)).toBeNull()
  })
  it('says the day in words, long and short', () => {
    expect(dayMonth('2026-12-04', 'long')).toBe('4 December')
    expect(dayMonth('2026-12-04', 'short')).toBe('4 Dec')
  })
})
