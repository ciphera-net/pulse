'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { PERIOD_PRESETS } from '@/lib/constants/periods'
import { siteWallClockNow } from '@/lib/utils/siteTime'
import { formatDate } from '@/lib/utils/format'
import {
  SHARE_FIXED_RANGES_REASON,
  listFootnote,
  resolveView,
  shareRows,
  toShareView,
  viewRows,
  type AppliedView,
  type DateSpan,
  type RequestedView,
  type RowState,
  type Surface,
  type WindowState,
} from '@/lib/view/view'
import { useOptionalSiteScope } from '@/lib/scope/SiteScope'
import { useSiteDay } from './useSiteDay'
import {
  DEFAULT_PERIOD,
  isValidDateString,
  parsePeriod,
  shiftDateRange,
  type Period,
} from './periodUrl'
import { useQueryParamsWriter } from './useQueryParamsWriter'

export type { Period }

// ---------------------------------------------------------------------------
// The view every date-ranged page shows (?period=&start=&end=), and the ONE memory
// of it (decision 25-09-2026, PULSE-20 — reversing the 22-08-2026 per-page
// ruling: one memory, so nobody has to change the view on
// every page).
//
// The URL is the source of truth when it carries a period. When it does not, the
// page opens on the reader's view: the last NAMED row they picked (localStorage,
// global across sites), or — until the tab closes — a custom or arrow-shifted range
// (sessionStorage). Only a pick or an arrow writes it. Opening a page, a shared
// ?period= link, back/forward, a fallback and a closest view NEVER do.
//
// Every page answers the requested view against its OWN data window
// (GET /sites/:id/data-window): a view with no data here becomes the closest view
// (lib/view/view.ts), fetched and ticked as what it is, while the memory keeps what
// was asked. Plan: Pulse/docs/plans/22-09-2026-unified-time-range-design.md §12.
// ---------------------------------------------------------------------------

// 🔴 NOT `pulse_last_period`. Until this change every mount ran
// `localStorage.removeItem('pulse_last_period')` (cleanup of the pre-22-08 shared key),
// so reusing that name would have made the one memory erase itself on every page load
// with every test green. The cleanup line is gone; the name is new.
export const VIEW_KEY = 'pulse_view'
/** sessionStorage — a custom or arrow-shifted range follows the reader until the tab closes. */
export const VIEW_RANGE_KEY = 'pulse_view_range'
/**
 * The public demo's own memory (PUL-34): session only and under its own keys, so a pick inside /demo (which
 * pulse.ciphera.net's home page also frames) carries across the demo's pages but never changes a member's own
 * dashboard view on the same origin. A share link (scoped) has no memory at all.
 */
export const PUBLIC_VIEW_KEY = 'pulse_view_public'
export const PUBLIC_VIEW_RANGE_KEY = 'pulse_view_range_public'

/**
 * The per-page keys the one memory replaces, in the order they seed it: the DASHBOARD's
 * first (ruled 25-09-2026), then a fixed order through the rest, then the pre-22-08
 * shared key. All of them are deleted once read, on every mount, and never written.
 */
export const LEGACY_VIEW_KEYS: readonly string[] = [
  'pulse_last_period:dashboard',
  'pulse_last_period:pages',
  'pulse_last_period:visitors',
  'pulse_last_period:funnels',
  'pulse_last_period:journeys',
  'pulse_last_period:uptime',
  'pulse_last_period:cdn',
  'pulse_last_period:search',
  'pulse_last_period',
]

// 🔴 THE VIEW IS GLOBAL; THE APIs BEHIND IT ARE NOT. The analytics API refuses more
// than 366 days (measured 22-08-2026: a ?period=16m on the dashboard 400'd every card);
// Search Console holds ~480. A span over the page's ceiling is clamped keeping its end
// date (lib/view/view.ts) — never sent. All time is exempt: the server resolves it.
export const ANALYTICS_MAX_DAYS = 366
export const SEARCH_CONSOLE_MAX_DAYS = 480

const NAMED_ROWS: ReadonlySet<string> = new Set(PERIOD_PRESETS.map((p) => p.key))

/** A view the memory can hold: a named row, or (session only) a custom span. */
export interface StoredView {
  period: Period
  range?: DateSpan
}

function local(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function session(): Storage | null {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

/**
 * Reads the one memory, migrating the old per-page keys on the way. Storage is
 * best-effort throughout (private mode, blocked site data): any failure reads as "no
 * memory", which is the default view, never an error.
 */
export function readStoredView(publicView = false): StoredView | null {
  const ss = session()
  if (publicView) return readSessionView(ss, PUBLIC_VIEW_RANGE_KEY, () => ss?.getItem(PUBLIC_VIEW_KEY) ?? null)
  const ls = local()
  try {
    if (ls) {
      if (ls.getItem(VIEW_KEY) === null) {
        for (const key of LEGACY_VIEW_KEYS) {
          const v = ls.getItem(key)
          if (v && NAMED_ROWS.has(v)) {
            ls.setItem(VIEW_KEY, v)
            break
          }
        }
      }
      for (const key of LEGACY_VIEW_KEYS) ls.removeItem(key)
    }
  } catch {
    // Storage unavailable — memory is best-effort.
  }
  return readSessionView(ss, VIEW_RANGE_KEY, () => ls?.getItem(VIEW_KEY) ?? null)
}

/** The session range first (it is newer than any named pick in this tab: a named pick clears it), then the named row. */
function readSessionView(ss: Storage | null, rangeKey: string, named: () => string | null): StoredView | null {
  try {
    const raw = ss?.getItem(rangeKey)
    if (raw) {
      const r = JSON.parse(raw) as Partial<DateSpan>
      if (isValidDateString(r.start ?? null) && isValidDateString(r.end ?? null) && r.start! <= r.end!) {
        return { period: 'custom', range: { start: r.start!, end: r.end! } }
      }
    }
  } catch {
    // Garbage in storage is not a view.
  }
  try {
    const v = named()
    if (v && NAMED_ROWS.has(v)) return { period: v as Period }
  } catch {
    // Storage unavailable.
  }
  return null
}

function rememberNamed(p: Period, publicView = false) {
  try {
    if (publicView) session()?.setItem(PUBLIC_VIEW_KEY, p)
    else local()?.setItem(VIEW_KEY, p)
    session()?.removeItem(publicView ? PUBLIC_VIEW_RANGE_KEY : VIEW_RANGE_KEY)
  } catch {
    // Storage unavailable (private mode) — memory is best-effort.
  }
}

function rememberRange(range: DateSpan, publicView = false) {
  try {
    session()?.setItem(publicView ? PUBLIC_VIEW_RANGE_KEY : VIEW_RANGE_KEY, JSON.stringify(range))
  } catch {
    // Storage unavailable.
  }
}

export interface PageRangeOptions {
  /** Which page this is — the key of its window in the data-window response, and its words. */
  surface: Surface
  /**
   * The page's data window (useDataWindow): `undefined` while loading — periodReady
   * waits for it — `null` when unknown, which greys nothing.
   */
  window: WindowState
  /**
   * The zone this page's DAYS are in: the site's IANA zone (undefined while the site
   * loads — periodReady waits), or 'UTC' on CDN, whose days are Bunny's UTC days. Every
   * row resolves against this wall clock (siteWallClockNow), never the browser's.
   */
  timezone?: string | null
  /** The ceiling this page's API enforces, in days. Defaults to analytics (366). */
  maxDays?: number
  /** Periods that are a live MODE here (realtime on the dashboard and Visitors). */
  modes?: readonly Period[]
  /** Periods served as a rolling window, mapped to minutes (realtime → 5). */
  rollingMinutes?: Partial<Record<Period, number>>
  /** For "This site keeps N months of history". */
  retentionMonths?: number | null
  /** The calendar's caption ("Days follow the site's timezone · …"). */
  daysCaption?: string
  /** The page's data arrives days late: its trailing rows end on the newest day it has (ViewContext.lateData). */
  lateData?: boolean
  /**
   * Periods this page cannot show (the rebuilt Search page: today, yesterday and the live windows, R190), carried in
   * from another page (the dashboard's Today) or remembered. They are read as `fallback`: nothing is written, so the
   * page the reader came from keeps its own view.
   */
  unavailable?: readonly Period[]
  fallback?: Period
}

/** The view a page reads for what was asked: a period it cannot show becomes its fallback. Pure. */
export function readableView(asked: RequestedView, unavailable: readonly Period[] | undefined, fallback: Period | undefined): RequestedView {
  return unavailable?.includes(asked.period) ? { period: fallback ?? DEFAULT_PERIOD } : asked
}

/** Everything DateRangePicker needs, from one object — so menu and fetch cannot drift. */
export interface ViewPickerProps {
  label: string
  suffix: string | null
  tick: string | null
  rows: RowState[]
  footnote: string | null
  onPick: (period: Period) => void
  /** Absent on a share link: "Custom range…" is greyed with `customReason`. */
  onCustom?: (range: DateSpan) => void
  customReason?: string
  /** Absent on a share link: no arrows. */
  onShift?: (direction: -1 | 1) => void
  shiftBackDisabled?: boolean
  shiftForwardDisabled?: boolean
  /** Absent on a share link, which has no calendar to open. */
  calendar?: {
    /** Days before it are greyed (the page's first day of data). */
    min?: string
    /** Days after it are greyed (today, or the page's newest day). */
    max: string
    /** The longest span the page can load; a longer pick is refused in the calendar. */
    maxDays: number
    caption?: string
    range: DateSpan
  }
  now: Date
}

export interface UrlDateRange {
  /**
   * The period the page FETCHES with — the applied view's token: the requested row,
   * 'all', a mode, or 'custom' when the view is a concrete range (a custom pick, a
   * closest view, a clamp). Map it with PERIOD_TO_API; send dates when it maps to none.
   */
  period: Period
  /** The applied range (for All time: the page's data window). */
  dateRange: DateSpan
  /** What the URL or the memory asked for — which the applied view may differ from. */
  requestedPeriod: Period
  /**
   * The requested view whole — the token and, for a custom view, its span. A page that
   * steps away and back (the realtime detour) returns to THIS, never to the applied view:
   * a closest view or a clamp re-derives itself from the request on return.
   */
  requested: RequestedView
  /**
   * False until three things are known: the memory (or a URL period), the site's
   * timezone, and the page's data window. Until then `period`/`dateRange` are
   * PLACEHOLDERS and callers must not fetch with them.
   *
   * 🔴 THIS FLAG EXISTS BECAUSE A CUSTOMER WAS SHOWN 30 DAYS OF DATA UNDER A "Today"
   * LABEL (20-08-2026). The memory is read in an effect (a mount-time router.replace is
   * dropped during hydration), so the first render reports the default — a real SWR key,
   * warm on a return navigation, rendering 30 days one render before the view corrected.
   * The data window is the third gate for the same reason one layer deeper: a view
   * resolved before the window arrives may be about to become its closest view.
   * A ROLLING window (realtime) needs neither zone nor window: `minutes=` never touches
   * dates.
   */
  periodReady: boolean
  /** The active period's rolling width in minutes, or null for an ordinary date span. */
  rollingMinutes: number | null
  /** The stored view — what a fresh load would open on — or null. Never a mode. */
  remembered: StoredView | null
  /** The applied view, whole (label, tick, substitution) — for pages that say more. */
  view: AppliedView
  /** A PICK: writes the URL and the memory. */
  setPeriod: (p: Period, customRange?: DateSpan) => void
  /** Returns to a view without it counting as a pick (leaving realtime): URL only. */
  restoreView: (view: StoredView) => void
  /** An ARROW: shifts the applied range by its own span; follows the reader like a custom range. */
  shiftPeriod: (direction: -1 | 1) => void
  /** The page's wall clock (site's, or UTC) — the value every resolver here used. */
  siteNow: Date
  /** Spread into <DateRangePicker {...picker} />. */
  picker: ViewPickerProps
}

export function useUrlDateRange(options: PageRangeOptions): UrlDateRange {
  const { surface, window: dataWindow, timezone, modes, rollingMinutes, retentionMonths, daysCaption, lateData } = options
  const unavailableKey = (options.unavailable ?? []).join(',')
  const maxDays = options.maxDays ?? ANALYTICS_MAX_DAYS
  const searchParams = useSearchParams()
  const write = useQueryParamsWriter()

  // 🔴 A CUSTOMER'S SHARE LINK READS FOUR FIXED WINDOWS AND NOTHING ELSE.
  // Its reads are public-scoped: the server serves today, yesterday, 7d and 30d at day
  // granularity and refuses every other period, any start/end date and any live window
  // with a 400 (pulse-backend public_surface.go and utils_extra.go). The windows were
  // fixed because, until D8 (21-10-2026), a free choice of both endpoints let two floored
  // answers be subtracted down to one visitor. That floor is gone; the four stay as the
  // share page's fixed set until the Sharing round (D10) rules on what a customer's link
  // may ask for. So under that scope the
  // hook offers exactly those rows, coerces anything else in the URL to the default, sends
  // no date, and neither reads nor writes the reader's view memory (an anonymous viewer on
  // fixed ranges has nothing to remember, and must not touch a member's own memory on the
  // same origin). It is decided HERE, from the ambient scope, so every page rendered
  // under a share link follows it without having to know.
  const scope = useOptionalSiteScope()
  const fixedWindows = scope?.mode === 'public' && scope.fidelity === 'scoped'
  // The demo (public, full fidelity) remembers in its own session keys, never in a member's (PUBLIC_VIEW_KEY).
  const publicView = scope?.mode === 'public'

  // The page's wall clock, rebuilt once per MINUTE rather than on every render, and when
  // the site's next day begins: nothing else renders a page that is left open, which went
  // on asking for the evening's "Last 30 days" the next morning (useSiteDay). `timezone`
  // undefined means "not known yet"; periodReady is what stops that UTC stand-in reaching
  // a fetch.
  const minuteBucket = Math.floor(Date.now() / 60_000)
  const siteDay = useSiteDay(timezone)
  const siteNow = useMemo(
    () => siteWallClockNow(timezone),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [timezone, minuteBucket, siteDay],
  )

  const modesKey = (modes ?? []).join(',')
  const isMode = useCallback(
    (p: Period) => (modes ?? []).includes(p),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [modesKey],
  )

  // The memory: read post-mount (never during SSR/hydration, so server and first
  // client render agree), then applied whenever the URL carries no period.
  const [stored, setStored] = useState<StoredView | null>(null)
  // Separate from `stored` on purpose: "nothing stored" and "not read yet" both read as
  // null, and only the second must suppress fetching.
  const [memoryRead, setMemoryRead] = useState(false)
  useEffect(() => {
    if (fixedWindows) return
    setStored(readStoredView(publicView))
    setMemoryRead(true)
  }, [fixedWindows, publicView])

  const urlHasPeriod = searchParams.get('period') !== null
  const rawPeriod = parsePeriod(searchParams.get('period'))
  const rawStart = searchParams.get('start')
  const rawEnd = searchParams.get('end')

  const requested: RequestedView = useMemo(() => {
    const asked = ((): RequestedView => {
      if (urlHasPeriod) {
        if (rawPeriod === 'custom') {
          return isValidDateString(rawStart) && isValidDateString(rawEnd) && rawStart <= rawEnd
            ? { period: 'custom', range: { start: rawStart, end: rawEnd } }
            : { period: DEFAULT_PERIOD }
        }
        return { period: rawPeriod }
      }
      // A mode is never the stored view (it cannot be written), and a stored one would be
      // a defect elsewhere — refused here too, so one bug cannot trap a reader live.
      if (stored && !isMode(stored.period)) return stored
      return { period: DEFAULT_PERIOD }
    })()
    return fixedWindows ? toShareView(asked) : readableView(asked, options.unavailable, options.fallback)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlHasPeriod, rawPeriod, rawStart, rawEnd, stored, isMode, fixedWindows, unavailableKey, options.fallback])

  const view = useMemo(
    () =>
      resolveView({
        requested,
        now: siteNow,
        // A share link has no data window to grey rows by (that route is not served to
        // it): its only greying is the fixed-windows rule.
        window: fixedWindows ? null : dataWindow,
        maxDays,
        modes: fixedWindows ? undefined : modes,
        surface,
        retentionMonths,
        lateData,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [requested, siteNow, dataWindow, maxDays, modesKey, surface, retentionMonths, fixedWindows, lateData],
  )

  const activeRollingMinutes = fixedWindows ? null : (rollingMinutes?.[view.period] ?? null)
  const timezoneKnown = timezone !== undefined
  const windowKnown = dataWindow !== undefined
  // A share link's windows travel as period tokens the SERVER resolves, so nothing here
  // waits on a memory, a timezone or a data window: the URL is the whole answer and is
  // known on the first render.
  const periodReady =
    fixedWindows ||
    ((urlHasPeriod || memoryRead) && (activeRollingMinutes != null || (timezoneKnown && windowKnown)))

  const updateUrl = useCallback(
    (updates: Record<string, string | null>) => {
      // Defaults stay out of the URL (the shared writer applies the rest).
      if (updates.period === DEFAULT_PERIOD) updates = { ...updates, period: null }
      write(updates)
    },
    [write],
  )

  const writeUrl = useCallback(
    (p: Period, range?: DateSpan) => {
      if (p === 'custom' && range) updateUrl({ period: p, start: range.start, end: range.end })
      else updateUrl({ period: p, start: null, end: null })
    },
    [updateUrl],
  )

  const setPeriod = useCallback(
    (p: Period, range?: DateSpan) => {
      if (fixedWindows) {
        // The menu greys the other rows, but the guard is here: nothing outside the four
        // windows is written to the URL, whoever asks. Never the memory.
        writeUrl(toShareView({ period: p }).period)
        return
      }
      writeUrl(p, range)
      // A mode is never remembered — it is something a reader is in, not a view they
      // chose for next time. A named row is the global view; a custom span follows the
      // reader until the tab closes. The state copy tracks the write, or picking the
      // default while another view is stored would visibly revert.
      if (isMode(p)) return
      if (p === 'custom' && range) {
        rememberRange(range, publicView)
        setStored({ period: 'custom', range })
      } else if (NAMED_ROWS.has(p)) {
        rememberNamed(p, publicView)
        setStored({ period: p })
      }
    },
    [writeUrl, isMode, fixedWindows, publicView],
  )

  const restoreView = useCallback(
    (v: StoredView) => (fixedWindows ? writeUrl(toShareView(v).period) : writeUrl(v.period, v.range)),
    [writeUrl, fixedWindows],
  )

  const today = formatDate(siteNow)
  const noShift = fixedWindows || view.period === 'all' || isMode(view.period)

  const shiftPeriod = useCallback(
    (direction: -1 | 1) => {
      if (noShift) return
      const next = shiftDateRange(view.range, direction, siteNow)
      if (next) setPeriod('custom', next)
    },
    [noShift, view.range, siteNow, setPeriod],
  )

  const rows = useMemo(
    () => (fixedWindows ? shareRows() : viewRows({ surface, now: siteNow, window: dataWindow, retentionMonths, lateData })),
    [fixedWindows, surface, siteNow, dataWindow, retentionMonths, lateData],
  )
  const footnote = useMemo(
    () =>
      fixedWindows
        ? SHARE_FIXED_RANGES_REASON
        : (view.note ?? listFootnote({ surface, now: siteNow, window: dataWindow, retentionMonths }, rows)),
    [fixedWindows, view.note, surface, siteNow, dataWindow, retentionMonths, rows],
  )

  const onPick = useCallback((p: Period) => setPeriod(p), [setPeriod])
  const onCustom = useCallback((r: DateSpan) => setPeriod('custom', r), [setPeriod])

  // The furthest day worth asking for: the page's newest day, or today. The calendar and
  // the forward arrow stop at the same edge, and the back arrow at the first day — an
  // arrow that steps into a span with no data would only bounce straight back through
  // the closest view (on Journeys, Yesterday → an empty Today → Yesterday again).
  const calendarMax = dataWindow && dataWindow.through < today ? dataWindow.through : today
  const picker: ViewPickerProps = useMemo(
    () =>
      fixedWindows
        ? {
            // The four windows, the rest greyed with one reason; no custom range, no
            // arrows, no calendar (DateRangePicker greys "Custom range…" with
            // `customReason` when it is handed no `onCustom`).
            label: view.label,
            suffix: null,
            tick: view.tick,
            rows,
            footnote,
            onPick,
            customReason: SHARE_FIXED_RANGES_REASON,
            now: siteNow,
          }
        : {
            label: view.label,
            suffix: view.suffix,
            tick: view.tick,
            rows,
            footnote,
            onPick,
            onCustom,
            onShift: shiftPeriod,
            shiftBackDisabled: noShift || (dataWindow != null && view.range.start <= dataWindow.from),
            shiftForwardDisabled: noShift || view.range.end >= calendarMax,
            calendar: {
              min: dataWindow ? dataWindow.from : undefined,
              max: calendarMax,
              maxDays,
              caption: daysCaption,
              range: view.range,
            },
            now: siteNow,
          },
    [fixedWindows, view, rows, footnote, onPick, onCustom, shiftPeriod, noShift, dataWindow, calendarMax, maxDays, daysCaption, siteNow],
  )

  return {
    period: view.period,
    dateRange: view.range,
    requestedPeriod: requested.period,
    requested,
    periodReady,
    rollingMinutes: activeRollingMinutes,
    remembered: stored && !isMode(stored.period) ? stored : null,
    view,
    setPeriod,
    restoreView,
    shiftPeriod,
    siteNow,
    picker,
  }
}
