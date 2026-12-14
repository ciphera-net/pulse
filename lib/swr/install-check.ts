'use client'

import { useCallback, useState } from 'react'
import useSWR from 'swr'
import { toast } from '@ciphera-net/facet'
import { InstallCheckLimitError, getInstallCheck, startInstallCheck, type InstallCheckState } from '@/lib/api/install-check'
import { useCountdown } from '@/lib/hooks/useCountdown'

/**
 * A site's install check (every team since 23-11-2026): its last state, polled every 2 s while a check runs, and a way
 * to start one. Shared by Settings → General → Tracking script and the dashboard's install banner (option A,
 * 02-12-2026) through ONE SWR key, so a check started in one place is the check the other shows.
 *
 * `enabled: false` asks nothing (the banner reads it only when it offers the check). Starting needs `sites.edit` on the
 * server; callers offer the button only to people who have it.
 *
 * Past the site's limit (R294: 30 checks an hour, counted on the server) a start is refused with the time to wait:
 * `limit` counts it down, the latest check stays as it was, and callers hold the button and say when it can run again
 * (checkLimitLine). That is a wait, never a failure: no toast.
 */
export function useInstallCheck(siteId: string, enabled = true) {
  const key = enabled && siteId ? ['install-check', siteId] : null
  const read = () => getInstallCheck(siteId)
  const { data: check, mutate } = useSWR<InstallCheckState>(key, read, { revalidateOnFocus: false })
  // While a check runs, the same read again every 2 s, from a second hook on the same key (one cache, and requests
  // deduplicated). Its cadence is a number decided from the answer above, so it changes only when a check starts or
  // ends. SWR restarts a read's polling timer whenever `refreshInterval` changes, and the function passed here before
  // was a new one on every render: a screen that renders every second (the setup screen's countdown) started the
  // 2-second wait over each time, and a running check was never read again. A function made once would not do either:
  // its answer of 0 between checks stops SWR's timer for good, and nothing would start it again for the next check.
  useSWR<InstallCheckState>(key, read, { refreshInterval: check?.status === 'running' ? 2000 : 0, revalidateOnFocus: false })
  const [starting, setStarting] = useState(false)
  const { secondsLeft: limit, start: waitFor } = useCountdown()
  const run = useCallback(async () => {
    setStarting(true)
    try {
      const st = await startInstallCheck(siteId)
      await mutate(st, { revalidate: false })
    } catch (e) {
      if (e instanceof InstallCheckLimitError) waitFor(e.retryAfterSeconds)
      else toast.error("Couldn't start the check. Try again.")
    } finally {
      setStarting(false)
    }
  }, [siteId, mutate, waitFor])
  return { check, run, starting, checking: starting || check?.status === 'running', limit }
}
