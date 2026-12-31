'use client'
// Keywords by page (beta new-search; rulings R184 to R187, R196, R200 to R203): the keywords Google showed for the
// site, each a tile in the box of the page it leads to, sized by its impressions; the ones that brought a click are
// lit, the brighter the more clicks. Every tile carries its name (R202, R203): the biggest keywords go in first while
// the room their names need takes at most a fifth of the field, so the field holds fewer, bigger tiles and the
// biggest keywords stand out; every keyword stays in the Keywords list. The head says the clicks and the impressions
// (R200), the same as the top of the page (R204), with one short line for the clicks no tile holds; a keyword
// pointed at or pressed gives its own figures and its position (R205). The block keeps one size whatever it holds
// (R183).
//
// A tile is a keyword ON a page (the server answers keyword-and-page pairs), so a keyword shown on two pages is a tile
// in each box.
//
// A press filters the page (R187): a tile by its keyword, a page's bar by its page. Under a keyword's filter the field
// keeps every keyword the other filters keep and LIGHTS that one, the rest dimmed, so the next keyword is one press
// away. Under a page's filter the field is that page's keywords. Pointed at, a tile grows a little over the gap with
// a white outline, as the dashboard's heat map square does (WeekHeat), and the head gives its figures: never a
// browser tooltip.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { hierarchy, treemap, treemapSquarify } from 'd3'
import { FRAME_SURFACE } from '@/lib/dashboard/frameClasses'
import { formatCompactNumber, formatNumber } from '@/lib/utils/format'
import { cn } from '@/lib/utils'
import { useSearchKeywordsByPageV2, useSearchOverviewV2 } from '@/lib/swr/searchV2'
import type { SearchPairV2, SearchType } from '@/lib/api/searchV2'
import { KEYWORD, useSearchState } from './state'
import { SkeletonLine } from '@/components/skeletons'
import { Own } from '@/lib/own-words'

/** The block is named for what its tiles are (R186). */
export const BLOCK_NAME = 'Keywords by page'
const HEADLINE = 'mb-3 h-[5.75rem] overflow-hidden sm:h-[4.25rem]'
const HEADLINE_LINE = 'line-clamp-3 max-w-[120ch] text-xs leading-[1.45] text-neutral-400 sm:line-clamp-2'

/** One rule: the more clicks a keyword brought, the brighter its tile. */
const VALUE_INK = ['rgba(253,94,15,0.74)', 'rgba(253,94,15,0.56)', 'rgba(253,94,15,0.40)', 'rgba(253,94,15,0.27)', 'rgba(253,94,15,0.17)']
const valueInk = (v: number, max: number) => { const r = v / Math.max(1, max); return VALUE_INK[r >= 0.5 ? 0 : r >= 0.2 ? 1 : r >= 0.08 ? 2 : r >= 0.025 ? 3 : 4] }
/** A tile that is not the keyword the page is filtered by: still there, still to be pressed, but out of the light. */
const DIM_INK = 'rgba(253,94,15,0.09)'
/** A keyword shown without a click: there, quiet, in the dimmed tiles' ink (no colour literal of its own: the theme
 * guard counts them). */
const QUIET_INK = DIM_INK

/** Measured at 11 px: a path's letters average 5.1 px, a figure's 5.7. A little is kept in hand. */
const PATH_LETTER = 5.3
const FIGURE_LETTER = 6.1
/** A path that does not fit keeps its END, the part that tells one page from the next ("…/tistedal-r3"). */
export function fitPath(path: string, room: number, per = PATH_LETTER): string {
  if (!path.startsWith('/') || path.length * per <= room) return path
  const tail = `…/${path.split('/').filter(Boolean).pop() ?? ''}`
  return tail.length < path.length ? tail : path
}

/** What a tile measures: its clicks (the layout's default, as the tests read it) or its impressions (the block). */
export type Measure = 'clicks' | 'shown'
const valueOf = (p: SearchPairV2, m: Measure) => (m === 'shown' ? p.impressions : p.clicks)

/** `size`, when set, is the area a tile is drawn with instead of its value (the room its name needs). */
interface Leaf { key: string; pair: SearchPairV2; v: number; size?: number }
/** A page's box, or (`tail`) the box of the pages too small for one of their own: "12 other pages", or a single such
 * page alone, drawn as itself. */
interface Group { page: string; one: boolean; tail: boolean; v: number; children: Leaf[] }
const keyOf = (p: SearchPairV2) => `${p.path}\u0000${p.query}`

/**
 * The pages with their tiles, the biggest first; the pages under `pageFloor` of the total, and the pages in `fold`,
 * folded into one box ("12 other pages"), as a single small page alone is drawn as itself. Pure.
 */
export function groupsFor(pairs: readonly SearchPairV2[], pageFloor: number, fold: ReadonlySet<string> = new Set(), m: Measure = 'clicks', sizes?: ReadonlyMap<string, number>): Group[] {
  const byPage = new Map<string, SearchPairV2[]>()
  for (const p of pairs) if (valueOf(p, m) > 0) byPage.set(p.path, [...(byPage.get(p.path) ?? []), p])
  const total = pairs.reduce((a, p) => a + Math.max(0, valueOf(p, m)), 0)
  const ranked = [...byPage.entries()].map(([page, ps]) => ({ page, ps, v: ps.reduce((a, p) => a + valueOf(p, m), 0) })).sort((a, b) => b.v - a.v || (a.page < b.page ? -1 : 1))
  const small = (r: { page: string; v: number }) => r.v < pageFloor * total || fold.has(r.page)
  const head = ranked.filter((r) => !small(r))
  const tail = ranked.filter(small)
  const groups = head.map((r) => ({ page: r.page, one: true, tail: false, v: r.v, ps: r.ps }))
  if (tail.length === 1) groups.push({ page: tail[0].page, one: true, tail: true, v: tail[0].v, ps: tail[0].ps })
  else if (tail.length) groups.push({ page: `${formatNumber(tail.length)} other pages`, one: false, tail: true, v: tail.reduce((a, t) => a + t.v, 0), ps: tail.flatMap((t) => t.ps) })
  return groups.map((g) => ({
    page: g.page, one: g.one, tail: g.tail, v: g.v,
    children: [...g.ps].sort((a, b) => valueOf(b, m) - valueOf(a, m) || b.clicks - a.clicks || (a.query < b.query ? -1 : 1))
      .map((pair) => { const key = keyOf(pair); return { key, pair, v: valueOf(pair, m), size: sizes?.get(key) } }),
  }))
}

interface Box { x0: number; y0: number; x1: number; y1: number }
type TileNode = Box & { data: Leaf }
type GroupNode = Box & { data: Group; children?: TileNode[] }
/** A box with room for its name on top. */
export const headed = (n: Box) => n.y1 - n.y0 > 46 && n.x1 - n.x0 > 44
/** The gap between two tiles, everywhere: a whole number of pixels (edges are rounded to pixels). */
const TILE_GAP = 2

/** The field: squarified, the pages as framed groups, a bar on each page. */
export function layout(groups: Group[], width: number, height: number): GroupNode[] {
  const root = hierarchy<{ children?: unknown[]; v?: number }>({ children: groups } as never, (d) => (d as { children?: unknown[] }).children as never)
    .sum((d) => ((d as { children?: unknown[] }).children ? 0 : ((d as Leaf).size ?? (d as Leaf).v)))
  const side = (n: { depth: number }) => (n.depth === 1 ? 1 + TILE_GAP : 0)
  treemap<unknown>().tile(treemapSquarify.ratio(1.35)).size([width, height]).paddingOuter(0)
    .paddingTop((n) => (n.depth === 1 ? (headed(n as never) ? 22 + TILE_GAP : side(n)) : 0))
    .paddingLeft(side).paddingRight(side).paddingBottom(side)
    .paddingInner((n) => (n.depth === 0 ? 8 : TILE_GAP)).round(true)(root as never)
  return ((root as unknown as { children?: GroupNode[] }).children ?? [])
}

/** The share of the field the names' room may take (R203: a fifth, so the field holds fewer, bigger tiles and the
 * biggest keywords keep their size). */
export const NAMES_FILL = 0.2

/** The most of the field the names' room may take once the clicked keywords past the first fifth are in: a site with
 * hundreds of clicked keywords (the demo) otherwise gets tiles too small for any name. A keyword left out stays in the
 * Keywords list. */
export const CLICKED_FILL = 0.5

/**
 * The field as drawn. `named` (the block): every tile carries its name, sized to fit (`sizedToFit`). Without it, the
 * plain field with every box named (`boxesNamed`). Pure.
 */
export function fieldFor(pairs: readonly SearchPairV2[], pageFloor: number, width: number, height: number, m: Measure = 'clicks', named = false, fill = NAMES_FILL): { groups: Group[]; nodes: GroupNode[] } {
  return named ? sizedToFit(pairs, pageFloor, width, height, m, fill) : boxesNamed(pairs, pageFloor, width, height, m)
}

/**
 * Every box carries its name. Squarify can give a small page a sliver (measured on a real site: 29 by 333 px for a
 * page of 2 clicks), too narrow for its name, drawn as a bare strip. Such a page joins the box of the other pages and
 * the field is laid out again; when that box itself (or a lone small page) has no room, the smallest page left joins
 * it, so it grows. Until every box is named, or every page is in that one box. Pure.
 */
function boxesNamed(pairs: readonly SearchPairV2[], pageFloor: number, width: number, height: number, m: Measure, sizes?: ReadonlyMap<string, number>): { groups: Group[]; nodes: GroupNode[] } {
  const fold = new Set<string>()
  let groups = groupsFor(pairs, pageFloor, fold, m, sizes)
  let nodes = layout(groups, width, height)
  for (let i = 0; i < 200; i++) {
    const nameless = nodes.filter((n) => !headed(n))
    if (!nameless.length) break
    const pages = nameless.filter((n) => !n.data.tail)
    const heads = nodes.filter((n) => !n.data.tail)
    const next = (pages.length ? pages : heads).reduce<GroupNode | null>((a, b) => (a && a.data.v <= b.data.v ? a : b), null)
    if (!next) break
    fold.add(next.data.page)
    groups = groupsFor(pairs, pageFloor, fold, m, sizes)
    nodes = layout(groups, width, height)
  }
  return { groups, nodes }
}

/**
 * Every tile named, sized to fit (R202, R203): the keywords go in biggest first while the room their names need takes
 * at most `fill` of the field (a keyword that brought a click goes in too, while the names take at most CLICKED_FILL);
 * each tile is drawn with its share of
 * the value or its name's room, the larger. After each layout a tile whose name does not fit grows; when growing does
 * not settle it, the smallest keyword without a click is left out, and at the end so is any keyword whose name still
 * has no room, those without a click first. Pure.
 */
function sizedToFit(pairs: readonly SearchPairV2[], pageFloor: number, width: number, height: number, m: Measure, fill: number): { groups: Group[]; nodes: GroupNode[] } {
  const order = pairs.filter((p) => valueOf(p, m) > 0)
    .sort((a, b) => valueOf(b, m) - valueOf(a, m) || b.clicks - a.clicks || (a.query < b.query ? -1 : 1))
  const field = width * height
  let live: SearchPairV2[] = []
  let room = 0
  let open = true
  for (const p of order) {
    const need = nameArea(p.query)
    if (open && room + need <= field * fill) { live.push(p); room += need; continue }
    open = false
    if (p.clicks > 0 && room + need <= field * CLICKED_FILL) { live.push(p); room += need }
  }
  const total = live.reduce((a, p) => a + valueOf(p, m), 0) || 1
  const sizes = new Map<string, number>(live.map((p) => [keyOf(p), Math.max((valueOf(p, m) / total) * field, nameArea(p.query))]))
  const shortOf = (o: { nodes: GroupNode[] }) => o.nodes.flatMap((g) => g.children ?? []).filter((t) => !wrappedFits(t.data.pair.query, t.x1 - t.x0, t.y1 - t.y0))
  let out = boxesNamed(live, pageFloor, width, height, m, sizes)
  for (let i = 0; i < 200; i++) {
    const short = shortOf(out)
    if (!short.length) break
    if (i % 3 === 2) {
      // The smallest keyword without a click leaves first; when every keyword has one (a busy site), the smallest.
      const drop = [...live].reverse().find((p) => p.clicks === 0) ?? (live.length > 1 ? live[live.length - 1] : undefined)
      if (drop) live = live.filter((p) => p !== drop)
    }
    for (const t of short) {
      // A tile narrower than the name's longest word grows by the square of the width it lacks (squarify answers a
      // bigger area with a wider tile); one too low, by the height it lacks.
      const w = t.x1 - t.x0
      const h = t.y1 - t.y0
      const q = t.data.pair.query
      const wordW = Math.max(...q.split(' ').map((p) => p.length)) * NAME.letter + NAME.pad
      const lines = nameLines(q, w)
      const lack = lines == null ? (wordW / Math.max(1, w)) ** 2 : ((lines * NAME.line + NAME.pad) / Math.max(1, h))
      sizes.set(t.data.key, (sizes.get(t.data.key) ?? 1) * Math.min(4, Math.max(1.3, lack * 1.1)))
    }
    out = boxesNamed(live, pageFloor, width, height, m, sizes)
  }
  // Every tile named: a keyword whose name still has no room leaves the field, without a click first, then with one,
  // the smallest first; it stays in the Keywords list.
  for (let i = 0; i < 60; i++) {
    const short = shortOf(out)
    if (!short.length) break
    const quiet = short.filter((t) => t.data.pair.clicks === 0)
    const gone = new Set((quiet.length ? quiet : [short.reduce((a, b) => (valueOf(a.data.pair, m) <= valueOf(b.data.pair, m) ? a : b))]).map((t) => t.data.key))
    live = live.filter((p) => !gone.has(keyOf(p)))
    out = boxesNamed(live, pageFloor, width, height, m, sizes)
  }
  return out
}

/** A wrapped name's measures at 12 px: a letter about 6.8 px (measured: at 6.4 a name with wide letters took a line
 * more than planned), a space 3.4, a line 15, the tile's padding 12. */
const NAME = { letter: 6.8, space: 3.4, line: 15, pad: 12 }

/** How many lines a keyword's name takes in a tile w wide, its words wrapped and never broken; null when one word
 * alone is wider than the tile. Pure. */
export function nameLines(q: string, w: number): number | null {
  const room = w - NAME.pad
  let lines = 1
  let used = 0
  for (const word of q.split(' ').filter(Boolean)) {
    const ww = word.length * NAME.letter
    if (ww > room) return null
    if (used === 0) used = ww
    else if (used + NAME.space + ww <= room) used += NAME.space + ww
    else { lines++; used = ww }
  }
  return lines
}

/** Whether a keyword's wrapped name fits a tile w by h: every line, above 26 px high. Pure. */
export function wrappedFits(q: string, w: number, h: number): boolean {
  const n = nameLines(q, w)
  return n != null && h > 26 && n * NAME.line + NAME.pad <= h
}

/** The least area a tile needs for a keyword's wrapped name, on a shape squarify can give it (no side more than three
 * times the other). Pure. */
export function nameArea(q: string): number {
  const longest = Math.max(...q.split(' ').map((p) => p.length)) * NAME.letter + NAME.pad
  const full = q.length * NAME.letter + NAME.pad
  let best = Infinity
  for (let w = Math.ceil(longest); w <= Math.ceil(full) + 4; w += 4) {
    const n = nameLines(q, w)
    if (n == null) continue
    const h = Math.max(27, n * NAME.line + NAME.pad)
    best = Math.min(best, Math.max(w, h / 3) * Math.max(h, w / 3))
  }
  return best
}

/** The first wording that fits a tile w wide at 11 px (letters about 6 px, 12 px of padding), else the last: a figure
 * is shortened by wording, never cut. Pure. */
export const fitting = (w: number, words: string[]) => words.find((t) => t.length * 6 + 14 <= w) ?? words[words.length - 1]

/** How far a pointed tile grows on each side: 2 px on a small tile, up to 4 px on a big one (R187). */
const grow = (w: number, h: number) => Math.max(2, Math.min(4, Math.round(Math.min(w, h) * 0.06)))

const clicksWord = (n: number) => `${formatNumber(n)} ${n === 1 ? 'click' : 'clicks'}`
const impressionsWord = (n: number) => `${formatNumber(n)} ${n === 1 ? 'impression' : 'impressions'}`

/** A tile's figures, the longest first: `fitting` keeps the first that fits the tile's width. One click and one
 * impression are said in the singular. Pure. */
export const tileFigures = (clicks: number, impressions: number): string[] =>
  clicks > 0 ? [`${clicksWord(clicks)} · ${impressionsWord(impressions)}`, clicksWord(clicks)] : [impressionsWord(impressions), formatNumber(impressions)]

function useWidth() {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(1100)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    setWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  return { box, width }
}

/**
 * One keyword on one page as a tile: its name, wrapped and never broken, and its figures under it where a line is
 * left. Under the pointer a layer inside it grows over the gap, on the block's own ground, with a white outline; the
 * button itself never moves, so what the pointer hits never changes under it. No `title`: no browser tooltip.
 */
function Tile({ pair, x, y, w, h, ink, lit, on, onOver, onPick, dim, marked }: {
  pair: SearchPairV2; x: number; y: number; w: number; h: number; ink: string; lit: boolean; on: boolean
  onOver: () => void; onPick?: () => void; dim: boolean; marked: boolean
}) {
  if (w < 1 || h < 1) return null
  const q = pair.query
  const tone = dim ? DIM_INK : ink
  const bright = lit && !dim
  const lines = nameLines(q, w)
  const named = wrappedFits(q, w, h)
  const figures = named && (lines ?? 9) * NAME.line + NAME.pad + 14 <= h
  const g = on ? grow(w, h) : 0
  return (
    <button
      type="button"
      aria-label={`${q}, ${impressionsWord(pair.impressions)}, ${clicksWord(pair.clicks)}, to ${pair.path}`}
      onPointerEnter={(e) => { if (e.pointerType !== 'touch') onOver() }}
      onClick={onPick}
      className={cn('absolute block text-left', onPick ? 'cursor-pointer' : 'cursor-default', on ? 'z-10' : marked ? 'z-[5]' : '')}
      style={{ left: x, top: y, width: w, height: h }}
      data-search-tile={q}
      data-search-tile-on={on ? '' : undefined}
      data-search-tile-marked={marked ? '' : undefined}
      data-search-tile-dim={dim ? '' : undefined}
    >
      <span
        aria-hidden="true"
        // A plain string, as WeekHeat's square: cn() (tailwind-merge 3, made for Tailwind 4, where a bare `outline` is a
        // width) drops `outline` beside `outline-1`, which left the outline's style none, so it was never drawn.
        className={`pointer-events-none absolute outline outline-1 transition-[inset,outline-color] duration-150 ease-apple motion-reduce:transition-none ${on || marked ? 'outline-white/60' : 'outline-transparent'}`}
        style={{ inset: -g, backgroundColor: on ? 'rgb(var(--card))' : undefined, backgroundImage: `linear-gradient(${tone}, ${tone})` }}
      />
      <span className={cn('relative flex h-full w-full min-h-0 min-w-0 flex-col justify-between overflow-hidden', named ? 'p-1.5' : 'p-0')}>
        {named ? <span className={cn('block w-full break-normal text-[12px] font-medium leading-tight', dim ? 'text-neutral-500' : bright ? 'text-white' : 'text-neutral-200')} translate="no">{q}</span> : <span />}
        {figures && (
          <span className={cn('block truncate text-[11px] tabular-nums leading-tight', dim ? 'text-neutral-600' : bright ? 'text-white/80' : 'text-neutral-400')}>
            {fitting(w, tileFigures(pair.clicks, pair.impressions))}
          </span>
        )}
      </span>
    </button>
  )
}

/** A keyword's figures over its pairs: the clicks and the impressions summed, the position weighed by the
 * impressions. */
function keywordOf(pairs: readonly SearchPairV2[], query: string) {
  const own = pairs.filter((p) => p.query === query)
  if (!own.length) return null
  const placed = own.filter((p) => p.position != null && p.impressions > 0)
  const placedShown = placed.reduce((a, p) => a + p.impressions, 0)
  return {
    clicks: own.reduce((a, p) => a + p.clicks, 0),
    shown: own.reduce((a, p) => a + p.impressions, 0),
    position: placedShown > 0 ? placed.reduce((a, p) => a + (p.position as number) * p.impressions, 0) / placedShown : null,
  }
}

/**
 * Where the clicks at the top of the page that no tile holds came from (R204): searches Google keeps private (it
 * counts their clicks but never names what was searched), and, at rest, searches for the site's name, which the
 * block leaves out. Null when every click is in the block's keywords. Pure.
 */
export function missingLine(hidden: number, name: number): string | null {
  const from = (n: number, what: string) => `${n === 1 ? 'a search' : 'searches'} ${what}`
  if (hidden > 0 && name > 0) return `${clicksWord(hidden)} came from ${from(hidden, 'Google keeps private')}, ${formatNumber(name)} from ${from(name, 'for your name')}.`
  if (hidden > 0) return `${clicksWord(hidden)} came from ${from(hidden, 'Google keeps private')}.`
  if (name > 0) return `${clicksWord(name)} came from ${from(name, 'for your name')}.`
  return null
}

/** What the head says when a kind of result has no keyword at all. */
function noneLine(kind: SearchType): string {
  if (kind === 'discover') return "Discover shows pages in people's feeds without a search, so no keyword brought them. Its pages are in the list below."
  if (kind === 'news') return 'Google showed no news results for this site in this period.'
  if (kind === 'video') return 'Google showed no video results for this site in this period.'
  return 'Google showed no image results for this site in this period.'
}

export function KeywordsByPage() {
  const s = useSearchState()
  const [over, setOver] = useState<string | null>(null)
  const [overPage, setOverPage] = useState<string | null>(null)
  const { box, width } = useWidth()
  const small = width < 640
  const height = small ? 560 : 470
  // At rest the field leaves out the keywords holding the site's name; once a keyword or a page is asked for, they
  // are drawn too (the question is then what leads there).
  const { data, error, mutate } = useSearchKeywordsByPageV2(s.siteId, s.fieldQuery, s.narrowed ? 'with' : 'without', 2000, 'impressions')
  // The top of the page's own read (the same key, so one request): the block's figures are the same as the top's.
  const total = useSearchOverviewV2(s.siteId, s.query).data?.now ?? null
  const pairs = useMemo(() => data?.pairs ?? [], [data])
  const { groups, nodes } = useMemo(() => fieldFor(pairs, small ? 0.034 : 0.017, width, height, 'shown', true), [pairs, small, width, height])
  const max = useMemo(() => Math.max(1, ...pairs.map((p) => p.clicks)), [pairs])
  const one = s.keyword
  const ofPage = s.page
  const filtered = s.filters.length > 0
  const these = s.filters.length === 1 ? 'this filter' : 'these filters'

  const hotPair = over ? pairs.find((p) => keyOf(p) === over) ?? null : null
  const hotPage = !hotPair && overPage ? groups.find((g) => g.page === overPage) ?? null : null
  // A kind of result with no keyword at all (Discover never has one) says so instead of its figures.
  const none = !filtered && data != null && data.shown_pairs === 0 && s.type !== 'web'

  // The head as figures (R200): the top of the page's clicks and impressions (R204), and those of what is pointed at
  // or pressed, with its position for a keyword (R205); one short line names it, or says where the clicks no tile
  // holds came from.
  const sumOf = (ps: readonly SearchPairV2[]) => ({ clicks: ps.reduce((a, p) => a + p.clicks, 0), shown: ps.reduce((a, p) => a + p.impressions, 0) })
  const pagesOf = (g: Group) => new Set(g.one ? [g.page] : g.children.map((c) => c.pair.path))
  const keyword = one ? keywordOf(pairs, one) : null
  // At rest the keywords holding the site's name are left out of the field; once a keyword or a page is asked for
  // they are drawn, and counted in the read's clicks.
  const nameClicks = !s.narrowed && data ? data.brand_clicks : 0
  const hidden = total && data ? Math.max(0, total.clicks - data.clicks - nameClicks) : 0
  type Stat = { clicks: number; shown: number; position: number | null; what: string | null; where: ReactNode; missing: string | null }
  const stat: Stat | null = !data || none ? null
    : hotPair ? { clicks: hotPair.clicks, shown: hotPair.impressions, position: hotPair.position, what: hotPair.query, where: <Own>{hotPair.path}</Own>, missing: null }
    : hotPage ? { ...sumOf(pairs.filter((p) => pagesOf(hotPage).has(p.path))), position: null, what: null, where: hotPage.one ? <Own>{hotPage.page}</Own> : hotPage.page, missing: null }
    : one ? { clicks: keyword?.clicks ?? 0, shown: keyword?.shown ?? 0, position: keyword?.position ?? null, what: one, where: null, missing: null }
    : !total ? null
    : { clicks: total.clicks, shown: total.impressions, position: null, what: null, where: ofPage ? <Own>{ofPage}</Own> : (filtered ? `With ${these} on` : null), missing: missingLine(hidden, nameClicks) }
  // What a press on the pointed thing would do, said while it is pointed at.
  const canPage = (g: Group) => g.one && ofPage !== g.page
  const hint = hotPair && hotPair.query !== one ? 'Press to filter the page by this keyword.' : hotPage && canPage(hotPage) ? 'Press to filter the page by this page.' : null

  return (
    <section className={cn(FRAME_SURFACE, 'p-6')} data-search-block="keywords-by-page">
      <div className="mb-4 flex min-h-[34px] items-center">
        <span className="text-sm font-medium text-white">{BLOCK_NAME}</span>
      </div>
      <div className={cn(HEADLINE, 'min-w-0')} aria-live="polite">
        {stat ? (
          <>
            <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1" data-search-kbp-stats="">
              <span className="flex items-baseline gap-1.5"><span className="text-sm text-neutral-400">Clicks:</span><span className="text-2xl font-semibold tabular-nums text-white">{formatNumber(stat.clicks)}</span></span>
              <span className="flex items-baseline gap-1.5"><span className="text-sm text-neutral-400">Impressions:</span><span className="text-2xl font-semibold tabular-nums text-white">{formatNumber(stat.shown)}</span></span>
              {stat.position != null && (
                <span className="flex items-baseline gap-1.5"><span className="text-sm text-neutral-400">Position:</span><span className="text-2xl font-semibold tabular-nums text-white">{stat.position.toFixed(1)}</span></span>
              )}
            </div>
            {stat.missing ? (
              <p className={HEADLINE_LINE} data-search-kbp-missing="">{stat.missing}</p>
            ) : (stat.what || stat.where) && (
              <p className="truncate text-xs leading-[1.45] text-neutral-400" data-search-kbp-what="">
                {stat.what && <span className="text-neutral-200" translate="no">{stat.what}</span>}
                {stat.what && stat.where ? ' · ' : ''}
                {stat.where}
              </p>
            )}
            {hint && <p className="text-xs leading-[1.45] text-neutral-500">{hint}</p>}
          </>
        ) : none ? (
          <>
            <div className="flex items-baseline gap-2"><span className="truncate text-2xl font-semibold text-white">{s.type === 'discover' ? 'Discover' : s.type === 'news' ? 'News' : s.type === 'video' ? 'Video' : 'Images'}</span></div>
            <p className={HEADLINE_LINE}>{noneLine(s.type)}</p>
          </>
        ) : error ? null : (
          <div className="space-y-2" aria-hidden="true"><SkeletonLine className="h-7 w-24" /><SkeletonLine className="h-3 w-80 max-w-full" /></div>
        )}
      </div>
      <div
        ref={box}
        className="relative w-full select-none"
        style={{ height }}
        onPointerLeave={() => { setOver(null); setOverPage(null) }}
        role="group"
        aria-label="Every keyword as a tile, sized by its impressions, in the box of the page it leads to"
      >
        {nodes.map((g) => {
          const gw = g.x1 - g.x0
          const head = headed(g)
          // A pointed page's frame is lit, and under a keyword's filter the frames that keyword leads to.
          const pageOn = overPage === g.data.page || Boolean(one && g.data.children.some((c) => c.pair.query === one))
          const press = canPage(g.data)
          // The page's own impressions over all its keywords, the ones too small to draw included, as pointing at it
          // says.
          const fig = formatCompactNumber(sumOf(pairs.filter((p) => pagesOf(g.data).has(p.path))).shown)
          const withFigure = gw > 120 && g.data.page.length * PATH_LETTER + fig.length * FIGURE_LETTER + 8 + 14 <= gw
          const label = fitPath(g.data.page, gw - 14 - (withFigure ? fig.length * FIGURE_LETTER + 8 : 0))
          const Head = press ? 'button' : 'div'
          return (
            <div key={g.data.page} data-search-page-box={g.data.page}>
              <div className={cn('pointer-events-none absolute border transition-colors duration-150 ease-apple', pageOn ? 'border-white/50' : 'border-white/[0.10]')} style={{ left: g.x0, top: g.y0, width: gw, height: g.y1 - g.y0 }} aria-hidden="true" />
              {head && (
                <Head
                  {...(press ? { type: 'button' as const, onClick: () => { setOver(null); setOverPage(null); s.press('page', g.data.page) }, 'aria-label': `Filter by the page ${g.data.page}` } : {})}
                  className={cn('absolute flex items-center justify-between gap-2 overflow-hidden whitespace-nowrap px-[7px] text-left text-[11px] transition-colors duration-150 ease-apple', pageOn ? 'bg-white/[0.14]' : 'bg-white/[0.06]', press ? 'cursor-pointer' : 'cursor-default')}
                  style={{ left: g.x0 + 1, top: g.y0 + 1, width: gw - 2, height: 21 }}
                  onPointerEnter={(e) => { if (e.pointerType !== 'touch') { setOver(null); setOverPage(g.data.page) } }}
                >
                  <span className="truncate text-white" translate={g.data.one ? 'no' : undefined}>{label}</span>
                  {withFigure && <span className="shrink-0 tabular-nums text-neutral-300">{fig}</span>}
                </Head>
              )}
              {(g.children ?? []).map((t) => {
                const d = t.data
                return (
                  <Tile
                    key={d.key} pair={d.pair} x={t.x0} y={t.y0} w={t.x1 - t.x0} h={t.y1 - t.y0}
                    ink={d.pair.clicks > 0 ? valueInk(d.pair.clicks, max) : QUIET_INK} lit={d.pair.clicks > 0}
                    on={over === d.key}
                    dim={Boolean(one) && d.pair.query !== one} marked={d.pair.query === one}
                    onOver={() => { setOverPage(null); setOver(d.key) }}
                    onPick={d.pair.query === one ? undefined : () => { setOver(null); setOverPage(null); s.press(KEYWORD, d.pair.query) }}
                  />
                )
              })}
            </div>
          )
        })}
        {error && !data ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center text-sm text-neutral-500">
            <p>Pulse could not load the keywords.</p>
            <button type="button" onClick={() => { void mutate() }} className="text-xs text-neutral-300 underline-offset-2 hover:text-white hover:underline">Try again</button>
          </div>
        ) : data && groups.length === 0 ? (
          <p className="absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-neutral-500">
            {filtered ? `Google showed no keyword with ${these} on.` : s.type === 'discover' ? 'Discover has no keywords.' : s.type === 'news' ? 'No news results in this period.' : 'Google showed no keyword in this period.'}
          </p>
        ) : !data ? (
          // The answer for this range, type or press is on the way: the field's loading shape, as the headline above
          // has its own, never the last answer's tiles (08-12-2026). The app's piece (components/skeleton/primitives),
          // never a bare gray box.
          <div className="absolute inset-0" aria-hidden="true" data-search-field-loading=""><SkeletonLine className="h-full w-full" /></div>
        ) : null}
      </div>
    </section>
  )
}
