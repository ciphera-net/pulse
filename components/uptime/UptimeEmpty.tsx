'use client'

import { TermInfoTip } from '@/components/dashboard/MetricInfoTip'
import { Ghost, SkeletonNote, type Note } from '@/components/ui/SkeletonNote'
import { GhostBar, GhostChart, GhostFigure, GhostRows } from '@/components/ui/ghost'
import { cn } from '@/lib/utils'
import { RAIL_W } from './UptimePanel'
import { UPTIME_DEFAULT_ACTIVE, UPTIME_METRIC_LABEL, UPTIME_METRIC_ORDER } from './uptimeMetrics'

// The Uptime page before monitoring has started, with the setup flow's beta (look E1, components/ui/SkeletonNote): the
// availability panel, the incidents and the recent checks as the page draws them once it runs, every value a bar and
// every strip a neutral shape, and the note on the panel. The page's title stays above it as it is; the date control
// and "Disable monitoring" are left out (nothing runs yet).

const CARD = 'rounded-none border border-border bg-card'
/** A card's head, as IncidentsTable and RecentChecks draw it. */
const HEAD = 'flex h-10 items-center justify-between border-b border-border px-4'

export default function UptimeEmpty({ note }: { note: Note }) {
  return (
    <div data-uptime-empty="">
      <SkeletonNote note={note}>
        <div className={CARD} data-uptime-panel-ghost="">
          {UPTIME_METRIC_ORDER.map((key) =>
            UPTIME_DEFAULT_ACTIVE.includes(key) ? (
              <div key={key} className="flex items-stretch border-t border-border first:border-t-0">
                <div className={cn(RAIL_W, 'relative flex shrink-0 flex-col justify-center border-r border-border px-4 py-3')}>
                  <span className="absolute bottom-0 left-0 top-0 w-[2px] bg-brand-orange" />
                  <span className="text-sm text-neutral-400">{UPTIME_METRIC_LABEL[key]}</span>
                  <GhostFigure />
                  <GhostBar className="mt-2 h-2 w-12" />
                </div>
                <div className="relative min-w-0 flex-1 px-1 py-3">
                  <GhostChart className="h-16" />
                </div>
              </div>
            ) : (
              <div key={key} className="flex h-11 items-stretch border-t border-border">
                <span className={cn(RAIL_W, 'flex shrink-0 items-center justify-between gap-2 border-r border-border px-4')}>
                  <span className="truncate text-sm text-neutral-500">{UPTIME_METRIC_LABEL[key]}</span>
                  <GhostBar className="h-2 w-7" />
                </span>
                <span className="flex items-center px-4 text-xs text-neutral-600">Show</span>
              </div>
            ),
          )}
          <div className="flex border-t border-border">
            <div className={cn(RAIL_W, 'shrink-0 border-r border-border')} />
            <div className="flex min-w-0 flex-1 items-center justify-around px-4">
              {[0, 1, 2, 3].map((i) => <GhostBar key={i} className="h-1.5 w-6" />)}
            </div>
            <span className="flex h-7 shrink-0 items-center gap-1 pr-3 text-xs text-neutral-600">
              site timezone
              <TermInfoTip term="site_timezone" />
            </span>
          </div>
          <div className="flex h-8 items-center justify-between gap-4 border-t border-border px-4">
            <GhostBar className="h-2 w-28" />
            <GhostBar className="h-2 w-28" />
          </div>
        </div>
      </SkeletonNote>
      <Ghost className="mt-6">
        <div className={CARD}>
          <div className={HEAD}>
            <span className="flex items-center gap-1 text-sm font-medium text-white">
              Incidents
              <TermInfoTip term="incidents" />
            </span>
            <span className="hidden text-xs text-neutral-500 sm:block">confirmed status changes</span>
          </div>
          <div className="px-4 py-2">
            <GhostRows rows={3} cells={['w-12 inline-flex']} />
          </div>
        </div>
      </Ghost>
      <Ghost className="mt-6">
        <div className={CARD}>
          <div className={HEAD}>
            <span className="flex items-center gap-1 text-sm font-medium text-white">
              Recent checks
              <TermInfoTip term="recent_checks" />
            </span>
            <span className="text-xs text-neutral-500">last 20</span>
          </div>
          <div>
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="flex h-8 items-center px-3">
                <GhostBar className="h-1.5 w-1.5 rounded-full" />
                <GhostBar className="ml-2.5 h-2 w-14" />
                <span className="min-w-0 flex-1" />
                <span className="ml-3 flex w-12 shrink-0 justify-end"><GhostBar className="h-2 w-5" /></span>
                <span className="ml-3 flex w-16 shrink-0 justify-end"><GhostBar className="h-2 w-9" /></span>
              </div>
            ))}
          </div>
        </div>
      </Ghost>
    </div>
  )
}
