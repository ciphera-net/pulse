'use client'

import { CaretLeft, CaretRight } from '@phosphor-icons/react'
import { TermInfoTip } from '@/components/dashboard/MetricInfoTip'
import { Ghost, SkeletonNote, type Note } from '@/components/ui/SkeletonNote'
import { GhostBar, GhostChart, GhostFigure, GhostRing } from '@/components/ui/ghost'

// The Performance page before its checks have started, with the setup flow's beta (look E1, components/ui/SkeletonNote):
// its first four cards as the page draws them once a check is in (the scores, the page load timeline, the metrics and
// the score trend), every value a bar, every gauge a ring, every picture a neutral block and the trend a neutral shape,
// and the note on the scores. The page's title stays above it as it is; "Run Check", the strategy switch and the
// frequency are left out (nothing runs yet).

/** PerformanceSurface's card and section label. */
const CARD = 'min-w-0 rounded-none border border-border bg-card p-6 sm:p-8'
const SECTION_LABEL = 'text-xs font-semibold uppercase tracking-wider text-neutral-400'

/** The four categories, as the gauges name them. */
const CATEGORIES = ['Performance', 'Accessibility', 'Best practices', 'SEO']
/** The six metrics, as the page names them. */
const METRICS = ['First Contentful Paint', 'Largest Contentful Paint', 'Total Blocking Time', 'Cumulative Layout Shift', 'Speed Index', 'Time to Interactive']

export default function PerformanceEmpty({ note }: { note: Note }) {
  return (
    <div className="mt-6 grid grid-cols-1 gap-4" data-performance-empty="">
      <SkeletonNote note={note}>
        <div className={CARD} data-performance-scores-ghost="">
          <h3 className={`${SECTION_LABEL} mb-5`}>Category scores</h3>
          <div className="flex flex-col items-center gap-6 sm:flex-row sm:flex-wrap sm:justify-between">
            <div className="grid w-full min-w-0 grid-cols-2 gap-y-6 sm:flex sm:w-auto sm:flex-1 sm:flex-wrap sm:items-center sm:justify-center sm:gap-10">
              {CATEGORIES.map((label) => (
                <span key={label} className="flex flex-col items-center gap-2">
                  <GhostRing className="h-[92px] w-[92px]" />
                  <span className="text-xs font-medium tracking-wide text-neutral-400">{label}</span>
                </span>
              ))}
            </div>
            <GhostBar className="h-44 w-24" />
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-border pt-4">
            <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-neutral-400">
              <CaretLeft className="h-3.5 w-3.5" />
              <GhostBar className="h-2.5 w-20" />
              <CaretRight className="h-3.5 w-3.5 text-neutral-600" />
              <span className="inline-flex items-center gap-1 rounded-none border border-border px-2 py-0.5 text-xs text-neutral-400">weekly</span>
              <span className="inline-flex items-center gap-1 rounded-none border border-border px-2 py-0.5 text-xs text-neutral-400">
                median of 3
                <TermInfoTip term="median_of_three" className="-my-1" />
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3">
              {[0, 1, 2].map((i) => (
                <span key={i} className="flex items-center gap-1.5">
                  <GhostBar className="h-1.5 w-1.5 rounded-full" />
                  <GhostBar className="h-2 w-8" />
                </span>
              ))}
            </div>
          </div>
        </div>
      </SkeletonNote>
      <Ghost>
        <div className={CARD}>
          <h3 className={`${SECTION_LABEL} mb-4 flex items-center gap-1`}>
            Page load timeline
            <TermInfoTip term="check_imagery_retention" />
          </h3>
          <div className="flex min-w-0 items-start gap-2.5 overflow-hidden pb-1">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="flex flex-none flex-col items-center">
                <GhostBar className="h-28 w-14" />
                <GhostBar className="mt-2 h-2 w-8" />
              </div>
            ))}
            <div className="flex-none self-center border-l border-border pl-2 text-xs text-neutral-500">
              LCP lands
              <GhostBar className="mt-1.5 h-2.5 w-10" />
            </div>
          </div>
        </div>
      </Ghost>
      <Ghost>
        <div className={CARD}>
          <h3 className={`${SECTION_LABEL} mb-5`}>Metrics</h3>
          <div className="grid grid-cols-1 gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
            {METRICS.map((label) => (
              <div key={label} className="flex min-w-0 items-start gap-3">
                <GhostBar className="mt-1.5 h-2.5 w-2.5 flex-none rounded-full" />
                <div className="min-w-0">
                  <div className="flex h-5 items-center gap-1 text-sm text-neutral-400">{label}</div>
                  <GhostFigure />
                  <GhostBar className="mt-2 h-2 w-14" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </Ghost>
      <Ghost>
        <div className={CARD}>
          <h3 className={`${SECTION_LABEL} mb-4`}>Performance score trend</h3>
          <GhostChart grid={4} className="h-48" />
        </div>
      </Ghost>
    </div>
  )
}
