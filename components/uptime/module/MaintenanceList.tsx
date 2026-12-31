'use client'
// The check's Maintenance tab (beta uptime-module, phase 5; round 8, R12: Incidents, Checks and Maintenance on the
// dashboard's tabs), drawn as the Incidents list is: a row a window, its day and length in the columns, its times under
// the pointer. Work going on comes first, then what is planned, then what is done. A window still to come or going on
// opens its popup, as an incident opens its own (R16), for a member who may change it. From the lab's
// Pulse/docs/data/23-11-2026-uptime-page/lab/round/v8/MaintenanceList.tsx, on the server's windows: every occurrence
// is the server's, worked out in the site's time zone, and every time here is said in the site's time, as the popup
// takes it.
import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { Wrench } from '@phosphor-icons/react'
import { Button } from '@ciphera-net/facet'
import { SkeletonLine } from '@/components/skeleton/primitives'
import { fmtDurationSeconds } from '@/components/uptime/uptimeMetrics'
import type { UptimeMaintenanceWindow } from '@/lib/api/uptime'
import { formatSiteTime, zoneParts } from '@/lib/utils/siteTime'
import { Dot, ListCard, Message, type LRow } from './ListCard'
import { MAINT_INK, orderedWindows, repeatWords, spanWords } from './maintenance'

export interface MaintenanceCtx {
  /** The site's windows; undefined while they load. */
  windows: UptimeMaintenanceWindow[] | undefined
  /** The read failed and holds nothing. */
  failed: boolean
  /** The site's time zone: the windows' days and times are said in it. */
  tz: string | null
  /** Opens a window's popup; null for a member who may not change planned work. */
  open: ((id: string) => void) | null
  /** Opens the popup to plan a window; null for a member who may not. */
  plan: (() => void) | null
}

/** The page's planned work, for the lists block's Maintenance tab. No provider, no tab. */
export const Maintenance = createContext<MaintenanceCtx | null>(null)
export const useMaintenance = () => useContext(Maintenance)

const pad = (n: number) => String(n).padStart(2, '0')
const dayOf = (ms: number, tz: string | null) => { const p = zoneParts(new Date(ms), tz); return `${pad(p.day)}/${pad(p.month)}` }

/** The tab's rows for one check: its windows in order, each said by the occurrence it is about. */
export function maintenanceRows(windows: UptimeMaintenanceWindow[], checkId: string, tz: string | null, open: ((id: string) => void) | null): LRow[] {
  return orderedWindows(windows, checkId).map(({ w, o, phase }) => {
    const startMs = Date.parse(o.start)
    const seconds = Math.max(0, Math.round((Date.parse(o.end) - startMs) / 1000))
    const repeat = repeatWords(w, tz)
    // Short, as a row's detail takes its room at rest too (a long one cut the name): the times and how it repeats.
    const detail = phase === 0 ? `until ${formatSiteTime(o.end, tz)}` : repeat ? `${repeat}, ${spanWords(o, tz)}` : spanWords(o, tz)
    return {
      key: w.id,
      name: w.name,
      own: 'no',
      icon: <Dot color={phase === 0 ? MAINT_INK.now : phase === 1 ? MAINT_INK.planned : MAINT_INK.done} />,
      bar: seconds,
      values: [startMs, seconds],
      shown: [phase === 0 ? 'Now' : dayOf(startMs, tz), fmtDurationSeconds(seconds)],
      change: detail,
      onPress: phase === 2 || !open ? undefined : () => open(w.id),
    }
  })
}

export function MaintenanceList({ head, checkId }: { head: ReactNode; checkId: string }) {
  const ctx = useMaintenance()
  const rows = useMemo(() => (ctx?.windows ? maintenanceRows(ctx.windows, checkId, ctx.tz, ctx.open) : []), [ctx, checkId])
  let state: ReactNode | null = null
  if (!ctx?.windows && ctx?.failed) {
    state = <Message>Couldn&apos;t load the planned work. Try again in a moment.</Message>
  } else if (!ctx?.windows) {
    state = <div className="space-y-2 pt-1" aria-hidden="true">{Array.from({ length: 7 }).map((_, i) => <SkeletonLine key={i} className="h-9 w-full" />)}</div>
  } else if (!rows.length) {
    state = (
      <div className="flex flex-col items-center gap-3 py-10 text-center" data-maint-empty="">
        <p className="text-sm text-neutral-500">Nothing is planned for this check.</p>
        {ctx.plan && (
          <Button variant="secondary" size="sm" className="gap-1.5 [&_svg]:size-3.5" onClick={ctx.plan} data-maint-plan-empty="">
            <Wrench aria-hidden="true" />Plan maintenance
          </Button>
        )}
      </div>
    )
  }
  return <ListCard key="maintenance" id="events" name="Maintenance" head={head} cols={[{ key: 'day', label: 'Day' }, { key: 'length', label: 'Length' }]} rows={rows} own label="windows" state={state} />
}
