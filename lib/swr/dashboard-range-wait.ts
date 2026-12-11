'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { isRangePreparing, RANGE_PREPARING_WAIT_MS } from '@/lib/api/rangePreparing'
import { useDashboard } from '@/lib/swr/dashboard'

/** The read the page stopped waiting on, and that read's last answer. */
interface Stopped {
  read: string
  answer: unknown
}

export interface DashboardRangeWait {
  /** The dashboard's read, as useDashboard answers it. */
  dashboard: ReturnType<typeof useDashboard>
  /**
   * Set once the page has stopped waiting on this read: `answer` is its last answer, and the read is not asked again
   * until `startOver`. Null while the page waits on the read, or has nothing to wait on.
   */
  stopped: { answer: unknown } | null
  /** Retry: ask the read again, and give a range still being prepared another ten minutes. */
  startOver: () => void
}

/**
 * The dashboard's read (useDashboard), with how long the page waits on a range the server is still preparing
 * (lib/api/rangePreparing.ts).
 *
 * While each answer says range_preparing, the read is asked again after its Retry-After (lib/swr/config.ts), and on a
 * new site the range is ready in about two minutes. A server that never gets it ready must not keep the page waiting
 * for ever: after ten minutes (RANGE_PREPARING_WAIT_MS) of range_preparing answers in a row for one read, the page
 * stops asking and says the read failed, with Retry, as it says any other failure
 * (components/surfaces/DashboardSurface.tsx). It stops asking the way it asks nothing while the period is unresolved:
 * the read is handed no range, so its key is null, no request leaves, and an ask already scheduled finds no read to
 * revalidate.
 *
 * Retry (`startOver`) and another read (another range, filter or bucket, or coming back to the one the page stopped
 * on) start over. Any other answer (data, another error) ends the wait too, and the next range_preparing answer starts
 * a new ten minutes.
 */
export function useDashboardRangeWait(
  siteId: string,
  start: string,
  end: string,
  interval?: string,
  filters?: string,
  period?: string,
  minutes?: number,
): DashboardRangeWait {
  // The read, by everything that names it (useDashboard keys on the same).
  const read = JSON.stringify([siteId, start, end, interval ?? null, filters ?? null, period ?? null, minutes ?? null])
  const [stoppedOn, setStoppedOn] = useState<Stopped | null>(null)
  // Another read starts over. Put back while rendering, not in an effect: React renders again at once, before anything
  // is drawn or asked.
  if (stoppedOn !== null && stoppedOn.read !== read) setStoppedOn(null)
  const stopped = stoppedOn !== null && stoppedOn.read === read ? stoppedOn : null

  const dashboard = useDashboard(
    siteId,
    stopped ? '' : start,
    stopped ? '' : end,
    interval,
    filters,
    stopped ? undefined : period,
    stopped ? undefined : minutes,
  )

  // The read's latest answer while it has no data. Kept for the moment the page stops: the error card states it.
  const answer = dashboard.data === undefined ? dashboard.error : undefined
  const preparing = isRangePreparing(answer)
  const latest = useRef<unknown>(undefined)
  useEffect(() => {
    latest.current = answer
  })

  // When this read's answers began to say range_preparing, without another answer in between.
  const since = useRef<{ read: string; at: number } | null>(null)
  useEffect(() => {
    if (!preparing) {
      since.current = null
      return
    }
    if (since.current === null || since.current.read !== read) since.current = { read, at: Date.now() }
    const left = Math.max(0, since.current.at + RANGE_PREPARING_WAIT_MS - Date.now())
    const timer = setTimeout(() => setStoppedOn({ read, answer: latest.current }), left)
    return () => clearTimeout(timer)
  }, [preparing, read])

  const startOver = useCallback(() => setStoppedOn(null), [])
  return { dashboard, stopped: stopped ? { answer: stopped.answer } : null, startOver }
}
