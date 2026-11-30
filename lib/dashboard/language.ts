// ---------------------------------------------------------------------------
// The language group a stored language tag belongs to (PULSE-173). Lives outside Locations.tsx so a leaf UI component
// (FilterPill, for the grouped-filter chip label) can use the SAME rule as the Languages card without importing a full
// dashboard card component. A tag's name ("English (United States)") is lib/dimensions/valueName's.
// ---------------------------------------------------------------------------

/**
 * The group key a raw stored language value reduces to (PULSE-173) —
 * lowercased primary BCP47 subtag, a POSIX `@...` modifier stripped first,
 * empty -> "Unknown". MUST mirror the backend's `LanguageGroupKey`
 * (internal/database/language_groups.go) byte for byte: it is what lets a
 * filter chip tell whether every member of a multi-value language filter
 * shares one base language, the same rule the server used to build the
 * grouped row in the first place.
 */
export function languageGroupKey(raw: string): string {
  let s = raw.replace(/@.*$/, '')
  const dash = s.indexOf('-')
  if (dash >= 0) s = s.slice(0, dash)
  s = s.toLowerCase()
  return s === '' ? 'Unknown' : s
}
