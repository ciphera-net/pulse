'use client'

import { useCallback, useSyncExternalStore } from 'react'
import { onReturn } from '@/lib/utils/page-return'
import { shiftDayKey, zoneDayKey, zoneDayStartMs } from '@/lib/utils/siteTime'

/**
 * Calls `changed` when the next day begins at `timezone`, and each time the page is seen again (a hidden page keeps no
 * timer: its browser may stop it, and every hidden tab of a country would otherwise read at the same second).
 */
export function watchSiteDay(timezone: string | null | undefined, changed: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const check = () => {
    clearTimeout(timer)
    if (document.visibilityState === 'hidden') return
    const now = Date.now()
    // The next day is 23, 24 or 25 hours long, so it is worked out again every time.
    const next = zoneDayStartMs(shiftDayKey(zoneDayKey(new Date(now), timezone), 1), timezone)
    timer = setTimeout(check, next > now ? next - now : 60_000)
    changed()
  }
  const stop = onReturn(check)
  check()
  return () => {
    clearTimeout(timer)
    stop()
  }
}

/**
 * The day at `timezone` ("2026-12-29"), which renders its caller again once the next one has begun. A page that stays
 * open has no other reason to render at midnight, and its relative views ("Today", "Last 30 days") are worked out from
 * the day it was rendered on.
 */
export function useSiteDay(timezone: string | null | undefined): string {
  const subscribe = useCallback((changed: () => void) => watchSiteDay(timezone, changed), [timezone])
  return useSyncExternalStore(subscribe, () => zoneDayKey(new Date(), timezone), () => '')
}
