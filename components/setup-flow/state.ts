'use client'

// The setup flow's state for one site (the flow plan, section 7.1): the answer and the platform kept in the address,
// the install check that looks by itself while the screen is open, what Pulse saw without a check, and the first
// visit. The lab drew all of this from its own canned values (lab/parts.tsx, useLab); here every part is the app's.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { getIntegration, type Integration } from '@/lib/integrations'
import type { InstallCheckState } from '@/lib/api/install-check'
import type { InstallStatusResponse } from '@/lib/api/sites'
import type { DataWindowRead } from '@/lib/swr/dashboard'
import { firstVisitIn } from './first-visit'

export const ROUTES = ['self', 'assistant', 'someone'] as const
export type Route = (typeof ROUTES)[number]
export const isRoute = (v: string | null | undefined): v is Route => !!v && (ROUTES as readonly string[]).includes(v)

/**
 * How often the screen looks again while it is open, and how many looks one stay on it may start. The lab looked every
 * 14 s; the real check opens the site in the one test browser that also measures performance, so the screen looks
 * once on arrival and then once a minute, and stops after twenty (twenty minutes); "Look now" is always there.
 */
export const LOOK_EVERY_S = 60
export const MAX_LOOKS = 20

/** Where the site's script ran while its visits were not counted (install status's `seen_on`, hints and never facts). */
export interface Seen {
  /** It ran on the person's own computer (every such host is stored as `localhost`). */
  local: boolean
  /** The latest other address it ran on, or null. */
  other: string | null
}

/**
 * `seen_on` as the server sends it: a list, or null when it could not be read. Anything else reads as unknown, and an
 * entry that is not an object with a string host and a known kind is left out. Pure.
 */
export function seenFrom(raw: unknown): Seen | null {
  if (!Array.isArray(raw)) return null
  let local = false
  let other: string | null = null
  for (const s of raw) {
    if (!s || typeof s !== 'object') continue
    const { host, kind } = s as { host?: unknown; kind?: unknown }
    if (typeof host !== 'string' || !host) continue
    if (kind === 'local') local = true
    else if (kind === 'other' && other === null) other = host
  }
  return { local, other }
}

export interface SetupFlow {
  /** The answer to "Who adds Pulse to (the site)?", or null while it is asked. */
  route: Route | null
  setRoute: (route: Route | null) => void
  /**
   * The platform the steps are for: what Pulse found, until the person picks another (`?platform=`). Null when Pulse
   * found none and none is picked: the steps are then the universal tag's, as today's script panel shows them.
   */
  platform: Integration | null
  detected: Integration | null
  setPlatform: (id: string) => void
  /** The latest install check, as the app's own hook holds it. */
  check: InstallCheckState | undefined
  checking: boolean
  /** "Look now": starts a check at once, and the next look by itself comes a full minute after it. */
  look: () => void
  /**
   * Whether the latest look was one the person asked for ("Look now"). A look by itself that finds no script reads as
   * a step still open; one the person asked for gets the app's own sentence (routes.tsx, useCheckView).
   */
  asked: boolean
  /**
   * Seconds to the next look by itself, or null when none is coming (running, live, hidden, the twenty are used, or the
   * site's checks are past their limit).
   */
  nextLook: number | null
  /**
   * Seconds until a look may start again, while the site's checks are past their limit (R294: 30 an hour, counted on
   * the server); null otherwise. Meanwhile no look starts, by itself or on "Look now", and the latest look stays shown.
   */
  limit: number | null
  /**
   * The first visit is in: `install_status` is `active` and the dashboard's data window shows it (R295, first-visit.tsx
   * firstVisitIn). The status turns at the first visit's stamp, before the visit is stored, so the screen waits for the
   * window and says so only once the dashboard has the visit to show.
   */
  live: boolean
  seen: Seen | null
}

/** The platform for an id from the address, or what was found, or none (the universal tag). */
function platformFor(id: string | null, detected: Integration | null): Integration | null {
  return (id && getIntegration(id)) || detected
}

interface Inputs {
  /** The install status as `useInstallStatus` holds it (polled while the first visit is awaited). */
  status: (InstallStatusResponse & { seen_on?: unknown }) | undefined
  /** The dashboard's data window as `useDataWindowRead` holds it: the first visit is in once it shows it (R295). */
  history: DataWindowRead
  /** The install check as `useInstallCheck` holds it. */
  check: InstallCheckState | undefined
  checking: boolean
  run: () => void | Promise<void>
  /** Seconds until a check may start again past the site's limit (R294), or null when one may start. */
  limit: number | null
  /** The platform Pulse found on the site, if any. */
  detectedId: string | null
  /** False where the person may not start a check (no `sites.edit`): the screen then looks at nothing by itself. */
  canCheck: boolean
  /** A platform was picked (its registry id; the found one when the person goes back to it). */
  onPlatform?: (id: string) => void
  /**
   * The answer while the address names none. The setup screen asks the question, so it has none; the dashboard with
   * the setup inside (part 4) asks nothing and starts on "I add it myself", as the lab's coming-back page does.
   */
  defaultRoute?: Route
}

export function useSetupFlow({ status, history, check, checking, run, limit, detectedId, canCheck, onPlatform, defaultRoute }: Inputs): SetupFlow {
  const params = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()

  const inAddress = params.get('route')
  const route: Route | null = isRoute(inAddress) ? inAddress : (defaultRoute ?? null)
  const setRoute = useCallback(
    (next: Route | null) => {
      const q = new URLSearchParams(params.toString())
      if (next) q.set('route', next)
      else q.delete('route')
      const rest = q.toString()
      router.replace(rest ? `${pathname}?${rest}` : pathname)
    },
    [params, pathname, router],
  )

  const detected = useMemo(() => (detectedId && getIntegration(detectedId)) || null, [detectedId])
  const platform = platformFor(params.get('platform'), detected)
  const pickRef = useRef(onPlatform)
  const setPlatform = useCallback(
    (id: string) => {
      const q = new URLSearchParams(params.toString())
      if (!id || id === detected?.id) q.delete('platform')
      else q.set('platform', id)
      const rest = q.toString()
      router.replace(rest ? `${pathname}?${rest}` : pathname)
      if (id) pickRef.current?.(id)
    },
    [detected, params, pathname, router],
  )

  const live = firstVisitIn(status?.install_status, history.window, history.failed)
  const seen = status ? seenFrom(status.seen_on) : null
  const limited = limit !== null

  // The looks by itself: one on arrival, then one a minute while the tab is visible, at most MAX_LOOKS.
  const [nextLook, setNextLook] = useState<number | null>(null)
  const [asked, setAsked] = useState(false)
  const looks = useRef(0)
  const runRef = useRef(run)
  const busy = useRef(checking)
  // Past the site's limit no look starts; the timer keeps its minute and the next look goes out once the limit ends.
  const held = useRef(limited)
  // The latest inputs for the timers and the callbacks, kept after each render (a ref is never written during one).
  useEffect(() => {
    pickRef.current = onPlatform
    runRef.current = run
    busy.current = checking
    held.current = limited
  })
  const watching = route !== null && canCheck && !live
  // Puts the timer's own count back to a full minute; set by the effect below while it runs.
  const restart = useRef<() => void>(() => {})

  // "Look now": a look at once, and the minute starts over, on screen and in the timer.
  const look = useCallback(() => {
    if (busy.current || held.current) return
    setAsked(true)
    void runRef.current()
    restart.current()
    // A countdown only while looks by themselves remain: after the last one, nothing would count it down.
    setNextLook(looks.current < MAX_LOOKS ? LOOK_EVERY_S : null)
  }, [])

  useEffect(() => {
    if (!watching) return
    // A look by itself, started from a timer. Never inside a state updater: React may call an updater twice.
    const byItself = () => {
      if (looks.current >= MAX_LOOKS || busy.current || held.current) return
      looks.current += 1
      setAsked(false)
      void runRef.current()
    }
    const first = setTimeout(() => {
      byItself()
      setNextLook(looks.current < MAX_LOOKS ? LOOK_EVERY_S : null)
    }, 0)
    let left = LOOK_EVERY_S
    const tick = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      left -= 1
      if (left <= 0) {
        byItself()
        left = LOOK_EVERY_S
      }
      if (looks.current >= MAX_LOOKS) {
        // The last look has gone out: no countdown, and no timer left running for the rest of the visit.
        setNextLook(null)
        clearInterval(tick)
        return
      }
      setNextLook(left)
    }, 1000)
    restart.current = () => {
      left = LOOK_EVERY_S
    }
    return () => {
      clearTimeout(first)
      clearInterval(tick)
      restart.current = () => {}
      // No countdown stands for a watch that has ended; a new one starts from its own first look.
      setNextLook(null)
    }
  }, [watching])

  return {
    route,
    setRoute,
    platform,
    detected,
    setPlatform,
    check,
    checking,
    look,
    asked,
    nextLook: watching && !checking && !limited ? nextLook : null,
    limit,
    live,
    seen,
  }
}
