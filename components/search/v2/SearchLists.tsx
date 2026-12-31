'use client'
// The rebuilt Search page's lists (beta new-search): Keywords (six tabs), Pages, Countries and Devices, each a block of
// the dashboard's own frame, one for one with components/dashboard/Sources.tsx (R183, R185): 442 px on every tab and
// page, seven rows a page with empty slots under a short page, the column names the dashboard's SortHead (a press
// sorts high to low, a second low to high), every number ROW_NUMBER, a row's change against the period before shown
// under the pointer only, the pager in the middle of a foot that never moves (R196, R198: no line beside it). A press
// on a row filters the page by it (R187). One block draws all four lists, so they cannot drift apart.
import { useMemo, useState, type ReactNode } from 'react'
import { BlockTabs } from '@/components/dashboard/BlockTabs'
import { CardPager, useCardPage } from '@/components/dashboard/CardPager'
import { CascadeGroup, CascadeRow, RowBar } from '@/components/dashboard/Cascade'
import { DIMENSION_ROW, ROW_NUMBER, ROW_STAT } from '@/components/dashboard/MetricRowStat'
import { SortHead, sortRows, type Sort, type SortColumn } from '@/components/dashboard/SortHead'
import { CountryFlag, deviceIcon } from '@/components/search/rowPrimitives'
import { CardFooter } from '@/lib/dashboard/frame'
import { FRAME_CARD, FRAME_CARD_BODY, FRAME_CARD_NAME } from '@/lib/dashboard/frameClasses'
import { alpha3CountryName } from '@/lib/dimensions/valueName'
import { formatNumber } from '@/lib/utils/format'
import { guardedPctChange, type PctChangeResult } from '@/lib/utils/pctChange'
import { alpha3ToAlpha2 } from '@/lib/utils/countryCodes'
import { cn } from '@/lib/utils'
import { usePagesTable } from '@/lib/swr/dashboard'
import { useSearchGroupV2, useSearchKeywordsV2 } from '@/lib/swr/searchV2'
import type { KeywordTab, SearchRowV2, SearchType } from '@/lib/api/searchV2'
import { KEYWORD, useSearchState } from './state'
import { SkeletonCard } from '@/components/skeletons'

/** The dashboard blocks' seven rows (components/dashboard/Sources.tsx and Locations.tsx: LIMIT). */
export const LIMIT = 7
const DASH = '—'
const pos = (v: number) => v.toFixed(1)

/** A row of any list: what it prints, and the numbers it is sorted by (one for each column). */
interface LRow { key: string; name: string; icon?: ReactNode; bar: number; values: number[]; shown: ReactNode[]; change?: ReactNode; opens: boolean; /** The name is the customer's own (lib/own-words). */ own?: 'no' }
interface LCol { key: string; label: string }
/** One number column, and the name over it: the same box, as the dashboard's twin columns. */
const COLUMN = 'w-14 text-right'
const COLUMN_GAP = 'gap-2'
/** The order a tab comes in when no column was pressed (the biggest rise first, and so on). */
const OWN_ORDER: Sort<string> = { key: '', dir: 'desc' }
const BY_FIRST = (cols: LCol[]): Sort<string> => ({ key: cols[0].key, dir: 'desc' })
/** A row's change, where the dashboard rows' share stands and with its motion: hidden at rest, in under the pointer, always shown below `md`. */
const REVEAL = 'opacity-100 translate-x-0 md:opacity-0 md:translate-x-3 md:group-hover:opacity-100 md:group-hover:translate-x-0 transition-[opacity,transform] duration-fast md:group-hover:duration-slow ease-in-out'

/** Green up, red down, a grey 0% with no arrow (R136), "new" where there was nothing before: RailDelta's rules at the share's size. */
function changeOf(change: PctChangeResult, fresh = false): ReactNode {
  if (fresh || !change || change.type === 'new') return <span className="text-neutral-400">new</span>
  if (change.value === 0) return <span className="text-neutral-500">0%</span>
  const up = change.value > 0
  return <span className={up ? 'text-green-400' : 'text-red-400'}>{up ? '↑' : '↓'} {Math.abs(change.value)}%</span>
}
const clicksChange = (now: number, before: number | null | undefined) => (before == null ? changeOf(null, true) : changeOf(guardedPctChange(now, before, before, 3)))

/** One row, the dashboard blocks' row: its bar, its icon and name, then the change and the numbers. */
function ListRow({ row, barOf, index, onOpen }: { row: LRow; barOf: number; index: number; onOpen?: (key: string) => void }) {
  const Tag = onOpen && row.opens ? 'button' : 'div'
  return (
    <Tag
      {...(Tag === 'button' ? { type: 'button' as const, onClick: () => onOpen?.(row.key) } : {})}
      className={cn('interactive-row', DIMENSION_ROW, Tag === 'button' && 'cursor-pointer')}
      data-search-row={row.key}
    >
      <RowBar width={barOf} index={index} />
      <div className="relative flex flex-1 items-center gap-3 truncate text-white">
        {row.icon && <span className="flex flex-shrink-0 items-center [&>*]:h-4">{row.icon}</span>}
        <span className="truncate" translate={row.own}>{row.name}</span>
      </div>
      <div className={cn(ROW_STAT, COLUMN_GAP)}>
        {row.change != null && <span className={cn('text-xs font-medium tabular-nums', REVEAL)}>{row.change}</span>}
        {row.shown.map((figure, j) => <span key={j} className={cn(ROW_NUMBER, COLUMN, 'tabular-nums')}>{figure}</span>)}
      </div>
    </Tag>
  )
}

/**
 * A list in the dashboard's frame: its tabs or its name and the sortable column names on one line, seven rows a page,
 * the pager in a foot that never moves. `state` is what stands in the rows' place while there are none to draw.
 */
function ListCard({ id, head, contextKey, cols, rows, own = false, onOpen, label, state }: {
  id: string; head: ReactNode; contextKey: string; cols: LCol[]; rows: LRow[]
  /** The rows come in an order of their own (not the first column's): no column is marked until one is pressed. */
  own?: boolean
  onOpen?: (key: string) => void
  label: string
  state: ReactNode | null
}) {
  const [sorts, setSorts] = useState<Record<string, Sort<string>>>({})
  const sort = sorts[contextKey] ?? (own ? OWN_ORDER : BY_FIRST(cols))
  const sorted = useMemo(() => (sort.key ? sortRows(rows, sort, (row, key) => row.values[Math.max(0, cols.findIndex((c) => c.key === key))] ?? 0) : rows), [rows, sort, cols])
  const pageCount = Math.max(1, Math.ceil(sorted.length / LIMIT))
  const [page, setPage] = useCardPage(`${id} ${contextKey} ${sort.key} ${sort.dir}`, pageCount)
  const shown = sorted.slice((page - 1) * LIMIT, page * LIMIT)
  // The bars are measured against the whole list, so they stay comparable from page to page (the dashboard's rule).
  const max = rows.reduce((m, r) => Math.max(m, r.bar), 0)
  const columns: SortColumn<string>[] = cols.map((c) => ({ key: c.key, label: c.label, className: COLUMN }))
  return (
    <section className={FRAME_CARD} data-search-block={id}>
      <div className="mb-4 flex items-center justify-between gap-2">
        {head}
        <SortHead columns={columns} sort={sort} onSort={(next) => setSorts((was) => ({ ...was, [contextKey]: next }))} className={COLUMN_GAP} />
      </div>
      <div className={FRAME_CARD_BODY}>
        {state ?? (
          <CascadeGroup flipKey={`${id}-${contextKey}-${sort.key}-${sort.dir}-${page}`} className="space-y-2">
            {shown.map((r, i) => (
              <CascadeRow key={r.key} index={i}>
                <ListRow row={r} barOf={max > 0 ? (r.bar / max) * 75 : 0} index={i} onOpen={onOpen} />
              </CascadeRow>
            ))}
            {Array.from({ length: Math.max(0, LIMIT - shown.length) }).map((_, i) => <div key={`empty-${i}`} className="-mx-2 h-9 px-2" aria-hidden="true" />)}
          </CascadeGroup>
        )}
      </div>
      <CardFooter>
        <CardPager page={page} pageCount={pageCount} onPageChange={setPage} label={label} />
      </CardFooter>
    </section>
  )
}

const Name = ({ children }: { children: ReactNode }) => <span className={FRAME_CARD_NAME}>{children}</span>
const Message = ({ children }: { children: ReactNode }) => <p className="py-10 text-center text-sm text-neutral-500">{children}</p>

/** What a block shows while it has no rows: loading, a failure with its retry, or why it is empty. */
function stateOf(data: unknown, error: unknown, retry: () => void, rows: number, empty: string): ReactNode | null {
  if (error && !data) {
    return (
      <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-neutral-500">
        <p>Pulse could not load this list.</p>
        <button type="button" onClick={retry} className="text-xs text-neutral-300 underline-offset-2 hover:text-white hover:underline">Try again</button>
      </div>
    )
  }
  if (!data) return <div className="space-y-2" aria-hidden="true">{Array.from({ length: LIMIT }).map((_, i) => <SkeletonCard key={i} className="h-9" />)}</div>
  return rows ? null : <Message>{empty}</Message>
}

const SEARCH_COLS: LCol[] = [{ key: 'clicks', label: 'Clicks' }, { key: 'position', label: 'Position' }]
const KEYWORD_TABS: { value: KeywordTab; label: string }[] = [
  { value: 'top', label: 'Top' }, { value: 'rising', label: 'Rising' }, { value: 'falling', label: 'Falling' },
  { value: 'new', label: 'New' }, { value: 'lost', label: 'Lost' }, { value: 'name', label: 'Your name' },
]

/** A keyword's row. A Lost keyword had nothing in the period: it reads its figures from the period before. */
function keywordRow(r: SearchRowV2, tab: KeywordTab, filterKeyword: string | null): LRow {
  const lost = tab === 'lost'
  const f = lost && r.before ? r.before : r.now
  const placed = f.position != null
  let change: ReactNode
  let bar = f.clicks
  if (tab === 'rising' || tab === 'falling') {
    const diff = r.now.clicks - (r.before?.clicks ?? 0)
    bar = Math.abs(diff)
    change = <span className={diff > 0 ? 'text-green-400' : diff < 0 ? 'text-red-400' : 'text-neutral-500'}>{diff > 0 ? '+' : diff < 0 ? '−' : ''}{formatNumber(Math.abs(diff))}</span>
  } else if (!lost) {
    change = clicksChange(r.now.clicks, r.before?.clicks)
  }
  return {
    key: r.key, name: r.key, own: 'no', bar,
    values: [f.clicks, placed ? (f.position as number) : -1],
    shown: [formatNumber(f.clicks), placed ? pos(f.position as number) : DASH],
    change,
    // A lost keyword has nothing in the period to filter by, and the keyword the page is filtered by nothing more.
    opens: !lost && r.key !== filterKeyword,
  }
}

/** The keywords: six tabs, seven rows a page, two columns to sort by. A press on a row filters the page by its keyword. */
export function KeywordsCard() {
  const s = useSearchState()
  const [tab, setTab] = useState<KeywordTab>('top')
  const { data, error, mutate } = useSearchKeywordsV2(s.siteId, s.query, tab, 500)
  const rows = useMemo(() => (data?.rows ?? []).map((r) => keywordRow(r, tab, s.keyword)), [data, tab, s.keyword])
  const empty = s.type === 'discover' ? 'Discover shows pages without a search, so it has no keywords.' : s.filters.length ? 'Nothing here under these filters.' : 'No keywords here in this period.'
  return (
    <ListCard
      id="keywords"
      contextKey={`${tab}|${s.type}|${JSON.stringify(s.filters)}`}
      head={<BlockTabs aria-label="Keywords" tabs={KEYWORD_TABS} value={tab} onChange={setTab} />}
      cols={SEARCH_COLS}
      rows={rows}
      // Top and Your name come by clicks; the other tabs in their own order (the biggest rise first, and so on).
      own={tab !== 'top' && tab !== 'name'}
      onOpen={(key) => s.press(KEYWORD, key)}
      label="keywords"
      state={stateOf(data, error, () => { void mutate() }, rows.length, empty)}
    />
  )
}

/** Pulse's own count beside Google's: the people who landed on a page from Google's results. */
const FROM_GOOGLE = 'v2:channel|is|Organic Search,referrer|contains|google'

/**
 * The pages, by clicks, with the visitors Pulse saw land on each from Google. Pulse counts its visitors by page, so
 * they stand beside no filter and beside one page's; under a keyword, a country or a device they cannot be told apart,
 * and the column reads a dash.
 */
export function PagesCard() {
  const s = useSearchState()
  const { data, error, mutate } = useSearchGroupV2(s.siteId, s.query, 'pages', 500)
  const visitorsHold = s.filters.length === 0 || (s.filters.length === 1 && s.page !== null)
  const pulse = usePagesTable(s.siteId, visitorsHold && s.query ? s.query.start : '', visitorsHold && s.query ? s.query.end : '', 500, FROM_GOOGLE)
  const visitors = useMemo(() => new Map((pulse.data?.pages ?? []).map((p) => [p.path, p.visitors])), [pulse.data])
  const rows = useMemo<LRow[]>(() => (data?.rows ?? []).map((r) => {
    const v = visitorsHold && pulse.data ? visitors.get(r.key) ?? 0 : null
    return {
      key: r.key, name: r.key, own: 'no', bar: r.now.clicks,
      values: [r.now.clicks, v ?? -1],
      shown: [formatNumber(r.now.clicks), v == null ? DASH : formatNumber(v)],
      change: clicksChange(r.now.clicks, r.before?.clicks),
      opens: s.page !== r.key,
    }
  }), [data, visitorsHold, pulse.data, visitors, s.page])
  return (
    <ListCard
      id="pages"
      contextKey={`${s.type}|${JSON.stringify(s.filters)}`}
      head={<Name>Pages</Name>}
      cols={[{ key: 'clicks', label: 'Clicks' }, { key: 'visitors', label: 'Visitors' }]}
      rows={rows}
      onOpen={(key) => s.press('page', key)}
      label="pages"
      state={stateOf(data, error, () => { void mutate() }, rows.length, s.filters.length ? 'Nothing here under these filters.' : 'No pages here in this period.')}
    />
  )
}

type Place = 'countries' | 'devices'
const KIND: Record<Place, 'country' | 'device'> = { countries: 'country', devices: 'device' }
const deviceName = (d: string) => d.charAt(0).toUpperCase() + d.slice(1).toLowerCase()
/** A row's value as the page's filter holds it: a country by its two letters, a device in lowercase. */
const placeValue = (kind: 'country' | 'device', key: string) => (kind === 'country' ? alpha3ToAlpha2(key) ?? key.toUpperCase() : key.toLowerCase())

/**
 * What the Countries or the Devices block says when it has no row. Google gives Discover no device split, so under
 * Discover the Devices block says that, filters or not (R206). Pure.
 */
export function placeEmpty(view: Place, type: SearchType, filtered: boolean): string {
  if (view === 'devices' && type === 'discover') return 'Google does not split Discover by device.'
  return filtered ? 'Nothing here under these filters.' : 'Nothing here in this period.'
}

/** The countries (their flags) or the devices (their icons) as one block. A press filters the page by the row. */
export function PlaceCard({ view, name }: { view: Place; name: string }) {
  const s = useSearchState()
  const kind = KIND[view]
  const { data, error, mutate } = useSearchGroupV2(s.siteId, s.query, view, 500)
  const rows = useMemo<LRow[]>(() => {
    // A row that is the filter already has nothing more to filter by.
    const isFilter = (key: string) => s.filters.some((f) => f.dimension === kind && f.operator === 'is' && f.values.length === 1 && f.values[0].toLowerCase() === placeValue(kind, key).toLowerCase())
    return (data?.rows ?? []).map((r) => {
      const Icon = view === 'devices' ? deviceIcon(r.key) : null
      const placed = r.now.position != null
      return {
        key: r.key,
        name: view === 'countries' ? alpha3CountryName(r.key) : deviceName(r.key),
        icon: Icon ? <Icon className="h-4 w-4 text-neutral-400" aria-hidden="true" /> : <CountryFlag alpha3={r.key} />,
        bar: r.now.clicks,
        values: [r.now.clicks, placed ? (r.now.position as number) : -1],
        shown: [formatNumber(r.now.clicks), placed ? pos(r.now.position as number) : DASH],
        change: clicksChange(r.now.clicks, r.before?.clicks),
        opens: !isFilter(r.key),
      }
    })
  }, [data, view, kind, s.filters])
  return (
    <ListCard
      id={view}
      contextKey={`${s.type}|${JSON.stringify(s.filters)}`}
      head={<Name>{name}</Name>}
      cols={SEARCH_COLS}
      rows={rows}
      onOpen={(key) => s.press(kind, placeValue(kind, key))}
      label={view}
      state={stateOf(data, error, () => { void mutate() }, rows.length, placeEmpty(view, s.type, s.filters.length > 0))}
    />
  )
}

/** The four lists in two rows: the keywords beside the pages, the countries beside the devices. */
export function SearchLists() {
  return (
    <>
      <div className="grid gap-6 lg:grid-cols-2">
        <KeywordsCard />
        <PagesCard />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <PlaceCard view="countries" name="Countries" />
        <PlaceCard view="devices" name="Devices" />
      </div>
    </>
  )
}
