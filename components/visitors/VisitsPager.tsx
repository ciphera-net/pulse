'use client'

import { formatNumber } from '@/lib/utils/format'

// The visitor's own page pages its visits with Previous and Next. It borrowed the Search page's pager, which became the
// dashboard's CardPager on 03-12-2026 (Search only); this keeps the visitor's page as it was. Moving this list onto
// CardPager too (R116) is a change of its own.

function PageButton({ label, disabled, onClick }: { label: string; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="inline-flex h-10 items-center rounded-none border border-border px-3 text-sm text-neutral-300 transition-colors duration-fast ease-apple hover:border-neutral-700 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-border disabled:hover:text-neutral-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
    >
      {label}
    </button>
  )
}

/** `page` is 0-based. Nothing when everything fits on one page. */
export function VisitsPager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  if (total <= pageSize) return null
  const from = page * pageSize + 1
  const to = Math.min((page + 1) * pageSize, total)
  return (
    <div className="flex items-center justify-between border-t border-border px-3 py-2.5">
      <span className="text-xs tabular-nums text-neutral-500">
        {formatNumber(from)} to {formatNumber(to)} of {formatNumber(total)}
      </span>
      <div className="flex items-center gap-2">
        <PageButton label="Previous" disabled={page === 0} onClick={() => onPage(page - 1)} />
        <PageButton label="Next" disabled={to >= total} onClick={() => onPage(page + 1)} />
      </div>
    </div>
  )
}
