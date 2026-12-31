'use client'

// The two blocks under an opened funnel's deck (beta new-funnels, 01-12-2026): who completes it (or who reached the
// pressed step), and where the visitors who left after a step ended their visit. Each keeps one size on every page and
// step, as the dashboard's cards do (R145: 442 px, the body takes the rest, the pager at the foot).

import { useMemo, useState } from 'react'
import { FileText, Funnel as FunnelIcon, House } from '@phosphor-icons/react'
import { Switcher } from '@ciphera-net/facet'
import { CardPager, useCardPage } from '@/components/dashboard/CardPager'
import { CascadeGroup, CascadeRow, RowBar } from '@/components/dashboard/Cascade'
import { DIMENSION_ROW, ROW_NUMBER } from '@/components/dashboard/MetricRowStat'
import { SkeletonLine } from '@/components/skeletons'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorCard } from '@/components/ui/ErrorCard'
import { formatFunnelPct } from '@/components/funnels/FunnelColumns'
import { dimensionValueName } from '@/lib/dimensions/valueName'
import type { DimensionFilter } from '@/lib/filters'
import type { FunnelStats } from '@/lib/api/funnels'
import { useFunnelBreakdown } from '@/lib/swr/dashboard'
import { formatCompactNumber, formatNumber } from '@/lib/utils/format'
import { getFilterValueIcon } from '@/lib/utils/icons'
import { cn } from '@/lib/utils'
import { share, stepName, whoRows } from './model'
import { Own, ownWords } from '@/lib/own-words'

const DASH = '—'
const PER = 6
const DIMS = [
  { value: 'device', label: 'Devices' },
  { value: 'country', label: 'Countries' },
  { value: 'channel', label: 'Channels' },
  { value: 'utm_campaign', label: 'Campaigns' },
]

/** A value as every page names it (R139): devices capitalised, countries by name, an empty value "Unknown". */
export function valueName(dimension: string, value: string): string {
  if (!value || value === 'Unknown' || value === '(unknown)') return 'Unknown'
  return dimensionValueName(dimension, value)
}

export interface BlockRange {
  siteId: string
  start: string
  end: string
  filters?: string
  period?: string
}

/**
 * Who: by one dimension, the people a step kept. With no step pressed, the whole funnel (entered, completed,
 * conversion); with the first step pressed, its share of everyone who entered; with a later step pressed, of those who
 * reached the step before it, the share who reached this one. A press on a row filters the page (R139).
 */
export function WhoBlock({ range, funnelId, stats, step, onFilter }: { range: BlockRange; funnelId: string; stats: FunnelStats; step: number | null; onFilter?: (f: DimensionFilter) => void }) {
  const [dim, setDim] = useState('device')
  const last = stats.steps.length - 1
  const at = step ?? last
  const read = useFunnelBreakdown(range.siteId, funnelId, at, dim, range.start, range.end, range.filters, 0, range.period)
  const before = useFunnelBreakdown(step != null && at > 0 ? range.siteId : '', funnelId, Math.max(0, at - 1), dim, range.start, range.end, range.filters, 0, range.period)
  // F4: an answer is drawn only for the dimension and step it was asked for. While the read kept its previous answer
  // (until 08-12-2026), that drew one dimension's values under another's icons and presses; the guard stays.
  const data = read.data && read.data.dimension === dim && read.data.step === at ? read.data : undefined
  const prior = before.data && before.data.dimension === dim && before.data.step === Math.max(0, at - 1) ? before.data : undefined
  // The step before on its way (it answers apart from this step's read): its column and Went on show the loading mark,
  // never the dash that says nothing was measured. A failed read keeps the dash.
  const priorLoading = step != null && at > 0 && !prior && !before.error
  // A row is what it reads (whoRows): stored values that read the same, `mobile` beside `Mobile`, are one row with their
  // counts added, and the step before is grouped the same way, so a row is compared with its own reading there.
  const rows = useMemo(() => {
    const name = (value: string) => valueName(dim, value)
    const now = whoRows(data?.entries ?? [], name)
    const total = now.reduce((n, r) => n + r.entrants, 0)
    const before = new Map(whoRows(prior?.entries ?? [], name).map((r) => [r.name, r.visitors]))
    return now.map((r) => {
      if (step == null) return { ...r, from: r.entrants as number | null, reached: r.visitors, rate: r.conversion }
      if (at === 0) return { ...r, from: null, reached: r.visitors, rate: share(r.visitors, total) }
      const p = before.get(r.name) ?? null
      return { ...r, from: p, reached: r.visitors, rate: p ? share(r.visitors, p) : null }
    })
  }, [data, prior, at, step, dim])
  const pages = Math.max(1, Math.ceil(rows.length / PER))
  const [page, setPage] = useCardPage(`funnel-who:${funnelId}:${at}:${dim}`, pages)
  const shown = rows.slice((page - 1) * PER, page * PER)
  const max = rows.reduce((m, r) => Math.max(m, r.from ?? r.reached), 0)
  const cols = step == null ? ['Entered', 'Completed', 'Conversion'] : at === 0 ? ['', 'Entered', 'Share'] : [stepName(stats.steps[at - 1].step), stepName(stats.steps[at].step), 'Went on']
  const title = step == null ? 'Who completes' : at === 0 ? <>Who entered at <Own>{stepName(stats.steps[0].step)}</Own></> : <>Who reached <Own>{stepName(stats.steps[at].step)}</Own></>
  return (
    <div className="flex h-[442px] min-w-0 flex-col p-4" data-funnel-block="who">
      <div className="mb-2 shrink-0 text-xs font-medium text-neutral-400">{title}</div>
      <div className="mb-3 overflow-x-auto scrollbar-hide">
        <Switcher size="sm" tone="solid" aria-label="Break down by" options={DIMS} value={dim} onChange={setDim} />
      </div>
      {read.error && !data ? (
        // F5: the error card only when there is nothing to show; a failed refresh keeps the rows (below).
        <div className="flex flex-1 flex-col justify-center"><ErrorCard title="Couldn't load this breakdown" description="The rest of the page is unaffected." onRetry={() => { void read.mutate() }} /></div>
      ) : !data ? (
        <div className="space-y-2" aria-busy="true">{[0, 1, 2, 3].map((i) => <SkeletonLine key={i} className="h-9 w-full" />)}</div>
      ) : rows.length === 0 ? (
        <EmptyState icon={<FunnelIcon />} title="Nobody here in this range" description="No visitor reached this step in the range and filters you picked." className="py-6" />
      ) : (
        <>
          <div className="mb-1 flex items-center justify-end gap-2 text-[11px] font-medium text-neutral-500">
            {cols.map((c, i) => (
              <span key={i} title={c} translate={step != null && at > 0 && i < 2 ? 'no' : undefined} className={cn('w-16 text-right cq-[550px]:w-[84px]', i === 0 && 'hidden')}>
                {/* A step's name heads its column where the column is wide; a narrow list's 64 px column says what it is. */}
                <span className="block truncate cqmax-[549.98px]:hidden">{c}</span>
                <span className="hidden cqmax-[549.98px]:block" translate="yes">{step != null && at > 0 && i === 1 ? 'Reached' : c}</span>
              </span>
            ))}
          </div>
          <CascadeGroup flipKey={`${dim}:${at}:${page}`} className="space-y-2">
            {shown.map((r, i) => {
              const inner = (
                <>
                  <RowBar width={max > 0 ? ((r.from ?? r.reached) / max) * 55 : 0} index={i} />
                  <span className="relative flex min-w-0 flex-1 items-center gap-3 truncate text-sm text-white">
                    <span className="shrink-0 [&_img]:h-4 [&_img]:w-4 [&_svg]:h-4 [&_svg]:w-4">{getFilterValueIcon(dim, r.values[0])}</span>
                    <span className="truncate" translate={ownWords(dim, r.values[0])}>{r.name}</span>
                  </span>
                  <span className="relative ml-4 flex items-center gap-2">
                    <span className="hidden w-16 text-right text-sm tabular-nums text-neutral-500 cq-[550px]:w-[84px]">{priorLoading ? <SkeletonLine className="ml-auto h-3.5 w-10" /> : r.from == null ? DASH : formatCompactNumber(r.from)}</span>
                    <span className="w-16 text-right text-sm tabular-nums text-neutral-400 cq-[550px]:w-[84px]">{formatCompactNumber(r.reached)}</span>
                    <span className="w-16 text-right text-sm font-semibold tabular-nums text-white cq-[550px]:w-[84px]">{priorLoading ? <SkeletonLine className="ml-auto h-4 w-12" /> : r.rate == null ? DASH : formatFunnelPct(r.rate)}</span>
                  </span>
                </>
              )
              return (
                <CascadeRow key={r.name} index={i}>
                  {onFilter ? (
                    <button type="button" onClick={() => onFilter({ dimension: dim, operator: 'is', values: r.values })} title={`Filter the page by ${r.name}`} className={`interactive-row ${DIMENSION_ROW} w-full cursor-pointer text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-orange`}>
                      {inner}
                    </button>
                  ) : (
                    <div className={`interactive-row ${DIMENSION_ROW}`}>{inner}</div>
                  )}
                </CascadeRow>
              )
            })}
          </CascadeGroup>
          <div className="mt-auto space-y-2 pt-3">
            {read.error && <p className="text-[11px] text-neutral-500">{"Couldn't refresh. These are the last numbers loaded."}</p>}
            {pages > 1 && <CardPager page={page} pageCount={pages} onPageChange={setPage} label="segments" />}
          </div>
        </>
      )}
    </div>
  )
}

/** Where the visitors who left after a step ended their visit: the step's own last pages, from its stats. */
export function LeftBlock({ stats, step }: { stats: FunnelStats; step: number }) {
  const here = stats.steps[step]
  const next = stats.steps[step + 1]
  const exits = here?.exit_pages ?? []
  const pages = Math.max(1, Math.ceil(exits.length / PER))
  const [page, setPage] = useCardPage(`funnel-left:${stats.funnel_id}:${step}`, pages)
  const left = here && next ? Math.max(0, here.visitors - next.visitors) : 0
  const title = here && next ? <>Where the {formatCompactNumber(left)} who left after <Own>{stepName(here.step)}</Own> went</> : 'Where people left'
  let body: React.ReactNode
  if (!here) body = null
  else if (!next) body = <p className="text-sm text-neutral-500">The last step: everyone here completed the funnel.</p>
  else if (left === 0) body = <p className="text-sm text-neutral-500">Everyone who reached <Own>{stepName(here.step)}</Own> went on to the next step.</p>
  else if (exits.length === 0) body = <p className="text-sm text-neutral-500">No last pages were recorded for this step in this range.</p>
  else {
    const max = exits[0].visitors
    body = (
      <>
        <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-neutral-500">
          <span>Last page of the visit</span>
          <span className="w-16 text-right cq-[550px]:w-[84px]">Visitors</span>
        </div>
        <CascadeGroup flipKey={`${step}:${page}`} className="space-y-2">
          {exits.slice((page - 1) * PER, page * PER).map((p, i) => (
            <CascadeRow key={p.path} index={i}>
              <div className={`interactive-row ${DIMENSION_ROW}`}>
                <RowBar width={max > 0 ? (p.visitors / max) * 75 : 0} index={i} />
                <span className="relative flex min-w-0 flex-1 items-center gap-3 truncate text-sm text-white">
                  {p.path === '/' ? <House className="h-4 w-4 shrink-0 text-neutral-500" aria-hidden="true" /> : <FileText className="h-4 w-4 shrink-0 text-neutral-500" aria-hidden="true" />}
                  <span className="truncate" title={p.path} translate="no">{p.path}</span>
                </span>
                <span className={cn('relative ml-4 w-16 text-right tabular-nums cq-[550px]:w-[84px]', ROW_NUMBER)}>{formatNumber(p.visitors)}</span>
              </div>
            </CascadeRow>
          ))}
        </CascadeGroup>
        {pages > 1 && <div className="mt-auto pt-3"><CardPager page={page} pageCount={pages} onPageChange={setPage} label="last pages" /></div>}
      </>
    )
  }
  return (
    <div className="flex h-[442px] min-w-0 flex-col p-4" data-funnel-block="left">
      <div className="mb-2 shrink-0 text-xs font-medium text-neutral-400">{title}</div>
      <div className="flex min-h-0 flex-1 flex-col">{body}</div>
    </div>
  )
}
