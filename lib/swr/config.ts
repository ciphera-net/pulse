import { toast } from '@ciphera-net/facet'
import { isRangePreparing, rangePreparingRetryMs } from '@/lib/api/rangePreparing'

// * Standard SWR config for dashboard data
export const dashboardSWRConfig = {
  // 🔁 CORRECTED (PULSE-226): this used to say "Keep stale data visible while
  // revalidating (better UX)" — that is not what this flag does. SWR keeps the
  // last-known `data` rendered while a revalidation is in flight UNCONDITIONALLY
  // (it is how the `data`/`isValidating` pair is designed, not a side effect of
  // any option here); turning this on or off never changes that.
  //
  // What `revalidateOnFocus: false` actually does: it stops SWR's default
  // global behaviour of re-subscribing to the window `focus` and document
  // `visibilitychange` events and firing a revalidation on them (the config
  // default is `true` — see node_modules/swr/dist/_internal's `initFocus` and
  // the default config). It is off here by default because turning it on for
  // every key in this file unthrottled would mean every one of these dozens
  // of hooks refetches on every single tab/window switch. Hooks that actually
  // need a backgrounded tab to catch itself up opt back in individually, each
  // with its own `focusThrottleInterval` so flipping tabs can't turn into a
  // request storm — see useDashboard below for the first and fullest comment.
  revalidateOnFocus: false,
  // * Revalidate when reconnecting (fresh data after offline)
  revalidateOnReconnect: true,
  // * Retry failed requests (but not rate limits or auth errors)
  shouldRetryOnError: true,
  errorRetryCount: 3,
  // * Error retry interval with exponential backoff
  errorRetryInterval: 5000,
  // * Don't retry on 429 (rate limit) or 401/403 (auth) — retrying makes it worse
  onErrorRetry: (error: any, _key: string, _config: any, revalidate: any, { retryCount }: { retryCount: number }) => {
    // * A range the server is still preparing (a new site's longer range in its first minutes) is no failure: it is
    // * asked again after the answer's Retry-After for as long as the server says so, until data or another answer
    // * arrives, never capped at the three tries below (lib/api/rangePreparing.ts).
    if (isRangePreparing(error)) {
      setTimeout(() => revalidate({ retryCount }), rangePreparingRetryMs(error))
      return
    }
    if (error?.status === 429) {
      const retryAfter = error?.data?.retryAfter
      const message = retryAfter
        ? `Too many requests. Please try again in ${retryAfter} seconds.`
        : 'Too many requests. Please wait a moment and try again.'
      toast.error(message, { id: 'rate-limit' })
      return
    }
    if (error?.status === 401 || error?.status === 403) return
    if (retryCount >= 3) return
    setTimeout(() => revalidate({ retryCount }), 5000 * Math.pow(2, retryCount))
  },
}
