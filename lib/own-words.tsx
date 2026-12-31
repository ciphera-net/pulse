import type { ReactNode } from 'react'
import { isAutomatic } from '@/lib/dashboard/events'
import { EVENT_PROPERTY_SCOPE, eventPropertyOf, propertyKeysEvent } from '@/lib/filters'
import type { SaidParts } from '@/lib/visitors/trail'

// ---------------------------------------------------------------------------
// What stays letter for letter when the browser translates the page (29-12-2026).
//
// Chrome and Safari offer to translate a page, and they translate every word on it. Our words are meant to be: a
// reader gets the dashboard in their own language. The customer's words are not: "/bikes" is a page's address, and
// "/fietsen" is a page that does not exist; an event, a funnel, a campaign or a search word is what they typed or
// what Google answered, and is looked up by exactly that. `translate="no"` on the element that holds one says so.
//
// A name inside a sentence of ours goes in <Own>, so the sentence is translated around it.
// A value whose kind is only known when it is drawn (a filter, a compact list) asks ownWords().
// ---------------------------------------------------------------------------

/** The kinds that are always the customer's: addresses of pages, and what was typed into a tag or a search box. */
const OWN_KINDS: ReadonlySet<string> = new Set([
  'page', 'path', 'entry_path', 'exit_path', 'keyword', 'timezone',
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
])
/** The words of ours that stand where a referrer does. */
const OUR_REFERRERS: ReadonlySet<string> = new Set(['direct', 'shared link', 'unknown'])
/** Stored for the row a capped list folds the rest into ("Other"), and for a value that is not there ("(none)"): ours, whatever the list holds. */
const OUR_ROWS: ReadonlySet<string> = new Set(['(other)', ''])

/**
 * `translate` for a value of a dimension: "no" where the value is the customer's own, undefined where the word is ours
 * or everyone's (a country, a device, a channel, "Direct", an event Pulse names itself).
 */
export function ownWords(dimension: string, value?: string | null): 'no' | undefined {
  if (value != null && OUR_ROWS.has(value)) return undefined
  if (OWN_KINDS.has(dimension) || eventPropertyOf(dimension)) return 'no'
  if (dimension === 'referrer') return !value || OUR_REFERRERS.has(value.trim().toLowerCase()) ? undefined : 'no'
  // The Filter panel's steps on the way to an event's property: the events, then one event's keys.
  if (dimension === 'event' || dimension === 'event_name' || dimension === EVENT_PROPERTY_SCOPE) return value && isAutomatic(value) ? undefined : 'no'
  const keysOf = propertyKeysEvent(dimension)
  if (keysOf) return isAutomatic(keysOf) ? undefined : 'no'
  return undefined
}

/** `translate` for an event's name: a goal carries the name the customer gave it, also on an event Pulse writes itself. */
export function ownEvent(row: { event_name: string; display_name?: string | null }): 'no' | undefined {
  return row.display_name?.trim() ? 'no' : ownWords('event', row.event_name)
}

/** `translate` for the name of a filter's kind: "Page" is ours, "Sign-ups: Plan" names the customer's event. */
export function ownKind(dimension: string): 'no' | undefined {
  const event = eventPropertyOf(dimension)?.event ?? propertyKeysEvent(dimension)
  return event && !isAutomatic(event) ? 'no' : undefined
}

/** The customer's own words inside a sentence of ours. */
export function Own({ children }: { children: ReactNode }) {
  return <span translate="no">{children}</span>
}

/** A sentence of ours round the customer's word, from its parts (lib/visitors/trail). */
export function Said({ parts }: { parts: SaidParts }) {
  return <>{parts.before}{parts.own !== undefined && <Own>{parts.own}</Own>}{parts.after}</>
}
