import type { CSSProperties, ReactNode } from 'react'
import { FRAME_SURFACE } from '@/lib/dashboard/frameClasses'
import { cn } from '@/lib/utils'

// ---------------------------------------------------------------------------
// The pieces of an empty page's skeleton (look E1, ./SkeletonNote): what each view's skeleton is drawn with.
//
// Still and neutral. They are never the loading pieces (components/skeleton/primitives): those carry the orange band
// that says something is on its way, and on a page with nothing to show nothing is. No figure is real: a chart is a
// made-up shape, a list has no names, a share is not drawn. Colour is left to the page's own selection marks (a
// selected tab, a selected metric's edge), which the skeletons keep.
// ---------------------------------------------------------------------------

/** The one fill of every bar and shape. */
const FILL = 'bg-neutral-800'

/** A value: one still neutral bar. Its size is the caller's. */
export function GhostBar({ className, style }: { className?: string; style?: CSSProperties }) {
  return <span className={cn('block shrink-0', FILL, className)} style={style} data-ghost-bar="" />
}

/** A figure's value, set at 18 px or more: a 48 px bar. */
export function GhostFigure({ className }: { className?: string }) {
  return <GhostBar className={cn('mt-1.5 h-4 w-12', className)} />
}

/** How far each name bar of a list's rows reaches, in shares of the name's room: seven, so no two rows look stamped. */
export const NAME_SHARES = [76, 50, 62, 39, 47, 57, 31] as const

/**
 * A list's rows: each the list's own row (36 px, 8 px apart) with a square and a name bar, then one bar under each
 * column. `cells` are the columns' own classes (their widths, and the widths at which they show), so a cell stands
 * where its head stands; `gap` is the gap between the columns, as the list draws it. `middle` is a column of its own
 * classes between the name and the number columns (the Funnels list's steps).
 */
export function GhostRows({
  rows = 7,
  cells = [],
  gap = 'gap-3',
  middle,
  square = true,
  className,
}: {
  rows?: number
  cells?: readonly string[]
  gap?: string
  middle?: string
  square?: boolean
  className?: string
}) {
  return (
    <div className={cn('space-y-2', className)} data-ghost-rows="">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex h-9 items-center justify-between" data-ghost-row="">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {square && <GhostBar className="h-4 w-4" />}
            <GhostBar className="h-2.5" style={{ width: `${NAME_SHARES[i % NAME_SHARES.length]}%` }} />
          </div>
          {middle && (
            <span className={middle} data-ghost-cell="">
              <GhostBar className="h-2.5 w-1/2" />
            </span>
          )}
          {cells.length > 0 && (
            <div className={cn('ml-4 flex shrink-0 items-center', gap)}>
              {cells.map((cell, j) => (
                <span key={j} className={cn(cell, 'justify-end')} data-ghost-cell="">
                  <GhostBar className="h-2.5 w-[70%] max-w-10" />
                </span>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

/** The made-up series every ghost chart draws: rising a little, never a real figure. */
const WAVE: readonly [number, number][] = [
  [0, 64], [50, 57], [100, 61], [150, 51], [200, 55], [250, 44], [300, 47], [350, 38], [400, 32],
]
const linePath = (): string => {
  let d = `M${WAVE[0][0]},${WAVE[0][1]}`
  for (let i = 1; i < WAVE.length; i++) {
    const [x0, y0] = WAVE[i - 1]
    const [x1, y1] = WAVE[i]
    const mid = (x0 + x1) / 2
    d += ` C${mid},${y0} ${mid},${y1} ${x1},${y1}`
  }
  return d
}
const LINE = linePath()
const AREA = `${LINE} L400,100 L0,100 Z`

/**
 * A chart: a neutral area and its line across the box, under `grid` faint gridlines. It is drawn to its box (the
 * line keeps its width at any size).
 */
export function GhostChart({ className, grid = 0 }: { className?: string; grid?: number }) {
  return (
    <svg viewBox="0 0 400 100" preserveAspectRatio="none" className={cn('block h-full w-full', className)} aria-hidden="true" data-ghost-chart="">
      {Array.from({ length: grid }, (_, i) => {
        const y = (100 / grid) * (i + 0.5)
        return <line key={i} x1="0" x2="400" y1={y} y2={y} className="stroke-neutral-800" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      })}
      <path d={AREA} className="fill-neutral-800/50" />
      <path d={LINE} className="fill-none stroke-neutral-700" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

/**
 * A chart's plot: the chart (GhostChart, four gridlines) with bars where its axes' labels stand, down its left and
 * along its foot.
 */
export function GhostPlot({ className }: { className?: string }) {
  return (
    <div className={cn('flex h-full min-h-0 w-full flex-col px-2 pb-2 pt-4', className)} data-ghost-plot="">
      <div className="flex min-h-0 flex-1 gap-3">
        <div className="flex w-5 shrink-0 flex-col justify-around">
          {[0, 1, 2, 3].map((i) => <GhostBar key={i} className="h-1.5 w-5" />)}
        </div>
        <GhostChart grid={4} className="min-h-0 flex-1" />
      </div>
      <div className="ml-8 mt-3 flex justify-between">
        {[0, 1, 2, 3, 4, 5].map((i) => <GhostBar key={i} className="h-1.5 w-7" />)}
      </div>
    </div>
  )
}

/** A score gauge: its ring, and a bar where its figure stands. */
export function GhostRing({ className }: { className?: string }) {
  return (
    <span className={cn('relative flex h-20 w-20 items-center justify-center', className)} data-ghost-ring="">
      <svg viewBox="0 0 80 80" className="absolute inset-0 h-full w-full" aria-hidden="true">
        <circle cx="40" cy="40" r="36" className="fill-none stroke-neutral-800" strokeWidth={5} />
      </svg>
      <GhostBar className="h-4 w-12" />
    </span>
  )
}

/** One figure of a page's strip: its icon and name, as the strip draws them. */
export interface GhostFigureName {
  icon: ReactNode
  label: string
}

/**
 * A page's strip of figures (the Pages, Visitors and Funnels strips): the strip's frame and cells, each cell its icon
 * and name over a bar; the changes and the lines under the figures are left out. Four cells sit two by two under
 * 880 px of room; five sit two by two with the fifth across, as the Pages strip sets them.
 */
export function GhostStrip({ figures }: { figures: readonly GhostFigureName[] }) {
  const five = figures.length === 5
  return (
    <div className="[container-type:inline-size]">
      <section
        className={cn(FRAME_SURFACE, 'grid grid-cols-2', five ? 'cq-[880px]:grid-cols-5' : 'cq-[880px]:grid-cols-4')}
        data-ghost-strip=""
      >
        {figures.map((f, i) => (
          <div
            key={f.label}
            className={cn(
              'min-w-0 border-white/[0.08] px-5 py-4',
              five
                ? 'cqmax-[879.98px]:odd:border-r cqmax-[879.98px]:[&:nth-child(-n+4)]:border-b cqmax-[879.98px]:last:col-span-2 cqmax-[879.98px]:last:border-r-0'
                : 'cqmax-[879.98px]:odd:border-r cqmax-[879.98px]:[&:nth-child(-n+2)]:border-b',
              i > 0 && 'cq-[880px]:border-l',
            )}
          >
            <span className="flex min-w-0 items-center gap-2 text-[13px] text-neutral-400">
              <span className="shrink-0 [&>svg]:h-4 [&>svg]:w-4">{f.icon}</span>
              <span className="truncate" data-figure-name="">{f.label}</span>
            </span>
            <GhostFigure />
            <div className="mt-0.5 min-h-4" />
          </div>
        ))}
      </section>
    </div>
  )
}
