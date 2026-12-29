'use client'
// The Uptime module's "When it is slow" (beta uptime-module; ruling R12: Hours = When it is slow): the dashboard's
// own heat map (components/dashboard/bottom/WeekHeat.tsx: its grid, steps of orange, figure and line, legend), with the
// response time in place of visits and an hour a column (the block spans the page: WeekHeat's own note says an hourly
// cell is too narrow only at half the page). At rest the figure is the week's slowest hour; under the pointer, the hour
// pointed at. One change from WeekHeat: the steps are measured against the week's USUAL hour (the median), not its
// busiest, because one very slow hour on a linear scale paints every other hour the same colour. From the lab's round 4
// (Pulse/docs/data/23-11-2026-uptime-page/lab/round/v4/SlowHeat.tsx). The hours are the server's, cut in the site's
// zone; their weekday and hour are read in that zone here.
import { useEffect, useMemo, useState } from 'react'
import { FRAME_CARD, FRAME_CARD_BODY, FRAME_CARD_NAME, FRAME_CARD_NOTE } from '@/lib/dashboard/frameClasses'
import { HEAT_STEPS } from '@/lib/dashboard/heatmapGrid'
import { fmtMs } from '@/components/uptime/uptimeMetrics'
import { zoneParts } from '@/lib/utils/siteTime'
import type { CheckModel } from './model'

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const DAYS_FULL = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays']
const COLUMNS = 24
const NOTHING = 'rgb(var(--neutral-400) / 0.08)'
const STEPS = HEAT_STEPS.slice(1)
/** How much slower than the usual hour: under 1.1 times is usual, then 1.25, 1.5 and 2 times, then twice as slow or more. */
const BREAKS = [1.1, 1.25, 1.5, 2]
const tint = (value: number, usual: number) => {
  if (value <= 0 || usual <= 0) return NOTHING
  const step = BREAKS.findIndex((b) => value / usual < b)
  return STEPS[step === -1 ? 4 : step]
}
const two = (n: number) => String(n).padStart(2, '0')
type Cell = { day: number; column: number }

/** An hour's weekday and hour in the site's zone, kept: every check's hours fall on the same instants, and the zone's
 *  lookup is the slow part of drawing the map (round 5: a switch between checks had felt slow). */
const PARTS = new Map<string, { day: number; hour: number }>()
function weekHour(date: Date, tz: string | null) {
  const key = `${tz ?? ''}|${date.getTime()}`
  let hit = PARTS.get(key)
  if (!hit) {
    const p = zoneParts(date, tz)
    hit = { day: (new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay() + 6) % 7, hour: p.hour }
    if (PARTS.size > 20000) PARTS.clear()
    PARTS.set(key, hit)
  }
  return hit
}

/** The week of response times: each weekday and hour, the mean of its hours weighted by their checks. Pure. */
function slowWeek(model: Pick<CheckModel, 'hours' | 'tz'>) {
  const sum = Array.from({ length: 7 }, () => Array<number>(COLUMNS).fill(0))
  const weight = Array.from({ length: 7 }, () => Array<number>(COLUMNS).fill(0))
  for (const b of model.hours ?? []) {
    if (b.avgMs == null || b.samples <= 0) continue
    const { day, hour } = weekHour(b.date, model.tz)
    sum[day][hour] += b.avgMs * b.samples
    weight[day][hour] += b.samples
  }
  const grid = sum.map((row, d) => row.map((v, c) => (weight[d][c] > 0 ? v / weight[d][c] : 0)))
  const measured = grid.flat().filter((v) => v > 0).sort((a, b) => a - b)
  const usual = measured.length ? measured[Math.floor(measured.length / 2)] : 0
  let max = 0
  let best: Cell | null = null
  for (let d = 0; d < 7; d++) for (let c = 0; c < COLUMNS; c++) if (grid[d][c] > max) { max = grid[d][c]; best = { day: d, column: c } }
  return { grid, max, best, usual }
}

function Legend() {
  return (
    <span className="flex shrink-0 items-center gap-1 text-[10px] text-neutral-500" aria-hidden="true">
      Usual
      {STEPS.map((color) => <span key={color} className="h-2.5 w-2.5" style={{ backgroundColor: color }} data-heat-step="" />)}
      Twice as slow
    </span>
  )
}

const HALF_GAP = 1.5
function Grid({ week, over, onOver }: { week: ReturnType<typeof slowWeek>; over: Cell | null; onOver: (at: Cell | null) => void }) {
  const columns = { gridTemplateColumns: `${32 + HALF_GAP}px repeat(${COLUMNS}, minmax(0, 1fr))`, marginRight: -HALF_GAP }
  return (
    <>
      <div className="grid shrink-0 pb-1.5 text-[10px] text-neutral-500" style={columns} aria-hidden="true">
        <span />
        {Array.from({ length: COLUMNS }).map((_, c) => <span key={c} style={{ paddingLeft: HALF_GAP }}>{c % 3 === 0 ? `${two(c)}:00` : ''}</span>)}
      </div>
      <div className="grid min-h-0 flex-1 grid-rows-7" style={{ ...columns, marginBlock: -HALF_GAP }} onPointerLeave={() => onOver(null)} role="img" aria-label="Response time by weekday and hour" data-heat-grid="">
        {DAYS.map((name, d) => (
          <div key={name} className="contents">
            <span className="flex items-center text-[11px] text-neutral-500">{name}</span>
            {week.grid[d].map((value, c) => {
              const on = over?.day === d && over.column === c
              return (
                <div
                  key={c}
                  onPointerEnter={(e) => { if (e.pointerType !== 'touch') onOver({ day: d, column: c }) }}
                  onPointerDown={(e) => { if (e.pointerType === 'touch') onOver({ day: d, column: c }) }}
                  className="min-h-0"
                  style={{ padding: HALF_GAP }}
                  data-heat-cell={`${d}-${c}`}
                >
                  <div
                    className={`pointer-events-none relative h-full w-full outline outline-1 transition-[transform,outline-color] duration-150 ease-apple ${on ? 'z-10 outline-white/60' : 'outline-transparent'}`}
                    style={{ backgroundColor: on ? 'rgb(var(--card))' : undefined, backgroundImage: `linear-gradient(${tint(value, week.usual)}, ${tint(value, week.usual)})`, transform: `scale(${on ? 1.3 : 1})` }}
                  />
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </>
  )
}

export function SlowHeat({ model }: { model: CheckModel }) {
  const [over, setOver] = useState<Cell | null>(null)
  const week = useMemo(() => slowWeek(model), [model])
  useEffect(() => {
    if (!over) return
    const clear = (e: PointerEvent) => { if (e.pointerType === 'touch' && !(e.target instanceof Element && e.target.closest('[data-heat-grid]'))) setOver(null) }
    document.addEventListener('pointerdown', clear)
    return () => document.removeEventListener('pointerdown', clear)
  }, [over])
  const shown = over ?? week.best
  const measured = shown !== null && week.max > 0
  return (
    <section className={FRAME_CARD} data-uptime-block="hours">
      <div className="mb-4 flex items-center justify-between gap-3">
        <span className={FRAME_CARD_NAME}>When it is slow</span>
      </div>
      <div className={`${FRAME_CARD_BODY} flex flex-col`}>
        <div className="mb-3 min-h-[3.25rem] shrink-0" aria-live="polite">
          <span className="text-2xl font-semibold tabular-nums text-white">{measured && shown ? `${DAYS_FULL[shown.day]}, ${two(shown.column)}:00` : '—'}</span>
          <p className="truncate text-xs text-neutral-400">
            {measured && shown ? `${over ? 'That hour' : 'The slowest hour of the week'} · ${week.grid[shown.day][shown.column] > 0 ? `${fmtMs(week.grid[shown.day][shown.column])} on average, ${fmtMs(week.usual)} usually` : 'no answers measured'}` : model.hours === null ? ' ' : model.hoursMissing ?? 'No answers measured in this range yet.'}
          </p>
        </div>
        <Grid week={week} over={over} onOver={setOver} />
      </div>
      <div className="mt-3.5 flex h-6 shrink-0 items-center gap-3">
        <span className={FRAME_CARD_NOTE} />
        <Legend />
      </div>
    </section>
  )
}
