'use client'
// The Bots widget (the beta bots-widget; picked in the round of 01-12-2026, plan
// Pulse/docs/plans/01-12-2026-bots-widget-plan.md): what the bot filter kept out of the site's numbers over the
// dashboard's own range, in the overview tiles' grammar (EventTile's shell: an icon and a name, the change on the
// right, one figure, a line of context, the Pages page's day bars along the floor).
//   Small  the page views kept out, their share of all page views, the change, a bar per day
//   Wide   the same on the left, the four biggest reasons on the right in the blocks' rows
// One unit: a page view turned away as it arrived and a page view of a visit filtered after it ended are both page
// views kept out, so they add up and compare with the dashboard's page views.
import type { ReactNode } from 'react'
import { Robot } from '@phosphor-icons/react'
import DayBars from '@/components/pages/list/DayBars'
import { bucketsFor, hourName } from '@/components/pages/list/buckets'
import { RailDelta } from '@/components/funnels/FunnelRail'
import { CascadeGroup, CascadeRow, RowBar } from '@/components/dashboard/Cascade'
import { DIMENSION_ROW, MetricRowStat } from '@/components/dashboard/MetricRowStat'
import { ApiError } from '@/lib/api/client'
import { getBotFilterRange, type BotFilterRange } from '@/lib/api/botFilterRange'
import { keptOut, topReasons } from '@/lib/bot-filter'
import { FRAME_SURFACE } from '@/lib/dashboard/frame'
import { todayIn } from '@/lib/import/core/dates'
import { useSiteSWR } from '@/lib/swr/site-read'
import { formatCompactNumber } from '@/lib/utils/format'
import { pctChange } from '@/lib/utils/pctChange'
import type { FrameCtx } from './registry'
import type { WidgetSize } from './store'

const PAGE_VIEWS = { one: 'page view', many: 'page views' }
/** Wide's reasons: the four biggest. */
const REASONS = 4

/** A failed read is tried again only when it may pass next time: a network fault or a server error, never a 404. */
const retryable = (e: unknown) => !(e instanceof ApiError) || e.status === 0 || e.status >= 500

function useBotRange(ctx: FrameCtx) {
  return useSiteSWR<BotFilterRange>(
    ctx.siteId, 'customer',
    (siteKey) => (ctx.isLive ? null : ['botFilterRange', siteKey, ctx.dateRange.start, ctx.dateRange.end, ctx.period]),
    (ref) => getBotFilterRange(ref, ctx.dateRange.start, ctx.dateRange.end, ctx.period),
    { revalidateOnFocus: false, dedupingInterval: 60_000, shouldRetryOnError: retryable, errorRetryCount: 3 },
  )
}

const pct = (n: number) => `${n >= 10 || n === 0 ? Math.round(n) : n.toFixed(1)}%`
const dayName = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })

/**
 * Whether the share of all page views can be said: only when both sides cover the same page views. Not under a
 * filter (the dashboard's page views are filtered, what was kept out never had the dimension), not over imported days
 * (those page views came from another tool, which kept nothing out here), and not when the turned-away page views
 * count only from a later day.
 */
export function shareOf(data: BotFilterRange, ctx: Pick<FrameCtx, 'rangeTotals' | 'filtersParam' | 'dashboard'>): number | null {
  if (data.turned_away_since || ctx.filtersParam || ctx.dashboard?.imported?.included) return null
  const kept = keptOut(data)
  const all = kept + ctx.rangeTotals.pageviews
  return all > 0 ? (kept / all) * 100 : null
}

function Shell({ size, children }: { size: WidgetSize; children: ReactNode }) {
  return (
    <div
      className={`${FRAME_SURFACE} group relative flex h-full min-h-[164px] min-w-0 flex-col overflow-hidden px-6 pt-5 transition-colors duration-fast ease-apple hover:border-white/[0.16]`}
      data-bots-widget=""
      data-bots-size={size}
    >
      {children}
    </div>
  )
}

function Header({ right }: { right?: ReactNode }) {
  return (
    <div className="relative z-10 flex items-center justify-between gap-2">
      <span className="flex min-w-0 items-center gap-2 text-[13px] text-neutral-400 transition-colors duration-fast ease-apple group-hover:text-white">
        <Robot className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="truncate">Bots</span>
      </span>
      {right}
    </div>
  )
}

const LINE = 'relative z-10 mt-0.5 truncate text-[11px] text-neutral-500'

/** The biggest reasons in the blocks' rows: a bar for each one's share of what was kept out, its count, the share on hover. */
function ReasonRows({ data, total }: { data: BotFilterRange; total: number }) {
  const shown = topReasons(data.rules, REASONS)
  return (
    <CascadeGroup flipKey={shown.map((r) => r.key).join(',')} className="space-y-0.5">
      {shown.map((r, i) => (
        <CascadeRow key={r.key} index={i}>
          <div className={`interactive-row ${DIMENSION_ROW}`} title={r.caption} data-bots-reason={r.key}>
            <RowBar width={total > 0 ? (r.pageViews / total) * 75 : 0} index={i} />
            <div className="relative flex min-w-0 flex-1 items-center gap-3 truncate text-white">
              <span className="truncate">{r.label}</span>
            </div>
            <MetricRowStat row={{ visitors: r.pageViews, pageviews: r.pageViews }} totals={{ visitors: total, pageviews: total }} />
          </div>
        </CascadeRow>
      ))}
    </CascadeGroup>
  )
}

/**
 * A bar for each day of the range, or each hour of a one-day range. A range that ends now stops at the hour now in
 * the site's time: the hours are named YYYY-MM-DDTHH, so a rolling 24 hours keeps yesterday's later hours.
 */
function Days({ ctx, data }: { ctx: FrameCtx; data: BotFilterRange }) {
  const tz = ctx.site?.timezone
  const today = tz ? todayIn(tz) : null
  const live = today !== null && data.end === today
  if (data.interval === 'hour') {
    const nowHour = live && tz ? new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: tz }).format(new Date()) : null
    const shown = nowHour === null ? data.days : data.days.filter((d) => d.date <= `${today}T${nowHour}`)
    return <DayBars values={shown.map(keptOut)} hours={shown.map((d) => hourName(Number(d.date.slice(11, 13))))} kind="day" buckets={[]} live={live} height={40} unit={PAGE_VIEWS} className="w-full" />
  }
  const { kind, buckets } = bucketsFor(data.start, data.days.length, 42)
  return <DayBars values={data.days.map(keptOut)} kind={kind} buckets={buckets} live={live} height={40} unit={PAGE_VIEWS} className="w-full" />
}

export function BotsWidget({ ctx, size }: { ctx: FrameCtx; size: WidgetSize }) {
  const { data, error, available } = useBotRange(ctx)
  // A share link whose team no longer has the beta: the server answers as unmounted, and the widget draws nothing.
  if (available === false || (error instanceof ApiError && error.status === 404)) return null
  if (!data) {
    return (
      <Shell size={size}>
        <Header />
        <div className="relative z-10 mt-0.5 text-xl font-semibold tabular-nums text-white" data-tile-value="">—</div>
        <div className={LINE} data-tile-context="">{error ? "Couldn't load what was kept out." : ' '}</div>
      </Shell>
    )
  }
  const kept = keptOut(data)
  const share = shareOf(data, ctx)
  const change = data.previous ? pctChange(kept, keptOut(data.previous)) : null
  const context = kept === 0 && !data.turned_away_since
    ? 'Nothing was kept out in this range.'
    : share === null ? 'page views kept out' : `page views kept out · ${pct(share)} of all page views`
  const head = <Header right={change ? <RailDelta change={change} invert /> : null} />
  const figure = <div className="relative z-10 mt-0.5 text-xl font-semibold tabular-nums text-white" data-tile-value="">{formatCompactNumber(kept)}</div>
  const line = (
    <>
      <div className={LINE} data-tile-context="">{context}</div>
      {data.turned_away_since && (
        // The turned-away page views are kept 90 days: a range that starts earlier counts them from that day only.
        <div className={LINE} data-bots-note="">Turned-away page views count from {dayName(data.turned_away_since)}.</div>
      )}
    </>
  )
  const days = kept > 0 ? <div className="relative z-10 mt-auto pb-4" data-bots-days=""><Days ctx={ctx} data={data} /></div> : null

  if (size === 'm') {
    return (
      <Shell size={size}>
        <div className="relative z-10 grid h-full grid-cols-2 gap-6">
          <div className="flex min-w-0 flex-col">{head}{figure}{line}{days}</div>
          <div className="min-w-0 pt-1"><ReasonRows data={data} total={kept} /></div>
        </div>
      </Shell>
    )
  }
  return (
    <Shell size={size}>
      {head}{figure}{line}{days}
    </Shell>
  )
}
