/**
 * A read the server cannot build yet: a new site's longer range (the last 12 months, All time) in the first minutes
 * after its first visit, while the server prepares it. The server answers HTTP 503 with `Retry-After: 15` and
 * `{"error": "This range is still being prepared. Try again in a moment.", "code": "range_preparing"}` (it answered 422
 * before, and the page said "Couldn't load the dashboard" until a reload).
 *
 * Nothing is wrong with the request, so it is no error to show: the dashboard keeps its toolbar and its cards' loading
 * look, with one line saying what it waits for (components/surfaces/DashboardSurface.tsx), and the read is asked again
 * after Retry-After seconds until the answer is data or another error (lib/swr/config.ts). After ten minutes of it the
 * dashboard stops asking and says the read failed (lib/swr/dashboard-range-wait.ts). Every other page reads it as
 * loading, for the same ten minutes (lib/swr/range-wait.ts).
 */

/** The answer's `code`. */
export const RANGE_PREPARING = 'range_preparing'

/**
 * The wait when the answer names none. Cloud's dashboard reads the API on another origin, where Retry-After is hidden
 * unless the API exposes it, so this is the server's own figure.
 */
export const RANGE_PREPARING_RETRY_SECONDS = 15

/**
 * How long the dashboard waits on one read whose answers all say the range is being prepared, in ms: ten minutes, five
 * times what a new site takes. A server that never gets the range ready is a failure, and the page then says so
 * (lib/swr/dashboard-range-wait.ts).
 */
export const RANGE_PREPARING_WAIT_MS = 10 * 60 * 1000

/** The code of the plain failure such an answer becomes once a page has waited long enough (lib/swr/range-wait.ts). */
export const RANGE_NOT_READY = 'range_not_ready'

/** Whether a failed read is a page that has stopped waiting: nothing asks for it again by itself. */
export function isRangeNotReady(error: unknown): boolean {
  return (error as { data?: { code?: unknown } } | null | undefined)?.data?.code === RANGE_NOT_READY
}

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
