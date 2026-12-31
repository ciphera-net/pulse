import { useEffect } from 'react'
import { isRangePreparing } from '@/lib/api/rangePreparing'
import { isFinalRefusal } from '@/lib/swr/config'
import { onReturn } from '@/lib/utils/page-return'

// ---------------------------------------------------------------------------
// A report that was left open is read again when somebody comes back to it.
//
// A page can stay open for a night or a week. SWR asks nothing while the page is
// hidden, several reports have no timer at all, and SWR's timer stops for good at
// a read that failed. So until 29-12-2026 somebody who came back in the morning
// read the evening's figures: on Journeys, Funnels, Search and CDN until they
// reloaded the page. This is one rule for every site read (useSiteSWR) in place of
// an option on each of them, which the next report would forget.
//
// Its other half is the day itself: useSiteDay moves "Last 30 days" on at midnight.
// ---------------------------------------------------------------------------

/** How old an answer may be when somebody comes back to the page. */
export const STALE_AFTER = 5 * 60_000

/** When each read was answered last, the newest at the end; FAILED for one that has no answer and could have one now. */
const answered = new Map<string, number>()
const FAILED = 0
const MOST_KEPT = 500

const idOf = (key: unknown): string => JSON.stringify(key)

function note(id: string, at: number) {
  answered.delete(id)
  answered.set(id, at)
  if (answered.size > MOST_KEPT) answered.delete(answered.keys().next().value as string)
}

/** Passes a read's answer on and remembers when it came. */
export async function noteAnswer<Data>(key: unknown, answer: Promise<Data>): Promise<Data> {
  const id = idOf(key)
  try {
    const data = await answer
    note(id, Date.now())
    return data
  } catch (error) {
    // A refusal is an answer as well, and a range the server still prepares is being asked for already (lib/swr/config.ts).
    const status = (error as { status?: unknown } | null | undefined)?.status
    note(id, isRangePreparing(error) || isFinalRefusal(status) ? Date.now() : FAILED)
    throw error
  }
}

const readers = new Set<() => void>()
let stop: (() => void) | undefined
let soon: ReturnType<typeof setTimeout> | undefined

function join(reader: () => void): () => void {
  // A moment later than the return itself: a new day replaces the questions first, and yesterday's are not asked.
  stop ??= onReturn(() => {
    clearTimeout(soon)
    soon = setTimeout(() => { for (const read of [...readers]) read() }, 50)
  })
  readers.add(reader)
  return () => {
    readers.delete(reader)
    if (readers.size > 0) return
    clearTimeout(soon)
    stop?.()
    stop = undefined
  }
}

/**
 * Asks a read again (`ask`: SWR's bound mutate) when the page is seen again and its answer is older than STALE_AFTER, or
 * it failed. The answer on screen stays until the new one is there. `key` is the read's SWR key, null while it asks for
 * nothing; a key that several hooks read is asked for once.
 */
export function useReadAgain(key: unknown, ask: () => unknown, enabled = true): void {
  const id = enabled && key ? idOf(key) : ''
  useEffect(() => {
    if (!id) return
    return join(() => {
      const at = answered.get(id)
      // Not known: its first question is still under way. Offline: SWR asks once the connection is back.
      if (at === undefined || Date.now() - at < STALE_AFTER || navigator.onLine === false) return
      note(id, Date.now())
      void ask()
    })
  }, [id, ask])
}
