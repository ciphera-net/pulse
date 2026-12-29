import { toast } from '@ciphera-net/facet'
import type { RevalidatorOptions } from 'swr'
import { isRangeNotReady, isRangePreparing, rangePreparingRetryMs } from '@/lib/api/rangePreparing'

/**
 * The ask each read has scheduled while the server prepares its range, by SWR cache and key: only the latest is made.
 *
 * Every revalidation that meets a range_preparing answer comes to onErrorRetry below: the scheduled ask's own, and
 * also a return to the tab, a reconnect or a Retry. If each of them scheduled an ask of its own, each would start a
 * loop, and the loops would ask side by side for as long as the range is prepared, one more for every return to the
 * tab. So a newer answer's ask replaces the one an older answer scheduled: a read that waits on its range is asked
 * again once, Retry-After after its latest answer. (SWR's `dedupe`, passed on with every ask, keeps an ask that comes
 * due while another request for the read is in flight from sending a second one beside it.)
 */
const scheduledAsks = new WeakMap<object, Map<string, number>>()
/** The scope of a call that names no cache (SWR always names its own; a unit test may not). */
const NO_CACHE = {}
/** Every scheduled ask's number, never reused, so an old timer can never pass for a newer ask. */
let lastAsk = 0

function askAfter(cache: unknown, key: string, ms: number, ask: () => void) {
  const scope = typeof cache === 'object' && cache !== null ? cache : NO_CACHE
  const asks = scheduledAsks.get(scope) ?? new Map<string, number>()
  scheduledAsks.set(scope, asks)
  const id = ++lastAsk
  asks.set(key, id)
  setTimeout(() => {
    // A newer answer scheduled this read's next ask: this one is not made.
    if (asks.get(key) !== id) return
    asks.delete(key)
    ask()
  }, ms)
}

/**
 * A 4xx answer that a retry cannot change (owner, 15-12-2026): every 4xx but 408 (Request Timeout) and 425 (Too
 * Early). 429 has its own branch in onErrorRetry. Anything else, a 5xx included, is not a refusal.
 */
export function isFinalRefusal(status: unknown): boolean {
  return typeof status === 'number' && status >= 400 && status < 500 && status !== 408 && status !== 425
}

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
  // *
  // * Every ask passes SWR's own options on (`retryCount` and `dedupe: true`, "when retrying, deduplication is always
  // * enabled"), as SWR's default onErrorRetry does. Without `dedupe` an ask that came due while another request for
  // * the read was in flight sent a second one beside it, and both went on asking.
  onErrorRetry: (
    error: any,
    key: string,
    config: unknown,
    revalidate: (opts: RevalidatorOptions) => unknown,
    opts: RevalidatorOptions,
  ) => {
    const retryCount = opts.retryCount ?? 0
    // * A range the server is still preparing (a new site's longer range in its first minutes) is no failure: it is
    // * asked again after the answer's Retry-After for as long as the server says so, until data or another answer
    // * arrives, never capped at the three tries below (lib/api/rangePreparing.ts). One ask per read at a time (askAfter
    // * above); every page stops waiting after ten minutes (lib/swr/range-wait.ts, and dashboard-range-wait.ts for the
    // * main dashboard). These asks are no tries: a real failure after them still has its three.
    if (isRangePreparing(error)) {
      // SWR's config carries the read's cache (its declared type leaves it out).
      const cache = (config as { cache?: unknown } | null | undefined)?.cache
      askAfter(cache, key, rangePreparingRetryMs(error), () => revalidate({ ...opts, retryCount: 0, dedupe: true }))
      return
    }
    // * A page that waited its ten minutes has stopped asking (lib/swr/range-wait.ts).
    if (isRangeNotReady(error)) return
    if (error?.status === 429) {
      const retryAfter = error?.data?.retryAfter
      const message = retryAfter
        ? `Too many requests. Please try again in ${retryAfter} seconds.`
        : 'Too many requests. Please wait a moment and try again.'
      toast.error(message, { id: 'rate-limit' })
      return
    }
    // * A refusal is final (owner, 15-12-2026): a 4xx means the request itself cannot succeed (a range the server will
    // * not build, a malformed filter, a signed-out session, a site that is not there), so asking again repeats the
    // * same answer and its toast ("Failed to load dashboard analytics", three times for one refused range). 408 and
    // * 425 are the 4xx a retry can pass; 429 is answered above. A temporary failure (5xx) still retries.
    if (isFinalRefusal(error?.status)) return
    if (retryCount >= 3) return
    setTimeout(() => revalidate({ ...opts, dedupe: true }), 5000 * Math.pow(2, retryCount))
  },
}
