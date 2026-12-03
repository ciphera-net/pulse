export type PctChangeResult =
  | { type: 'pct'; value: number }
  | { type: 'pp'; value: number }
  | { type: 'new' }
  | null

/**
 * The change from `previous` to `current` in whole percent. A change that rounds to nothing is a measured 0 (drawn as
 * a grey 0%, never with an arrow); `|| 0` keeps a rounded fall under half a percent from coming back as -0.
 */
export function pctChange(current: number, previous: number): PctChangeResult {
  if (previous === 0 && current === 0) return null
  if (previous === 0) return { type: 'new' }
  return { type: 'pct', value: Math.round(((current - previous) / previous) * 100) || 0 }
}

/**
 * pctChange, but null (no badge) when the comparison base is too small to be
 * meaningful — a 1→3 visitor week is "↑200%" only in the least useful sense.
 * Mirrors the dashboard KPI rule (Chart.tsx: previous-window visitors < 10).
 */
export function guardedPctChange(
  current: number,
  previous: number,
  previousBase: number,
  minBase = 10,
): PctChangeResult {
  if (previousBase < minBase) return null
  return pctChange(current, previous)
}

/**
 * Delta between two RATES, in percentage points. A relative change of a
 * percentage ("conversion up 344%") reads like traffic growth and is almost
 * always misread — a rate moves in points. Same small-base guard as
 * guardedPctChange, and no "new" state: a rate appearing where there was
 * none is a base-too-small case, not news.
 *
 * A rate that held steady (it rounds to 0.0) is a measured change of 0,
 * drawn as a grey "0pp" like a count's grey "0%" (29-11-2026); null stays
 * the answer for "nothing to compare with".
 */
export function guardedPointChange(
  current: number,
  previous: number,
  previousBase: number,
  minBase = 10,
): PctChangeResult {
  if (previousBase < minBase) return null
  const diff = Math.round((current - previous) * 10) / 10
  return { type: 'pp', value: diff || 0 }
}
