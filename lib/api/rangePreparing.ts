/**
 * A read the server cannot build yet: a new site's longer range (the last 12 months, All time) in the first minutes
 * after its first visit, while the server prepares it. The server answers HTTP 503 with `Retry-After: 15` and
 * `{"error": "This range is still being prepared. Try again in a moment.", "code": "range_preparing"}` (it answered 422
 * before, and the page said "Couldn't load the dashboard" until a reload).
 *
 * Nothing is wrong with the request, so it is no error to show: the dashboard keeps its loading look with one line
 * saying what it waits for (components/surfaces/DashboardSurface.tsx), and the read is asked again after Retry-After
 * seconds until the answer is data or another error (lib/swr/config.ts).
 */

/** The answer's `code`. */
export const RANGE_PREPARING = 'range_preparing'

/**
 * The wait when the answer names none. Cloud's dashboard reads the API on another origin, where Retry-After is hidden
 * unless the API exposes it, so this is the server's own figure.
 */
export const RANGE_PREPARING_RETRY_SECONDS = 15

/** Whether a failed read is the server saying the range is still being prepared. */
export function isRangePreparing(error: unknown): boolean {
  const e = error as { status?: unknown; data?: { code?: unknown } } | null | undefined
  return e?.status === 503 && e.data?.code === RANGE_PREPARING
}

/** How long to wait before asking again, in ms: the answer's Retry-After (lib/api/client.ts keeps it), else 15 s. */
export function rangePreparingRetryMs(error: unknown): number {
  const seconds = (error as { data?: { retryAfter?: unknown } } | null | undefined)?.data?.retryAfter
  const wait = typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0 ? seconds : RANGE_PREPARING_RETRY_SECONDS
  return wait * 1000
}
