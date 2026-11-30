import type { FilterSuggestion } from '@/lib/filters'
import { groupSameRows } from '@/lib/dashboard/sameRows'
import { dimensionValueName } from '@/lib/dimensions/valueName'

/** One stored value of a dimension's list, before it is named. */
export interface StoredValue {
  value: string
  count: number
  /** A city's or a region's country, for its flag and a region's name. */
  country?: string
}

/**
 * A dimension's values as a filter's suggestions, each named as every page names it (lib/dimensions/valueName):
 * "Desktop", "Belgium", "Google". Only the label is named; what a suggestion filters by is always the stored value.
 * Stored values that read the same (google.com beside www.google.com, `en-US` beside `en-us`) are one suggestion, which
 * filters by all of them, the most counted first (a list never draws the same row twice). A city or region keeps its
 * country apart: two places of one name in two countries are two rows, each with its flag. With nothing to merge, the
 * list keeps its order.
 */
export function namedSuggestions(dimension: string, rows: readonly StoredValue[]): FilterSuggestion[] {
  const label = (row: StoredValue) => dimensionValueName(dimension, row.value, { country: row.country })
  return groupSameRows(rows, (row) => `${row.country ?? ''}|${label(row)}`).map((parts) => {
    const ordered = [...parts].sort((a, b) => b.count - a.count)
    const lead = ordered[0]
    return {
      value: lead.value,
      label: label(lead),
      count: parts.reduce((sum, part) => sum + part.count, 0),
      ...(lead.country ? { country: lead.country } : {}),
      ...(parts.length > 1 ? { values: ordered.map((part) => part.value) } : {}),
    }
  })
}
