import { EVENT_KIND } from '@/lib/filters'
import { eventName } from '@/lib/dashboard/events'
import { alpha3ToAlpha2 } from '@/lib/utils/countryCodes'
import { getReferrerDisplayName } from '@/lib/utils/icons'

// ---------------------------------------------------------------------------
// What a stored dimension value is called, on every page (30-11-2026). The dashboard's blocks are the reference and
// this is their naming, in one place, so a value reads the same wherever it is shown:
//   Locations    a country by its name, and GeoIP's pseudo-codes by theirs ("Tor Network"); a region and a city as
//                stored (the server stores their names); a language with its region ("English (United States)"); a
//                timezone with its offset ("Europe/Brussels (GMT+1)")
//   Technology   a browser, system, device or screen size with a capital, its own casing kept ("iOS", "macOS")
//   Sources      a referrer by its brand ("Google"), and a campaign's source the same way
//   Events       an event by the name the Events block gives it ("Outbound clicks", "Add to cart")
// Pages, channels and the other campaign values read as stored.
//
// Only what a page SHOWS comes from here. A filter, a link or a read always carries the stored value.
// ---------------------------------------------------------------------------

/** GeoIP's pseudo-codes, places that are no country, named as the Locations block names them. */
const SPECIAL_PLACES = new Map([
  ['T1', 'Tor Network'],
  ['A1', 'Anonymous Proxy'],
  ['A2', 'Satellite Provider'],
  ['O1', 'Other'],
  ['EU', 'Europe'],
  ['AP', 'Asia/Pacific'],
])
/** The pseudo-codes that can stand where a city is stored. */
const SPECIAL_CITIES = new Set(['T1', 'A1', 'A2', 'O1'])

/** The stored word for a value GeoIP or the browser did not give. */
const UNKNOWN = 'Unknown'

// One Intl.DisplayNames a type, made on first use and kept: a list names hundreds of values on every render.
const displayNames = new Map<'region' | 'language', Intl.DisplayNames | null>()
function namesOf(type: 'region' | 'language'): Intl.DisplayNames | null {
  if (!displayNames.has(type)) {
    let names: Intl.DisplayNames | null = null
    try {
      names = new Intl.DisplayNames(['en'], { type })
    } catch {
      // An engine without Intl.DisplayNames: every code reads as stored.
    }
    displayNames.set(type, names)
  }
  return displayNames.get(type) ?? null
}

/** "BE" is "Belgium", "T1" is "Tor Network"; a code Intl does not know reads as stored. */
function countryName(code: string): string {
  if (code === UNKNOWN) return UNKNOWN
  const special = SPECIAL_PLACES.get(code)
  if (special) return special
  try {
    return namesOf('region')?.of(code) || code
  } catch {
    return code
  }
}

/**
 * A region as stored: the server stores its name (GeoIP's English name at ingest, and an imported ISO 3166-2 code
 * resolved to its name before it is kept). The Locations block used to look a stored code up in an ISO 3166-2 table;
 * measured 30-11-2026, no stored region (in events or imports) was a code the table could name, so the table (about
 * 59 KB of script after compression) is no longer shipped. Where the row's country is known, a region of a
 * pseudo-country reads as that place and one of an unknown country as Unknown, as the Locations block has drawn them.
 */
function regionName(region: string, country: string | null | undefined): string {
  const special = country ? SPECIAL_PLACES.get(country) : undefined
  if (special) return special
  if (region === UNKNOWN) return UNKNOWN
  if (country === '' || country === UNKNOWN) return UNKNOWN
  return region
}

function cityName(city: string): string {
  if (SPECIAL_CITIES.has(city)) return SPECIAL_PLACES.get(city) as string
  return city
}

/**
 * A language tag by its language and region, "en-US" as "English (United States)", "en" as "English". A POSIX
 * `@...` modifier is dropped; a tag Intl cannot read reads as stored.
 */
function languageName(locale: string): string {
  if (locale === UNKNOWN) return UNKNOWN
  try {
    const languages = namesOf('language')
    if (!languages) return locale
    const parts = locale.replace(/@.*$/, '').split('-')
    const language = languages.of(parts[0]) || parts[0]
    if (parts[1]) {
      const region = namesOf('region')?.of(parts[1].toUpperCase())
      if (region) return `${language} (${region})`
    }
    return language
  } catch {
    return locale
  }
}

// One offset format a zone, made on first use and kept. The offset itself is read at the moment of asking, so it
// follows daylight saving time.
const offsetFormats = new Map<string, Intl.DateTimeFormat | null>()

/** "Europe/Brussels" as "Europe/Brussels (GMT+1)"; a zone Intl does not know reads as stored. */
function timezoneName(zone: string): string {
  if (zone === UNKNOWN) return UNKNOWN
  let format = offsetFormats.get(zone)
  if (format === undefined) {
    try {
      format = new Intl.DateTimeFormat('en', { timeZone: zone, timeZoneName: 'shortOffset' })
    } catch {
      format = null
    }
    offsetFormats.set(zone, format)
  }
  if (!format) return zone
  try {
    const part = format.formatToParts(new Date()).find((p) => p.type === 'timeZoneName')?.value || ''
    if (!part) return zone
    // ICU builds spell a zero offset two ways: browsers write "GMT", some Node builds "GMT+0" (CI's did). One name.
    const offset = part === 'GMT+0' || part === 'GMT-0' ? 'GMT' : part
    return `${zone} (${offset})`
  } catch {
    return zone
  }
}

/** A browser, system, device or screen size with a capital. A name with casing of its own keeps it: "macOS", "iOS". */
function techName(name: string): string {
  if (name !== name.toLowerCase() && name !== name.toUpperCase()) return name
  return name.charAt(0).toUpperCase() + name.slice(1)
}

/** What the place a region is named in knows of it. */
export interface ValueContext {
  /** The region's country (an ISO code). With it a region of a pseudo-country, or of no known country, reads as such. */
  country?: string | null
}

/**
 * The name of one stored value of a dimension, as the dashboard's blocks show it. `dimension` is a filter's dimension
 * key (`country`, `device`, `referrer`, ...); one this module does not name reads as stored. An empty value has no
 * name and comes back empty: a page draws its own absence (the dashboard leaves such a row out, Visitors draws a
 * dash).
 */
export function dimensionValueName(dimension: string, value: string, context: ValueContext = {}): string {
  if (value === '') return ''
  switch (dimension) {
    case 'country':
      return countryName(value)
    case 'region':
      return regionName(value, context.country)
    case 'city':
      return cityName(value)
    case 'language':
      return languageName(value)
    case 'timezone':
      return timezoneName(value)
    case 'browser':
    case 'os':
    case 'device':
    case 'screen_resolution':
      return techName(value)
    case 'referrer':
    case 'utm_source':
      return getReferrerDisplayName(value)
    case 'event_name':
    case EVENT_KIND:
      return eventName({ event_name: value, display_name: null })
    default:
      return value
  }
}

/**
 * A country's name from its ISO 3166-1 alpha-3 code, the form Search Console reports ("deu" is "Germany"). A code
 * with no alpha-2 twin, or one no name is known for, reads as reported.
 */
export function alpha3CountryName(alpha3: string): string {
  const code = alpha3ToAlpha2(alpha3)
  if (!code) return alpha3
  const name = countryName(code)
  return name === code ? alpha3 : name
}
