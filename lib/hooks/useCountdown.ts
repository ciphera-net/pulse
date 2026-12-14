'use client'

import { useCallback, useEffect, useState } from 'react'

export interface Countdown {
  /** Seconds to the end of the wait, read again every second, or null while there is none. */
  secondsLeft: number | null
  /** Starts a wait of `seconds`; a later answer from the server replaces it. */
  start: (seconds: number) => void
}

/**
 * A wait the server named, counted down on screen (the install check's limit, R294). The wait ends by itself, and
 * nothing outlives the page: a page opened later knows of no wait until the server names one again.
 */
export function useCountdown(): Countdown {
  const [end, setEnd] = useState<number | null>(null)
  const [now, setNow] = useState(0)
  useEffect(() => {
    if (end === null) return
    const tick = setInterval(() => {
      const t = Date.now()
      if (t >= end) setEnd(null)
      else setNow(t)
    }, 1000)
    return () => clearInterval(tick)
  }, [end])
  const start = useCallback((seconds: number) => {
    const t = Date.now()
    setNow(t)
    setEnd(t + seconds * 1000)
  }, [])
  return { secondsLeft: end === null ? null : Math.max(0, (end - now) / 1000), start }
}
