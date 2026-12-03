// ---------------------------------------------------------------------------
// Column sorting for the Search Console tables — pure functions, no React.
// The API caps limit at 200 and only orders by clicks, so an active sort
// re-ranks the top SORT_FETCH rows client-side.
// ---------------------------------------------------------------------------

export const SORT_FETCH = 200

export type SortCol = 'clicks' | 'impressions' | 'ctr' | 'position'

export interface SortState {
  col: SortCol
  dir: 'desc' | 'asc'
}

// * ?s= grammar: "clicks" (desc) or "clicks:asc". Anything else → no sort.
export function parseSort(raw: string | null): SortState | null {
  if (!raw) return null
  const [col, dir] = raw.split(':')
  if (!['clicks', 'impressions', 'ctr', 'position'].includes(col)) return null
  return { col: col as SortCol, dir: dir === 'asc' ? 'asc' : 'desc' }
}

export function serializeSort(sort: SortState | null): string | null {
  if (!sort) return null
  return sort.dir === 'asc' ? `${sort.col}:asc` : sort.col
}

// * Stable sort; rows without a position always sink to the bottom regardless
// * of direction — "unknown" is not a rank.
export function sortRows<T extends { clicks: number; impressions: number; ctr: number; position: number | null }>(
  rows: T[],
  sort: SortState | null,
): T[] {
  if (!sort) return rows
  const sign = sort.dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const av = a[sort.col]
    const bv = b[sort.col]
    if (av == null && bv == null) return 0
    if (av == null) return 1
    if (bv == null) return -1
    return (av - bv) * sign
  })
}

/**
 * The figure a row's bar draws: the one its list is ordered by, clicks unless a column sorts it by impressions or
 * click rate. A position is a place and not an amount, so a list sorted by position keeps the bar on clicks. Until
 * 03-12-2026 the bars drew impressions while the rows were ordered by clicks (S pain point 6), so a row with fewer
 * clicks could carry the longer bar.
 */
export function barFigure(sort: SortState | null): 'clicks' | 'impressions' | 'ctr' {
  return sort?.col === 'impressions' || sort?.col === 'ctr' ? sort.col : 'clicks'
}

/** Each row's bar, against the largest of that figure among the rows. */
export function barShares<R extends { clicks: number; impressions: number; ctr: number }>(rows: R[], sort: SortState | null): (row: R) => number {
  const key = barFigure(sort)
  const max = Math.max(...rows.map((r) => r[key]), 0)
  return (row) => (max > 0 ? row[key] / max : 0)
}
