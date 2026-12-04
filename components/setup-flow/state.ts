'use client'

// The setup flow's state for one site (the flow plan, section 7.1): the answer and the platform kept in the address,
// the install check that looks by itself while the screen is open, what Pulse saw without a check, and the first
// visit. The lab drew all of this from its own canned values (lab/parts.tsx, useLab); here every part is the app's.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { getIntegration, type Integration } from '@/lib/integrations'
import type { InstallCheckState } from '@/lib/api/install-check'
import type { InstallStatusResponse } from '@/lib/api/sites'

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
  /** Seconds to the next look by itself, or null when none is coming (running, live, hidden, or the twenty are used). */
  nextLook: number | null
  /** The first visit is in: `install_status` is `active`. */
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
  /** The install check as `useInstallCheck` holds it. */
  check: InstallCheckState | undefined
  checking: boolean
  run: () => void | Promise<void>
  /** The platform Pulse found on the site, if any. */
  detectedId: string | null
  /** False where the person may not start a check (no `sites.edit`): the screen then looks at nothing by itself. */
  canCheck: boolean
}

export function useSetupFlow({ status, check, checking, run, detectedId, canCheck }: Inputs): SetupFlow {
  const params = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()

  const asked = params.get('route')
  const route: Route | null = isRoute(asked) ? asked : null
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
  const setPlatform = useCallback(
    (id: string) => {
      const q = new URLSearchParams(params.toString())
      if (!id || id === detected?.id) q.delete('platform')
      else q.set('platform', id)
      const rest = q.toString()
      router.replace(rest ? `${pathname}?${rest}` : pathname)
    },
    [detected, params, pathname, router],
  )

  const live = status?.install_status === 'active'
  const seen = status ? seenFrom(status.seen_on) : null

  // The looks by itself: one on arrival, then one a minute while the tab is visible, at most MAX_LOOKS.
  const [nextLook, setNextLook] = useState<number | null>(null)
  const looks = useRef(0)
  const runRef = useRef(run)
  runRef.current = run
  const busy = useRef(checking)
  busy.current = checking
  const watching = route !== null && canCheck && !live

  const look = useCallback(() => {
    if (busy.current) return
    void runRef.current()
    setNextLook(LOOK_EVERY_S)
  }, [])

  useEffect(() => {
    if (!watching) {
      setNextLook(null)
      return
    }
    const first = setTimeout(() => {
      if (looks.current < MAX_LOOKS && !busy.current) {
        looks.current += 1
        void runRef.current()
      }
      setNextLook(looks.current < MAX_LOOKS ? LOOK_EVERY_S : null)
    }, 0)
    const tick = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      setNextLook((s) => {
        if (s === null) return null
        if (s > 1) return s - 1
        if (looks.current >= MAX_LOOKS) return null
        if (!busy.current) {
          looks.current += 1
          void runRef.current()
        }
        return looks.current < MAX_LOOKS ? LOOK_EVERY_S : null
      })
    }, 1000)
    return () => {
      clearTimeout(first)
      clearInterval(tick)
    }
  }, [watching])

  return { route, setRoute, platform, detected, setPlatform, check, checking, look, nextLook: watching && !checking ? nextLook : null, live, seen }
}
