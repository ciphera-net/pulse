'use client'

import { GEO_CREDIT } from '@/lib/edition'
import { useDashboardFrame } from '@/lib/dashboard/frame'

/**
 * The credit a list of places owes its source (lib/edition.ts, GEO_CREDIT), or nothing where none is owed, as in
 * Cloud. In a block's footer row (lib/dashboard/frame.tsx, CardFooter) it sits at the right end and leaves the middle
 * to the page numbers; anywhere else it is a line of its own, at the right (plan §24 C: the location card
 * on every tab, and the same line under other lists of places). The pager's own colours.
 *
 * Below the sm breakpoint it is an ordinary item at the row's end and the pager centres in what is left: pinned to
 * the right edge of a 306 px phone row it covered the pager by 14 to 17 px (measured 08-12-2026 on the location card
 * and the visitors list), while from 768 px up it kept 83 px or more clear of it.
 */
export function GeoCredit() {
  const frame = useDashboardFrame()
  if (!GEO_CREDIT) return null
  return (
    <a
      href={GEO_CREDIT.href}
      target="_blank"
      rel="noopener noreferrer"
      data-testid="geo-credit"
      className={`${frame ? 'shrink-0 sm:absolute sm:inset-y-0 sm:right-0 sm:flex sm:items-center' : 'block text-right'} text-[11px] text-neutral-500 transition-colors duration-fast ease-apple hover:text-neutral-300`}
    >
      {GEO_CREDIT.label}
    </a>
  )
}
