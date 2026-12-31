'use client'
// The Uptime module's lists (beta uptime-module): a block of the dashboard's own frame, one for one with the Search
// page's lists (components/search/v2/SearchLists.tsx, its ListCard and ListRow): 442 px, seven rows a page with empty
// slots under a short page, the column names the dashboard's SortHead, every number ROW_NUMBER, a row's detail under the
// pointer only, the pager in the middle of a foot that never moves. From the lab's round 3
// (Pulse/docs/data/23-11-2026-uptime-page/lab/round/v3/UptimeLists.tsx), with round 7's `card` frame for a popup: a
// card ends after its rows, and keeps a full page's height only while it pages (R62, R70).
import { useMemo, useState, type ReactNode } from 'react'
import { CardPager, useCardPage } from '@/components/dashboard/CardPager'
import { CascadeGroup, CascadeRow, RowBar } from '@/components/dashboard/Cascade'
import { DIMENSION_ROW, ROW_NUMBER, ROW_STAT } from '@/components/dashboard/MetricRowStat'
import { SortHead, sortRows, type Sort, type SortColumn } from '@/components/dashboard/SortHead'
import { CardFooter } from '@/lib/dashboard/frame'
import { FRAME_CARD, FRAME_CARD_BODY, FRAME_CARD_NAME } from '@/lib/dashboard/frameClasses'
import { cn } from '@/lib/utils'

/** The dashboard blocks' seven rows (components/dashboard/Sources.tsx and Locations.tsx: LIMIT). */
const LIMIT = 7

export interface LRow { key: string; name: string; icon?: ReactNode; bar: number; values: number[]; shown: ReactNode[]; change?: ReactNode; onPress?: () => void; /** The name is the customer's own (lib/own-words). */ own?: 'no' }
export interface LCol { key: string; label: string }
const COLUMN = 'w-14 text-right'
const COLUMN_GAP = 'gap-2'
const OWN_ORDER: Sort<string> = { key: '', dir: 'desc' }
const BY_FIRST = (cols: LCol[]): Sort<string> => ({ key: cols[0].key, dir: 'desc' })
/**
 * A row's detail, where the dashboard rows' share stands and with its motion: hidden at rest, in under the pointer. Unlike
 * a share it is never shown below `md`: a time span ("09:42 to 11:07") or a cause would cut the row's name on a phone.
 */
const REVEAL = 'hidden md:inline md:opacity-0 md:translate-x-3 md:group-hover:opacity-100 md:group-hover:translate-x-0 transition-[opacity,transform] duration-fast md:group-hover:duration-slow ease-in-out'

function ListRow({ row, barOf, index }: { row: LRow; barOf: number; index: number }) {
  return (
    <div className={cn('interactive-row', DIMENSION_ROW, row.onPress && 'cursor-pointer')} data-uptime-row={row.key}>
      {row.onPress && <button type="button" className="absolute inset-0 z-[1] h-full w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-orange" aria-label={`Open ${row.name}`} onClick={row.onPress} data-row-open={row.key} />}
      <RowBar width={barOf} index={index} />
      <div className="relative flex flex-1 items-center gap-3 truncate text-white">
        {row.icon && <span className="flex flex-shrink-0 items-center [&>*]:h-4">{row.icon}</span>}
        <span className="truncate" translate={row.own}>{row.name}</span>
      </div>
      <div className={cn(ROW_STAT, COLUMN_GAP)}>
        {row.change != null && <span className={cn('whitespace-nowrap text-xs font-medium tabular-nums text-neutral-400', REVEAL)}>{row.change}</span>}
        {row.shown.map((figure, j) => <span key={j} className={cn(ROW_NUMBER, COLUMN, 'tabular-nums')}>{figure}</span>)}
      </div>
    </div>
  )
}

export function ListCard({ id, name, head, cols, rows, own = false, label, state, frame = 'block' }: {
  id: string; name: string; cols: LCol[]; rows: LRow[]; own?: boolean; label: string; state: ReactNode | null
  /** Tabs in the name's place (the dashboard's BlockTabs), for a block that holds several lists. */
  head?: ReactNode
  /** `card` draws the list as a popup's card (the funnel editor's: light, 16 px inside, its rows' height). */
  frame?: 'block' | 'card'
}) {
  const card = frame === 'card'
  const [sort, setSort] = useState<Sort<string>>(own ? OWN_ORDER : BY_FIRST(cols))
  const sorted = useMemo(() => (sort.key ? sortRows(rows, sort, (row, key) => row.values[Math.max(0, cols.findIndex((c) => c.key === key))] ?? 0) : rows), [rows, sort, cols])
  const pageCount = Math.max(1, Math.ceil(sorted.length / LIMIT))
  const [page, setPage] = useCardPage(`${id} ${sort.key} ${sort.dir}`, pageCount)
  const shown = sorted.slice((page - 1) * LIMIT, page * LIMIT)
  // A block's foot never moves, so a short page keeps its empty slots; a popup's card on one page has no foot to hold.
  const blanks = !card || pageCount > 1 ? Math.max(0, LIMIT - shown.length) : 0
  // The bars are measured against the whole list, so they stay comparable from page to page (the dashboard's rule).
  const max = rows.reduce((m, r) => Math.max(m, r.bar), 0)
  const columns: SortColumn<string>[] = cols.map((c) => ({ key: c.key, label: c.label, className: COLUMN }))
  return (
    <section className={card ? 'border border-white/[0.08] bg-white/[0.02] p-4' : FRAME_CARD} data-uptime-block={id}>
      <div className={cn('flex items-center justify-between gap-2', card ? 'mb-3' : 'mb-4')}>
        {head ?? <span className={card ? 'text-sm font-medium text-neutral-300' : FRAME_CARD_NAME}>{name}</span>}
        <SortHead columns={columns} sort={sort} onSort={setSort} className={COLUMN_GAP} />
      </div>
      <div className={card ? undefined : FRAME_CARD_BODY}>
        {state ?? (
          <CascadeGroup flipKey={`${id}-${sort.key}-${sort.dir}-${page}`} className="space-y-2">
            {shown.map((r, i) => (
              <CascadeRow key={r.key} index={i}>
                <ListRow row={r} barOf={max > 0 ? (r.bar / max) * 75 : 0} index={i} />
              </CascadeRow>
            ))}
            {Array.from({ length: blanks }).map((_, i) => <div key={`empty-${i}`} className="-mx-2 h-9 px-2" aria-hidden="true" />)}
          </CascadeGroup>
        )}
      </div>
      {card ? (
        <div className="mt-3 flex justify-center"><CardPager page={page} pageCount={pageCount} onPageChange={setPage} label={label} /></div>
      ) : (
        <CardFooter>
          <CardPager page={page} pageCount={pageCount} onPageChange={setPage} label={label} />
        </CardFooter>
      )}
    </section>
  )
}

export const Message = ({ children }: { children: ReactNode }) => <p className="py-10 text-center text-sm text-neutral-500">{children}</p>

/** A state's dot in a row's icon slot: 6 px, centred in the slot's 16 px. */
export function Dot({ color }: { color: string }) {
  return <span className="flex w-4 items-center justify-center"><span className="block h-1.5 w-1.5 rounded-full" style={{ background: color }} /></span>
}
