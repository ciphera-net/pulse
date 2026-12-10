import { describe, expect, it } from 'vitest'
import { NAMES_FILL, fieldFor, fitting, groupsFor, headed, layout, missingLine, nameArea, nameLines, tileFigures, wrappedFits } from '../KeywordsByPage'
import { placeEmpty } from '../SearchLists'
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

describe('Keywords by page: every tile named, sized to fit', () => {
  // 6.8 px a letter, 3.4 a space, 15 a line, 12 of padding.
  it('wraps a name between words, never inside one', () => {
    expect(nameLines('how to check website traffic', 400)).toBe(1)
    // 88 px of room: "how to check" (74.8), "website" (47.6), "traffic" (47.6).
    expect(nameLines('how to check website traffic', 100)).toBe(3)
    expect(nameLines('website', 50)).toBeNull()
  })

  it('fits a name when every line does, above 26 px high', () => {
    expect(wrappedFits('website traffic', 120, 40)).toBe(true)
    expect(wrappedFits('website traffic', 120, 26)).toBe(false)
    // Two lines (42 px) in 40.
    expect(wrappedFits('website traffic', 80, 40)).toBe(false)
    expect(nameArea('how to check website traffic')).toBeGreaterThan(nameArea('seo'))
  })

  it('shortens a figure by wording, never cuts it', () => {
    expect(fitting(200, ['311 impressions', '311'])).toBe('311 impressions')
    expect(fitting(80, ['311 impressions', '311'])).toBe('311')
  })

  /** An invented site on Google: 300 keywords of one to five words, impressions falling off, every 37th clicked. */
  function shownPairs(seed: number): SearchPairV2[] {
    let x = (seed * 2654435761) % 4294967296
    const rnd = () => { x = (x * 1664525 + 1013904223) % 4294967296; return x / 4294967296 }
    const words = ['how', 'to', 'check', 'website', 'traffic', 'analytics', 'privacy', 'cookie', 'consent', 'tools', 'without', 'banner']
    return Array.from({ length: 300 }, (_, i) => {
      const query = `${Array.from({ length: 1 + Math.floor(rnd() * 5) }, () => words[Math.floor(rnd() * words.length)]).join(' ')} ${i}`
      return { path: `/p${Math.floor(rnd() * 12)}`, query, clicks: i % 37 === 0 ? 1 + Math.floor(rnd() * 3) : 0, impressions: Math.max(1, Math.round(900 / (1 + i * 0.4))), position: 10 }
    })
  }
  const tilesOf = (pairs: SearchPairV2[], fill = NAMES_FILL) => fieldFor(pairs, 0.017, 1100, 470, 'shown', true, fill).nodes.flatMap((g) => g.children ?? [])

  it.each([1, 2, 3])('names every tile and draws every keyword that brought a click (seed %i)', (seed) => {
    const pairs = shownPairs(seed)
    const tiles = tilesOf(pairs)
    expect(tiles.length).toBeGreaterThan(10)
    for (const t of tiles) expect(wrappedFits(t.data.pair.query, t.x1 - t.x0, t.y1 - t.y0)).toBe(true)
    const clicked = (ps: SearchPairV2[]) => ps.filter((p) => p.clicks > 0).map((p) => `${p.path} ${p.query}`).sort()
    expect(clicked(tiles.map((t) => t.data.pair))).toEqual(clicked(pairs))
  })

  it.each([1, 2, 3])('names every tile on a busy site where every keyword brought a click, keeping the biggest (seed %i)', (seed) => {
    // The demo's shape: hundreds of keywords, each with clicks. Not all fit with a name; those left out stay in the
    // Keywords list, and every tile drawn carries its name.
    const pairs = shownPairs(seed).map((p, i) => ({ ...p, clicks: 1 + (i % 5) }))
    const tiles = tilesOf(pairs)
    expect(tiles.length).toBeGreaterThan(10)
    expect(tiles.length).toBeLessThan(pairs.length)
    for (const t of tiles) expect(wrappedFits(t.data.pair.query, t.x1 - t.x0, t.y1 - t.y0)).toBe(true)
    const top = [...pairs].sort((a, b) => b.impressions - a.impressions)[0]
    expect(tiles.some((t) => t.data.pair.query === top.query)).toBe(true)
  })

  it('takes the biggest keyword first, and fewer, bigger tiles with a smaller share for the names', () => {
    const pairs = shownPairs(1)
    const top = [...pairs].sort((a, b) => b.impressions - a.impressions)[0]
    expect(tilesOf(pairs).some((t) => t.data.pair.query === top.query)).toBe(true)
    expect(tilesOf(pairs).length).toBeLessThan(tilesOf(pairs, 0.5).length)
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

describe('missingLine: where the clicks no tile holds came from', () => {
  it('names both causes, one, or none', () => {
    expect(missingLine(7, 2)).toBe('7 clicks came from searches Google keeps private, 2 from searches for your name.')
    expect(missingLine(2, 0)).toBe('2 clicks came from searches Google keeps private.')
    expect(missingLine(0, 3)).toBe('3 clicks came from searches for your name.')
    expect(missingLine(0, 0)).toBeNull()
  })

  it('says one search for one click', () => {
    expect(missingLine(1, 1)).toBe('1 click came from a search Google keeps private, 1 from a search for your name.')
  })
})

describe('tileFigures: what a tile says under its name', () => {
  it('says one click and one impression in the singular', () => {
    expect(tileFigures(1, 1)).toEqual(['1 click · 1 impression', '1 click'])
    expect(tileFigures(0, 1)).toEqual(['1 impression', '1'])
  })

  it('says more than one in the plural, the longest first', () => {
    expect(tileFigures(2, 1234)).toEqual(['2 clicks · 1,234 impressions', '2 clicks'])
    expect(tileFigures(0, 173)).toEqual(['173 impressions', '173'])
  })
})

describe('placeEmpty: what Countries and Devices say with no row', () => {
  it('says Google gives Discover no device split, filters or not (R206)', () => {
    expect(placeEmpty('devices', 'discover', false)).toBe('Google does not split Discover by device.')
    expect(placeEmpty('devices', 'discover', true)).toBe('Google does not split Discover by device.')
  })

  it('keeps the plain lines everywhere else', () => {
    expect(placeEmpty('countries', 'discover', false)).toBe('Nothing here in this period.')
    expect(placeEmpty('devices', 'web', false)).toBe('Nothing here in this period.')
    expect(placeEmpty('devices', 'image', true)).toBe('Nothing here under these filters.')
  })
})
