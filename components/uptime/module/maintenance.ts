// Planned work on the new Uptime page (beta uptime-module, phase 5; round 8, rulings R4 and R19 to R22): what the page
// says about the site's maintenance windows. Every occurrence comes from the server, worked out in the site's time zone
// (pulse-backend internal/api/uptime_maintenance.go); this file only picks and words them. From the lab's
// Pulse/docs/data/23-11-2026-uptime-page/lab/round/v8/maintenance.ts. Pure.
import type { UptimeMaintenanceWindow, UptimeOccurrence } from '@/lib/api/uptime'
import { formatSiteTime, zoneDayKey } from '@/lib/utils/siteTime'

/** A notice's text, at most this many characters (R4; the server and the table hold the same). */
export const NOTICE_LIMIT = 120

/**
 * Planned work's dots: neutral, as planned work is neither up nor down (round 8: no new colour). The lab's greys
 * (#d4d4d4, #a3a3a3, #525252) as the theme's own neutrals, so they follow it: work going on, planned, done.
 */
export const MAINT_INK = { now: 'rgb(var(--neutral-300))', planned: 'rgb(var(--neutral-400))', done: 'rgb(var(--neutral-600))' } as const

/**
 * What the day and status helpers read of a window. The dashboard's window has it, and so does the public status page's
 * view of planned work (lib/api/statusPage.ts, PublicStatusWork), which carries no notice settings.
 */
export type WindowView = Pick<UptimeMaintenanceWindow, 'monitor_ids' | 'now' | 'next' | 'last' | 'occurrences'>

/** The windows covering a check. */
export const windowsFor = <W extends WindowView>(windows: W[], checkId: string): W[] => windows.filter((w) => w.monitor_ids.includes(checkId))

/** The window whose work goes on now for a check, if any: the status line's "Maintenance  <name>, until <time>". */
export function workOn<W extends WindowView>(windows: W[], checkId: string): W | null {
  return windowsFor(windows, checkId).find((w) => w.now != null) ?? null
}

/** "02:00 to 03:00", in the site's time. */
export const spanWords = (o: UptimeOccurrence, tz: string | null) => `${formatSiteTime(o.start, tz)} to ${formatSiteTime(o.end, tz)}`

const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** How a window repeats, in a few words: "Tuesdays", "Monthly on the 8th"; null for a window that happens once. */
export function repeatWords(w: Pick<UptimeMaintenanceWindow, 'repeats' | 'starts_at'>, tz: string | null): string | null {
  if (w.repeats === 'once') return null
  const key = zoneDayKey(new Date(w.starts_at), tz)
  if (w.repeats === 'weekly') return `${WEEKDAY[new Date(`${key}T00:00:00Z`).getUTCDay()]}s`
  const day = Number(key.slice(8, 10))
  const nth = day % 10 === 1 && day !== 11 ? 'st' : day % 10 === 2 && day !== 12 ? 'nd' : day % 10 === 3 && day !== 13 ? 'rd' : 'th'
  return `Monthly on the ${day}${nth}`
}

/**
 * Every site day up to now on which planned work covered the check, with its span: what the tiles' day label adds
 * ("planned work 01:00 to 02:00"; "from 01:00" while it goes on; two windows on one day, both spans). A day keeps its
 * colour (round 8: no new colour). The work going on is the server's (`now`), so work that started after the page
 * opened is on today's tile from the next read, whatever the page's own clock says.
 */
export function plannedDays(windows: WindowView[], checkId: string, now: number, tz: string | null): Map<string, string> {
  const spans = new Map<string, { at: number; words: string }[]>()
  for (const w of windowsFor(windows, checkId)) {
    const goingAt = w.now ? Date.parse(w.now.start) : null
    for (const o of w.occurrences) {
      const start = Date.parse(o.start)
      const going = goingAt != null && start === goingAt
      if (!going && start > now) continue
      const key = zoneDayKey(new Date(start), tz)
      spans.set(key, [...(spans.get(key) ?? []), { at: start, words: going ? `from ${formatSiteTime(o.start, tz)}` : spanWords(o, tz) }])
    }
  }
  return new Map([...spans].map(([key, list]) => [key, list.sort((a, b) => a.at - b.at).map((s) => s.words).join(', ')]))
}

/** Where a window stands: its work going on (0), coming (1), or done for good (2). */
export const phaseOf = (w: Pick<WindowView, 'now' | 'next'>): 0 | 1 | 2 => (w.now ? 0 : w.next ? 1 : 2)

/**
 * The windows covering a check in the Maintenance tab's order (round 8): work going on first, then what is planned,
 * soonest first, then what is done, latest first. A window with no occurrence at all is left out.
 */
export function orderedWindows(windows: UptimeMaintenanceWindow[], checkId: string): { w: UptimeMaintenanceWindow; o: UptimeOccurrence; phase: 0 | 1 | 2 }[] {
  return windowsFor(windows, checkId)
    .flatMap((w) => {
      const o = occurrenceOf(w)
      return o ? [{ w, o, phase: phaseOf(w) }] : []
    })
    .sort((a, b) => a.phase - b.phase || (a.phase === 2 ? Date.parse(b.o.start) - Date.parse(a.o.start) : Date.parse(a.o.start) - Date.parse(b.o.start)))
}

/** The occurrence a window's row talks about: the one going on, else the next, else the last. */
export const occurrenceOf = (w: Pick<WindowView, 'now' | 'next' | 'last'>): UptimeOccurrence | null => w.now ?? w.next ?? w.last

/** The popup's fields for a window: its first occurrence's day key and two "HH:MM", in the site's time. */
export function fieldsOf(w: Pick<UptimeMaintenanceWindow, 'starts_at' | 'ends_at'>, tz: string | null): { day: string; from: string; to: string } {
  return { day: zoneDayKey(new Date(w.starts_at), tz), from: formatSiteTime(w.starts_at, tz), to: formatSiteTime(w.ends_at, tz) }
}

/** "2:00", "0200", "2.00" and "02:00" all read as 02:00 (R19); anything else is not a time. */
export function readTime(text: string): string | null {
  const m = text.trim().match(/^(\d{1,2})[:.h]?(\d{2})$/)
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  return h < 24 && min < 60 ? `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}` : null
}
