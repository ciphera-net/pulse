import { isRangePreparing, RANGE_NOT_READY, RANGE_PREPARING_WAIT_MS } from '@/lib/api/rangePreparing'

// ---------------------------------------------------------------------------
// A long range the server has not ready yet, on every page (29-12-2026).
//
// "This range is still being prepared" (lib/api/rangePreparing.ts) is no failure: the server is counting a large site's
// year, or building a new site's days, and the read is asked again when the answer says (lib/swr/config.ts). The main
// dashboard has waited it out since 12-12-2026 and says so (lib/swr/dashboard-range-wait.ts); every other page drew an
// error card for those seconds. Now a site read (useSiteSWR) that gets this answer is a read on its way.
//
// Not for ever: after the dashboard's own ten minutes of nothing else the answer becomes a plain failure. The page then
// draws its error with its reason, nothing asks by itself any more, and a Retry or coming back to the page starts over.
// ---------------------------------------------------------------------------

/** When each read's answers began to say so, without another answer in between. */
const since = new Map<string, number>()

/** Passes a read's answer on, and turns "still being prepared" into a plain failure once it has lasted too long. */
export async function withinTheWait<Data>(key: unknown, answer: Promise<Data>): Promise<Data> {
  const id = JSON.stringify(key)
  try {
    const data = await answer
    since.delete(id)
    return data
  } catch (error) {
    if (!isRangePreparing(error)) {
      since.delete(id)
      throw error
    }
    const began = since.get(id) ?? Date.now()
    if (Date.now() - began < RANGE_PREPARING_WAIT_MS) {
      since.set(id, began)
      throw error
    }
    since.delete(id)
    // The same error for whoever reads its reason or its kind, without the code that says "ask again".
    const was = error as Error & { data?: object }
    throw Object.assign(Object.create(Object.getPrototypeOf(was)) as object, was, { message: was.message, data: { ...was.data, code: RANGE_NOT_READY } })
  }
}
