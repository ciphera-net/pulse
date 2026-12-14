/**
 * The line the dashboard shows under its toolbar while the server prepares the range it asked for
 * (lib/api/rangePreparing.ts): a small orange dot and what the page waits for, in place of an error. The page keeps
 * its loading look under it and fills in by itself (components/surfaces/DashboardSurface.tsx).
 */

/** The range in the line's words, from the period in the address (lib/constants/periods.ts). */
function rangeWords(period: string | null | undefined): string {
  if (period === '3m') return 'the last 3 months'
  if (period === '12m') return 'the last 12 months'
  if (period === 'all') return "all of this site's history"
  return 'this range'
}

export function rangePreparingWords(period: string | null | undefined): string {
  return `Getting ${rangeWords(period)} ready. On a new site this takes about two minutes, and the page fills in by itself.`
}

export function RangePreparingLine({ period }: { period: string | null | undefined }) {
  return (
    <p role="status" data-range-preparing="" className="mb-4 mt-1 flex items-center gap-2 text-sm text-neutral-400">
      <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-brand-orange" />
      <span>{rangePreparingWords(period)}</span>
    </p>
  )
}
