'use client'
// Keywords by page (beta new-search; rulings R184 to R187, R196): the pages that took clicks from Google, each a box
// with its name and clicks on a bar, holding a tile for every keyword that brought it a click. The bigger and the
// brighter a tile, the more clicks (one rule). The block keeps one size whatever it holds (R183).
//
// A tile is a keyword ON a page (the server answers keyword-and-page pairs), so a page's box holds exactly its clicks
// in the Pages list under the same filters, and a keyword that sent clicks to two pages is a tile in each box.
//
// A press filters the page (R187): a tile by its keyword, a page's bar by its page. Under a keyword's filter the field
// keeps every keyword the other filters keep and LIGHTS that one, the rest dimmed, so the next keyword is one press
// away. Under a page's filter the field is that page's keywords. Pointed at, a tile grows a little over the gap, as
// the dashboard's heat map square does (WeekHeat), and the headline reads it: never a browser tooltip.
import { useEffect, useMemo, useRef, useState } from 'react'
import { hierarchy, treemap, treemapSquarify } from 'd3'
import { FRAME_SURFACE } from '@/lib/dashboard/frameClasses'
import { formatCompactNumber, formatNumber } from '@/lib/utils/format'
import { cn } from '@/lib/utils'
import { useSearchKeywordsByPageV2 } from '@/lib/swr/searchV2'
import type { SearchPairV2, SearchType } from '@/lib/api/searchV2'
import { KEYWORD, useSearchState } from './state'

/** The block is named for what its tiles are (R186). */
export const BLOCK_NAME = 'Keywords by page'
const HEADLINE = 'mb-3 h-[5.75rem] overflow-hidden sm:h-[4.25rem]'
const HEADLINE_LINE = 'line-clamp-3 max-w-[120ch] text-xs leading-[1.45] text-neutral-400 sm:line-clamp-2'
const pos = (v: number) => v.toFixed(1)

/** One rule: the more a tile brings, the brighter it is (the size says the same). */
const VALUE_INK = ['rgba(253,94,15,0.74)', 'rgba(253,94,15,0.56)', 'rgba(253,94,15,0.40)', 'rgba(253,94,15,0.27)', 'rgba(253,94,15,0.17)']
const valueInk = (v: number, max: number) => { const r = v / Math.max(1, max); return VALUE_INK[r >= 0.5 ? 0 : r >= 0.2 ? 1 : r >= 0.08 ? 2 : r >= 0.025 ? 3 : 4] }
/** A tile that is not the keyword the page is filtered by: still there, still to be pressed, but out of the light. */
const DIM_INK = 'rgba(253,94,15,0.09)'

/** Measured at 11 px: a path's letters average 5.1 px, a figure's 5.7. A little is kept in hand. */
const PATH_LETTER = 5.3
const FIGURE_LETTER = 6.1
/** A path that does not fit keeps its END, the part that tells one page from the next ("…/tistedal-r3"). */
export function fitPath(path: string, room: number, per = PATH_LETTER): string {
  if (!path.startsWith('/') || path.length * per <= room) return path
  const tail = `…/${path.split('/').filter(Boolean).pop() ?? ''}`
  return tail.length < path.length ? tail : path
}

interface Leaf { key: string; pair: SearchPairV2; v: number }
/** A page's box, or (`tail`) the box of the pages too small for one of their own: "12 other pages", or a single such
 * page alone, drawn as itself. */
interface Group { page: string; one: boolean; tail: boolean; v: number; children: Leaf[] }

/**
 * The pages with their tiles, the most clicks first; the pages under `pageFloor` of the clicks, and the pages in
 * `fold`, folded into one box ("12 other pages"), as a single small page alone is drawn as itself. Pure.
 */
export function groupsFor(pairs: readonly SearchPairV2[], pageFloor: number, fold: ReadonlySet<string> = new Set()): Group[] {
  const byPage = new Map<string, SearchPairV2[]>()
  for (const p of pairs) if (p.clicks > 0) byPage.set(p.path, [...(byPage.get(p.path) ?? []), p])
  const total = pairs.reduce((a, p) => a + Math.max(0, p.clicks), 0)
  const ranked = [...byPage.entries()].map(([page, ps]) => ({ page, ps, v: ps.reduce((a, p) => a + p.clicks, 0) })).sort((a, b) => b.v - a.v || (a.page < b.page ? -1 : 1))
  const small = (r: { page: string; v: number }) => r.v < pageFloor * total || fold.has(r.page)
  const head = ranked.filter((r) => !small(r))
  const tail = ranked.filter(small)
  const groups = head.map((r) => ({ page: r.page, one: true, tail: false, v: r.v, ps: r.ps }))
  if (tail.length === 1) groups.push({ page: tail[0].page, one: true, tail: true, v: tail[0].v, ps: tail[0].ps })
  else if (tail.length) groups.push({ page: `${formatNumber(tail.length)} other pages`, one: false, tail: true, v: tail.reduce((a, t) => a + t.v, 0), ps: tail.flatMap((t) => t.ps) })
  return groups.map((g) => ({
    page: g.page, one: g.one, tail: g.tail, v: g.v,
    children: [...g.ps].sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions || (a.query < b.query ? -1 : 1))
      .map((pair) => ({ key: `${pair.path}\u0000${pair.query}`, pair, v: pair.clicks })),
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
    .sum((d) => ((d as { children?: unknown[] }).children ? 0 : (d as { v: number }).v))
  const side = (n: { depth: number }) => (n.depth === 1 ? 1 + TILE_GAP : 0)
  treemap<unknown>().tile(treemapSquarify.ratio(1.35)).size([width, height]).paddingOuter(0)
    .paddingTop((n) => (n.depth === 1 ? (headed(n as never) ? 22 + TILE_GAP : side(n)) : 0))
    .paddingLeft(side).paddingRight(side).paddingBottom(side)
    .paddingInner((n) => (n.depth === 0 ? 8 : TILE_GAP)).round(true)(root as never)
  return ((root as unknown as { children?: GroupNode[] }).children ?? [])
}

/**
 * The field as drawn: every box carries its name. Squarify can give a small page a sliver (measured on a real site:
 * 29 by 333 px for a page of 2 clicks), too narrow for its name, drawn as a bare strip. Such a page joins the box of
 * the other pages and the field is laid out again; when that box itself (or a lone small page) has no room, the
 * smallest page left joins it, so it grows. Until every box is named, or every page is in that one box. Pure.
 */
export function fieldFor(pairs: readonly SearchPairV2[], pageFloor: number, width: number, height: number): { groups: Group[]; nodes: GroupNode[] } {
  const fold = new Set<string>()
  let groups = groupsFor(pairs, pageFloor, fold)
  let nodes = layout(groups, width, height)
  for (let i = 0; i < 200; i++) {
    const nameless = nodes.filter((n) => !headed(n))
    if (!nameless.length) break
    const pages = nameless.filter((n) => !n.data.tail)
    const heads = nodes.filter((n) => !n.data.tail)
    const next = (pages.length ? pages : heads).reduce<GroupNode | null>((a, b) => (a && a.data.v <= b.data.v ? a : b), null)
    if (!next) break
    fold.add(next.data.page)
    groups = groupsFor(pairs, pageFloor, fold)
    nodes = layout(groups, width, height)
  }
  return { groups, nodes }
}

/** How far a pointed tile grows on each side: 2 px on a small tile, up to 4 px on a big one (R187). */
const grow = (w: number, h: number) => Math.max(2, Math.min(4, Math.round(Math.min(w, h) * 0.06)))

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
 * One keyword on one page as a tile: its name where every word fits, its figure and position under it where there is
 * room. Under the pointer a layer inside it grows over the gap, on the block's own ground, with a white outline; the
 * button itself never moves, so what the pointer hits never changes under it. No `title`: no browser tooltip.
 */
function Tile({ pair, v, x, y, w, h, ink, bright, on, onOver, onPick, dim, marked }: {
  pair: SearchPairV2; v: number; x: number; y: number; w: number; h: number; ink: string; bright: boolean; on: boolean
  onOver: () => void; onPick?: () => void; dim: boolean; marked: boolean
}) {
  if (w < 1 || h < 1) return null
  const q = pair.query
  const tone = dim ? DIM_INK : ink
  const lit = bright && !dim
  const need = q.length * 6.4 + 14
  // Two lines only where every word fits its line: a word is never broken.
  const longest = Math.max(...q.split(' ').map((p) => p.length)) * 6.4 + 14
  const wraps = q.includes(' ') && h >= 60 && w >= longest && w * 2 >= need + 24
  const named = h > 26 && (w >= need || wraps)
  const two = named && w < need
  const g = on ? grow(w, h) : 0
  return (
    <button
      type="button"
      aria-label={`${q}, ${formatNumber(v)} clicks to ${pair.path}`}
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
        {named ? <span className={cn('block w-full text-[12px] font-medium leading-tight', two ? 'line-clamp-2' : 'truncate', dim ? 'text-neutral-500' : lit ? 'text-white' : 'text-neutral-200')}>{q}</span> : <span />}
        {named && h > (two ? 62 : 46) && (
          <span className={cn('block truncate text-[11px] tabular-nums leading-tight', dim ? 'text-neutral-600' : lit ? 'text-white/80' : 'text-neutral-400')}>
            {w >= 124 && pair.position != null ? `${formatNumber(v)} · position ${pos(pair.position)}` : formatNumber(v)}
          </span>
        )}
      </span>
    </button>
  )
}

/** A keyword's figures over its pairs: the clicks and the times shown summed, the position weighed by the times shown. */
function keywordOf(pairs: readonly SearchPairV2[], query: string) {
  const own = pairs.filter((p) => p.query === query)
  if (!own.length) return null
  const clicks = own.reduce((a, p) => a + p.clicks, 0)
  const shown = own.reduce((a, p) => a + p.impressions, 0)
  const placed = own.filter((p) => p.position != null && p.impressions > 0)
  const placedShown = placed.reduce((a, p) => a + p.impressions, 0)
  const position = placedShown > 0 ? placed.reduce((a, p) => a + (p.position as number) * p.impressions, 0) / placedShown : null
  const top = [...own].sort((a, b) => b.clicks - a.clicks)[0]
  return { query, clicks, shown, position, page: top.path }
}

const said = (k: { clicks: number; shown: number; position: number | null; page: string }) =>
  `${formatNumber(k.clicks)} ${k.clicks === 1 ? 'click' : 'clicks'}${k.position != null ? ` · position ${pos(k.position)} on Google` : ''} · shown ${formatNumber(k.shown)} times · leads to ${k.page}`

function noneLine(kind: SearchType): string {
  if (kind === 'discover') return "Discover shows pages in people's feeds without a search, so no keyword brought them. Its pages are in the list below."
  if (kind === 'news') return 'Google showed no news results for this site in this period.'
  return 'No keyword brought a click in this period.'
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
  const { data, error, mutate } = useSearchKeywordsByPageV2(s.siteId, s.fieldQuery, s.narrowed ? 'with' : 'without', 2000)
  const pairs = useMemo(() => data?.pairs ?? [], [data])
  const { groups, nodes } = useMemo(() => fieldFor(pairs, small ? 0.034 : 0.017, width, height), [pairs, small, width, height])
  const max = useMemo(() => Math.max(1, ...pairs.map((p) => p.clicks)), [pairs])
  const one = s.keyword
  const ofPage = s.page
  const filtered = s.filters.length > 0
  const these = s.filters.length === 1 ? 'this filter' : 'these filters'

  const hotPair = over ? pairs.find((p) => `${p.path}\u0000${p.query}` === over) ?? null : null
  const hotPage = !hotPair && overPage ? groups.find((g) => g.page === overPage) ?? null : null
  const lit = one ? keywordOf(pairs, one) : null
  const keywords = data?.keywords ?? 0
  const pagesCount = data?.pages ?? 0
  const clicks = data?.clicks ?? 0
  const none = !filtered && data != null && data.pairs_total === 0

  const figure = !data ? null
    : none && s.type !== 'web' ? (s.type === 'discover' ? 'Discover' : s.type === 'news' ? 'News' : s.type === 'video' ? 'Video' : 'Images')
    : hotPair ? hotPair.query
    : hotPage ? hotPage.page
    : one ? one
    : formatNumber(keywords)
  const keywordsWord = keywords === 1 ? 'keyword' : 'keywords'
  const pagesPhrase = `${formatNumber(pagesCount)} ${pagesCount === 1 ? 'page' : 'pages'}`
  const line = !data ? null
    : none ? noneLine(s.type)
    : hotPair ? said({ clicks: hotPair.clicks, shown: hotPair.impressions, position: hotPair.position, page: hotPair.path })
    : hotPage ? `${formatNumber(hotPage.v)} clicks from ${formatNumber(hotPage.children.length)} ${hotPage.children.length === 1 ? 'keyword' : 'keywords'}.${hotPage.children[0] ? ` The biggest is ${hotPage.children[0].pair.query} with ${formatNumber(hotPage.children[0].v)}.` : ''}`
    : one ? (lit ? said(lit) : 'This keyword brought no click in this period.')
    : ofPage ? `${keywordsWord} brought ${formatNumber(clicks)} clicks to ${ofPage}.${data.unclicked ? ` ${formatNumber(data.unclicked)} more ${data.unclicked === 1 ? 'was' : 'were'} shown for it without a click. The list below has ${data.unclicked === 1 ? 'it' : 'them'} too.` : ''}`
    : filtered && data.pairs_total === 0 ? `keywords brought a click with ${these} on.`
    : filtered && s.narrowed ? `${keywords === 1 ? 'keyword fits' : 'keywords fit'} the ${s.filters.length === 1 ? 'filter' : 'filters'} and brought ${formatNumber(clicks)} clicks, to ${pagesPhrase}. Each tile is one keyword, in the box of the page it leads to.`
    : filtered ? `${keywordsWord} without your name brought ${formatNumber(clicks)} clicks, to ${pagesPhrase}, with ${these} on. Each tile is one keyword, in the box of the page it leads to.`
    : `${keywordsWord} without your name brought ${formatNumber(clicks)} clicks from Google, to ${pagesPhrase}. Each tile is one keyword, in the box of the page it leads to.`
  // What a press on the pointed thing would do, said while it is pointed at.
  const canPage = (g: Group) => g.one && ofPage !== g.page
  const hint = hotPair && hotPair.query !== one ? 'Press to filter the page by this keyword.' : hotPage && canPage(hotPage) ? 'Press to filter the page by this page.' : null

  return (
    <section className={cn(FRAME_SURFACE, 'p-6')} data-search-block="keywords-by-page">
      <div className="mb-4 flex min-h-[34px] items-center">
        <span className="text-sm font-medium text-white">{BLOCK_NAME}</span>
      </div>
      <div className={cn(HEADLINE, 'min-w-0')} aria-live="polite">
        {figure != null ? (
          <>
            <div className="flex items-baseline gap-2"><span className="truncate text-2xl font-semibold tabular-nums text-white">{figure}</span></div>
            <p className={HEADLINE_LINE}>{line}</p>
            {hint && <p className="text-xs leading-[1.45] text-neutral-500">{hint}</p>}
          </>
        ) : error ? null : (
          <div className="space-y-2" aria-hidden="true"><div className="h-7 w-24 animate-pulse bg-white/[0.06]" /><div className="h-3 w-80 max-w-full animate-pulse bg-white/[0.04]" /></div>
        )}
      </div>
      <div
        ref={box}
        className="relative w-full select-none"
        style={{ height }}
        onPointerLeave={() => { setOver(null); setOverPage(null) }}
        role="group"
        aria-label="Every keyword as a tile, sized by its clicks, in the box of the page it leads to"
      >
        {nodes.map((g) => {
          const gw = g.x1 - g.x0
          const head = headed(g)
          // A pointed page's frame is lit, and under a keyword's filter the frames that keyword leads to.
          const pageOn = overPage === g.data.page || Boolean(one && g.data.children.some((c) => c.pair.query === one))
          const press = canPage(g.data)
          const fig = formatCompactNumber(g.data.v)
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
                  <span className="truncate text-white">{label}</span>
                  {withFigure && <span className="shrink-0 tabular-nums text-neutral-300">{fig}</span>}
                </Head>
              )}
              {(g.children ?? []).map((t) => {
                const d = t.data
                return (
                  <Tile
                    key={d.key} pair={d.pair} v={d.v} x={t.x0} y={t.y0} w={t.x1 - t.x0} h={t.y1 - t.y0}
                    ink={valueInk(d.v, max)} bright={d.v / max >= 0.2}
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
            {filtered ? `No keyword brought a click with ${these} on.` : s.type === 'discover' ? 'Discover has no keywords.' : s.type === 'news' ? 'No news results in this period.' : 'No keyword brought a click in this period.'}
          </p>
        ) : null}
      </div>
    </section>
  )
}
