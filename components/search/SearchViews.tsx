'use client'

import { useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react'
import { useSearchParams } from 'next/navigation'
import { useQueryParamsWriter } from '@/lib/hooks/useQueryParamsWriter'
import { motion, AnimatePresence } from 'framer-motion'
import { CaretDown, MagnifyingGlass, FileText, CalendarBlank } from '@phosphor-icons/react'
import { DURATION_FAST, EASE_APPLE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { useGSCTopQueries, useGSCTopPages, useGSCDailyTotals, useGSCQueryPages } from '@/lib/swr/dashboard'
import { BlockTabs } from '@/components/dashboard/BlockTabs'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorCard } from '@/components/ui/ErrorCard'
import { NewQueriesChip } from './NewQueriesChip'
import { QueryExpansion, PageExpansion } from './SearchExpansion'
import { CountriesView, DevicesView, OpportunitiesView } from './SearchSimpleViews'
import {
  RowBar,
  StandardMetrics,
  StandardHeader,
  Pagination,
  ViewBody,
  useClampPage,
  ViewSkeleton,
  stripProtocol,
  parseSort,
  serializeSort,
  sortRows,
  SortHorizonNote,
  SORT_FETCH,
  barShares,
  type SortCol,
  type SortState,
} from './rowPrimitives'

// ---------------------------------------------------------------------------
// Six views, one table system. Queries · Pages · Countries · Devices · Days ·
// Opportunities behind a single Segmented control, URL-synced (?view=/?p=/
// ?expand=/?s=). Queries/Pages rows expand (aria-expanded, Enter/Space, ↑/↓,
// focus ring); each expanded row's drill-down is SWR-keyed on its own key so
// the old shared-state race is gone. ?p= and ?expand= drop on any range or
// view change; ?s= (column sort) survives view switches since every view
// shares the metric columns.
//
// Sorting is client-side over the top SORT_FETCH rows (the API caps limit at
// 200 and only orders by clicks) — an active sort switches the fetch to one
// 200-row page and paginates the sorted slice locally.
// ---------------------------------------------------------------------------

// 25 a page, as the Visitors list: a page of 50 rows was up to 1,944 px of one table (03-12-2026).
const PAGE_SIZE = 25

const VIEWS = ['queries', 'pages', 'countries', 'devices', 'days', 'opportunities'] as const
type View = (typeof VIEWS)[number]

// The views as the dashboard blocks' tabs (03-12-2026): words only, the open one orange, and one menu tab where the
// strip does not fit (R163). They were the large control with an icon each, which scrolled 277 px on a phone with
// three views out of sight.
const VIEW_TABS: { value: View; label: string }[] = [
  { value: 'queries', label: 'Queries' },
  { value: 'pages', label: 'Pages' },
  { value: 'countries', label: 'Countries' },
  { value: 'devices', label: 'Devices' },
  { value: 'days', label: 'Days' },
  { value: 'opportunities', label: 'Opportunities' },
]

function parseView(raw: string | null): View {
  return VIEWS.includes(raw as View) ? (raw as View) : 'queries'
}

function parsePageIndex(raw: string | null): number {
  const n = raw ? Number.parseInt(raw, 10) : 0
  return Number.isFinite(n) && n > 0 ? n : 0
}

interface RangeProps {
  siteId: string
  dateRange: { start: string; end: string }
}
export interface SortProps {
  sort: SortState | null
  onSort: (col: SortCol) => void
}
interface ExpandableProps extends RangeProps, SortProps {
  page: number
  setPage: (p: number) => void
  expand: string | null
  toggleExpand: (key: string) => void
}

// ─── Expandable rows (Queries / Pages) ───────────────────────────

interface ExpRow {
  key: string
  label: string
  title: string
  clicks: number
  impressions: number
  ctr: number
  position: number
}

function ExpandableRows({
  rows,
  shareOf,
  expand,
  toggleExpand,
  renderExpansion,
}: {
  rows: ExpRow[]
  /** Each row's bar (barShares): the figure the list is ordered by. */
  shareOf: (row: ExpRow) => number
  expand: string | null
  toggleExpand: (key: string) => void
  renderExpansion: (row: ExpRow) => React.ReactNode
}) {
  const listRef = useRef<HTMLDivElement>(null)

  // ↑/↓ move focus between row buttons; the native <button> handles Enter/Space.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const idxRaw = (e.target as HTMLElement).dataset?.rowIndex
    if (idxRaw === undefined) return
    e.preventDefault()
    const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>('button[data-row-index]')
    if (!buttons || buttons.length === 0) return
    let idx = Number.parseInt(idxRaw, 10) + (e.key === 'ArrowDown' ? 1 : -1)
    idx = Math.max(0, Math.min(buttons.length - 1, idx))
    buttons[idx]?.focus()
  }

  return (
    <div ref={listRef} onKeyDown={onKeyDown}>
      {rows.map((row, i) => {
        const isExpanded = expand === row.key
        return (
          <div key={row.key} className="border-b border-border/60 last:border-b-0">
            <button
              type="button"
              data-row-index={i}
              aria-expanded={isExpanded}
              onClick={() => toggleExpand(row.key)}
              className="relative flex h-9 w-full items-center px-3 text-left transition-colors duration-fast ease-apple hover:bg-neutral-800/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-orange"
            >
              <RowBar share={shareOf(row)} />
              <CaretDown
                className={cn(
                  'relative mr-2 h-3.5 w-3.5 shrink-0 text-neutral-500 transition-transform duration-fast ease-apple',
                  isExpanded ? 'rotate-0' : '-rotate-90',
                )}
              />
              <span className="relative min-w-0 flex-1 truncate text-sm text-white" title={row.title}>
                {row.label}
              </span>
              <StandardMetrics clicks={row.clicks} impressions={row.impressions} ctr={row.ctr} position={row.position} />
            </button>
            <AnimatePresence initial={false}>
              {isExpanded && (
                <motion.div
                  key="exp"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: DURATION_FAST, ease: EASE_APPLE }}
                  className="overflow-hidden"
                >
                  {renderExpansion(row)}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )
      })}
    </div>
  )
}

/**
 * A search opened that is not on the list's page in view: one picked from the new searches, which are rarely among
 * the first rows by clicks, or one an address names. It opens above the list with its figures summed from its pages
 * (03-12-2026, S-F6: the pick opened nothing unless the search was on the page in view).
 */
function PickedQuery({ siteId, dateRange, query, toggleExpand }: RangeProps & { query: string; toggleExpand: (key: string) => void }) {
  const { data, error, mutate } = useGSCQueryPages(siteId, query, dateRange.start, dateRange.end)
  if (!data && error) {
    return (
      <div className="border-b border-border" data-search-picked="">
        <ErrorCard title="Couldn't load this search" description={query} onRetry={() => { void mutate() }} className="py-6" />
      </div>
    )
  }
  if (!data) return <ViewSkeleton rows={1} />
  const pages = data.pages ?? []
  const clicks = pages.reduce((n, p) => n + p.clicks, 0)
  const impressions = pages.reduce((n, p) => n + p.impressions, 0)
  const position = impressions > 0 ? pages.reduce((n, p) => n + p.position * p.impressions, 0) / impressions : 0
  return (
    <div className="border-b border-border" data-search-picked="">
      <div className="px-3 pt-2 text-[11px] text-neutral-500">Picked search</div>
      <ExpandableRows
        rows={[{ key: query, label: query, title: query, clicks, impressions, ctr: impressions > 0 ? clicks / impressions : 0, position }]}
        // One row has nothing to compare its bar with.
        shareOf={() => 0}
        expand={query}
        toggleExpand={toggleExpand}
        renderExpansion={(row) => <QueryExpansion siteId={siteId} start={dateRange.start} end={dateRange.end} query={row.key} />}
      />
    </div>
  )
}

function QueriesView({ siteId, dateRange, page, setPage, expand, toggleExpand, sort, onSort }: ExpandableProps) {
  const sorted = sort != null
  const { data, error, isLoading, mutate } = useGSCTopQueries(
    siteId, dateRange.start, dateRange.end,
    sorted ? SORT_FETCH : PAGE_SIZE,
    sorted ? 0 : page * PAGE_SIZE,
  )
  const allRows: ExpRow[] = (data?.queries ?? []).map((r) => ({
    key: r.query, label: r.query, title: r.query, clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position,
  }))
  const rows = sorted ? sortRows(allRows, sort).slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE) : allRows
  const total = data?.total ?? 0
  useClampPage(page, PAGE_SIZE, sorted ? Math.min(total, SORT_FETCH) : total, !!data && !error, setPage)
  const picked = expand && data && !rows.some((r) => r.key === expand) ? expand : null
  return (
    <>
      {/* Keyed by the search: its read keeps the previous answer while loading, which must never sit under another name. */}
      {picked && <PickedQuery key={picked} siteId={siteId} dateRange={dateRange} query={picked} toggleExpand={toggleExpand} />}
      <StandardHeader label="Query" sort={sort} onSort={onSort} term="search_row_tables" />
      <ViewBody
        isLoading={isLoading}
        hasData={!!data}
        error={error}
        isEmpty={rows.length === 0}
        emptyNode={<EmptyState icon={<MagnifyingGlass />} title="No queries in this period" description="Try a wider date range once Search Console has synced more data." className="py-10" />}
        footer={
          <>
            {sorted && <SortHorizonNote total={total} label="queries" />}
            <Pagination page={page} pageSize={PAGE_SIZE} total={sorted ? Math.min(total, SORT_FETCH) : total} onPage={setPage} label="queries" />
          </>
        }
        onRetry={() => { void mutate() }}
      >
        <ExpandableRows
          rows={rows}
          shareOf={barShares(rows, sort)}
          expand={expand}
          toggleExpand={toggleExpand}
          renderExpansion={(row) => <QueryExpansion siteId={siteId} start={dateRange.start} end={dateRange.end} query={row.key} />}
        />
      </ViewBody>
    </>
  )
}

function PagesView({ siteId, dateRange, page, setPage, expand, toggleExpand, sort, onSort }: ExpandableProps) {
  const sorted = sort != null
  const { data, error, isLoading, mutate } = useGSCTopPages(
    siteId, dateRange.start, dateRange.end,
    sorted ? SORT_FETCH : PAGE_SIZE,
    sorted ? 0 : page * PAGE_SIZE,
  )
  const allRows: ExpRow[] = (data?.pages ?? []).map((r) => ({
    key: r.page, label: stripProtocol(r.page), title: stripProtocol(r.page), clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position,
  }))
  const rows = sorted ? sortRows(allRows, sort).slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE) : allRows
  const total = data?.total ?? 0
  useClampPage(page, PAGE_SIZE, sorted ? Math.min(total, SORT_FETCH) : total, !!data && !error, setPage)
  return (
    <>
      <StandardHeader label="Page" sort={sort} onSort={onSort} term="search_row_tables" />
      <ViewBody
        isLoading={isLoading}
        hasData={!!data}
        error={error}
        isEmpty={rows.length === 0}
        emptyNode={<EmptyState icon={<FileText />} title="No pages in this period" description="Try a wider date range once Search Console has synced more data." className="py-10" />}
        footer={
          <>
            {sorted && <SortHorizonNote total={total} label="pages" />}
            <Pagination page={page} pageSize={PAGE_SIZE} total={sorted ? Math.min(total, SORT_FETCH) : total} onPage={setPage} label="pages" />
          </>
        }
        onRetry={() => { void mutate() }}
      >
        <ExpandableRows
          rows={rows}
          shareOf={barShares(rows, sort)}
          expand={expand}
          toggleExpand={toggleExpand}
          renderExpansion={(row) => <PageExpansion siteId={siteId} start={dateRange.start} end={dateRange.end} page={row.key} />}
        />
      </ViewBody>
    </>
  )
}

// ─── Days (the per-date dimension — GSC's "Dates" table) ─────────

interface DaysProps extends RangeProps, SortProps {
  page: number
  setPage: (p: number) => void
}

function DaysView({ siteId, dateRange, page, setPage, sort, onSort }: DaysProps) {
  const { data, error, isLoading, mutate } = useGSCDailyTotals(siteId, dateRange.start, dateRange.end)

  const rows = useMemo(() => {
    // * Normalize at the boundary: CTR derives exactly from the two count
    // * fields (immune to an older backend that omits it — undefined would
    // * render NaN%), and a missing position becomes an explicit null.
    const daily = (data?.daily_totals ?? []).map((r) => ({
      ...r,
      ctr: r.impressions > 0 ? r.clicks / r.impressions : 0,
      position: r.position ?? null,
    }))
    // * Default order: most recent day first, like Search Console's own table.
    const base = [...daily].reverse()
    return sortRows(base, sort)
  }, [data, sort])

  useClampPage(page, PAGE_SIZE, rows.length, !!data && !error, setPage)
  const pageRows = rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)
  const shareOf = barShares(rows, sort)

  return (
    <>
      <StandardHeader label="Date" sort={sort} onSort={onSort} term="search_days_view" />
      <ViewBody
        isLoading={isLoading}
        hasData={!!data}
        error={error}
        isEmpty={rows.length === 0}
        emptyNode={<EmptyState icon={<CalendarBlank />} title="No days in this period" description="Google reports Search data about two days late. Try a wider range." className="py-10" />}
        footer={<Pagination page={page} pageSize={PAGE_SIZE} total={rows.length} onPage={setPage} label="days" />}
        onRetry={() => { void mutate() }}
      >
        {pageRows.map((row) => {
          const label = new Date(row.date + 'T00:00:00').toLocaleDateString('en-GB', {
            weekday: 'short', day: 'numeric', month: 'short',
          })
          return (
            <div
              key={row.date}
              className="relative flex h-9 items-center px-3 transition-colors duration-fast ease-apple hover:bg-neutral-800/60"
            >
              <RowBar share={shareOf(row)} />
              <span className="relative min-w-0 flex-1 truncate text-sm text-white" title={row.date}>
                {label}
              </span>
              <StandardMetrics clicks={row.clicks} impressions={row.impressions} ctr={row.ctr} position={row.position} />
            </div>
          )
        })}
      </ViewBody>
    </>
  )
}

// ─── Orchestrator ────────────────────────────────────────────────

export default function SearchViews({ siteId, dateRange }: RangeProps) {
  const searchParams = useSearchParams()
  // * Shared writer — ?view=/?p=/?expand=/?s= must not clobber the page's
  // * ?period=/?g= or the panel's ?m= when two writes race one router commit.
  const updateParams = useQueryParamsWriter()

  const view = parseView(searchParams.get('view'))
  const page = parsePageIndex(searchParams.get('p'))
  // URLSearchParams decodes on read and encodes on write, so this is the raw
  // query/page string — compared directly against a row's key.
  const expand = searchParams.get('expand')
  const sort = parseSort(searchParams.get('s'))

  const setView = useCallback((v: View) => updateParams({ view: v === 'queries' ? null : v, p: null, expand: null }), [updateParams])
  // A new page closes the opened row: a row opened on one page would otherwise pin itself above the next (PickedQuery).
  const setPage = useCallback((p: number) => updateParams({ p: p <= 0 ? null : String(p), expand: null }), [updateParams])
  const toggleExpand = useCallback((key: string) => updateParams({ expand: expand === key ? null : key }), [updateParams, expand])
  const pickNewQuery = useCallback((query: string) => updateParams({ view: null, expand: query, p: null }), [updateParams])

  // * Header click cycles a column: desc → asc → off; a different column
  // * starts fresh at desc. Sorting re-ranks the whole fetch, so ?p= resets.
  const onSort = useCallback(
    (col: SortCol) => {
      let next: SortState | null
      if (sort?.col !== col) next = { col, dir: 'desc' }
      else if (sort.dir === 'desc') next = { col, dir: 'asc' }
      else next = null
      updateParams({ s: serializeSort(next), p: null })
    },
    [sort, updateParams],
  )

  // The range is owned by the page's useUrlDateRange and preserves other params
  // on change, so drop ?p= / ?expand= here when the range actually changes.
  const rangeKey = `${dateRange.start}:${dateRange.end}`
  const prevRangeKey = useRef(rangeKey)
  useEffect(() => {
    if (prevRangeKey.current === rangeKey) return
    prevRangeKey.current = rangeKey
    if (searchParams.has('p') || searchParams.has('expand')) updateParams({ p: null, expand: null })
  }, [rangeKey, searchParams, updateParams])

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <BlockTabs aria-label="Search view" tabs={VIEW_TABS} value={view} onChange={setView} className="min-w-0 flex-1" />
        <NewQueriesChip siteId={siteId} start={dateRange.start} end={dateRange.end} onPick={pickNewQuery} />
      </div>

      <div className="overflow-hidden rounded-none border border-border bg-card">
        {view === 'queries' && <QueriesView siteId={siteId} dateRange={dateRange} page={page} setPage={setPage} expand={expand} toggleExpand={toggleExpand} sort={sort} onSort={onSort} />}
        {view === 'pages' && <PagesView siteId={siteId} dateRange={dateRange} page={page} setPage={setPage} expand={expand} toggleExpand={toggleExpand} sort={sort} onSort={onSort} />}
        {view === 'countries' && <CountriesView siteId={siteId} dateRange={dateRange} page={page} setPage={setPage} sort={sort} onSort={onSort} />}
        {view === 'devices' && <DevicesView siteId={siteId} dateRange={dateRange} sort={sort} onSort={onSort} />}
        {view === 'days' && <DaysView siteId={siteId} dateRange={dateRange} page={page} setPage={setPage} sort={sort} onSort={onSort} />}
        {view === 'opportunities' && <OpportunitiesView siteId={siteId} dateRange={dateRange} page={page} setPage={setPage} />}
      </div>
    </div>
  )
}
