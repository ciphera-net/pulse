'use client'

import { useState } from 'react'

/**
 * The last value that was not undefined, held while a new answer loads, for one subject.
 *
 * Since 08-12-2026 no site read keeps an old answer on screen while a new one loads: a new filter, period, tab or
 * page shows the page's loading shapes (lib/swr/__tests__/no-old-answer.test.tsx). A few things a page takes from those
 * answers are not about the question at all: who is on the site right now, which monitor watches it, how many steps a
 * visit has, the order rows had, whether the page has loaded once. Those may be held across the wait with this hook,
 * so the page neither claims "nobody is here" nor drops its controls for a full-page skeleton. Never hold an answer's
 * figures with it: those are what the loading shapes stand in for.
 *
 * `subject` names what the value belongs to (a site, a visit): when it changes, nothing is carried over.
 *
 * Set during render (React's "storing information from previous renders" pattern), so the held value is there on the
 * same render the answer goes missing, with no effect and no extra paint in between.
 */
export function useLastDefined<T>(value: T | undefined, subject = ''): T | undefined {
  const [held, setHeld] = useState<{ subject: string; value: T | undefined }>({ subject, value })
  if (held.subject !== subject) {
    setHeld({ subject, value })
    return value
  }
  if (value !== undefined && value !== held.value) setHeld({ subject, value })
  return value !== undefined ? value : held.value
}
