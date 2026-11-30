import { describe, it, expect, vi } from 'vitest'
import { alpha3CountryName, dimensionValueName as name } from '../valueName'

// ---------------------------------------------------------------------------
// One name for one stored value, on every page (lib/dimensions/valueName.ts). The dashboard's blocks are the
// reference: what Locations, Technology, Sources and Events showed before this module is what it answers now.
// ---------------------------------------------------------------------------

describe('dimensionValueName: places, as the Locations block names them', () => {
  it('names a country by its code, and the GeoIP pseudo-codes by their own names', () => {
    expect(name('country', 'BE')).toBe('Belgium')
    expect(name('country', 'NO')).toBe('Norway')
    expect(name('country', 'T1')).toBe('Tor Network')
    expect(name('country', 'A1')).toBe('Anonymous Proxy')
    expect(name('country', 'A2')).toBe('Satellite Provider')
    expect(name('country', 'O1')).toBe('Other')
    expect(name('country', 'EU')).toBe('Europe')
    expect(name('country', 'AP')).toBe('Asia/Pacific')
  })

  it('reads a region as stored, the name the server keeps, with or without its country', () => {
    expect(name('region', 'Flanders', { country: 'BE' })).toBe('Flanders')
    expect(name('region', 'Oregon', { country: 'US' })).toBe('Oregon')
    expect(name('region', 'Oregon')).toBe('Oregon')
    expect(name('region', 'Oregon', { country: null })).toBe('Oregon')
    // No ISO 3166-2 table is shipped (no stored region was a code it could name): a code reads as stored too.
    expect(name('region', 'OR', { country: 'US' })).toBe('OR')
    // A known place with no country (the Locations block's own rule), and a region of a pseudo-country.
    expect(name('region', 'Oregon', { country: '' })).toBe('Unknown')
    expect(name('region', 'XX', { country: 'T1' })).toBe('Tor Network')
  })

  it('names a city as stored, and the pseudo-codes that stand in a city\'s place', () => {
    expect(name('city', 'Ghent')).toBe('Ghent')
    expect(name('city', 'T1')).toBe('Tor Network')
    expect(name('city', 'O1')).toBe('Other')
    // EU and AP are no city's stand-in: a city named so reads as stored, as it did on Locations.
    expect(name('city', 'EU')).toBe('EU')
  })

  it('names a language with its region, and one without a region by its language alone', () => {
    expect(name('language', 'en-US')).toBe('English (United States)')
    expect(name('language', 'nl-BE')).toBe('Dutch (Belgium)')
    expect(name('language', 'en')).toBe('English')
    // A POSIX modifier is dropped.
    expect(name('language', 'fr-FR@euro')).toBe('French (France)')
  })

  it('names a timezone with its offset', () => {
    expect(name('timezone', 'Asia/Kolkata')).toBe('Asia/Kolkata (GMT+5:30)')
    expect(name('timezone', 'UTC')).toBe('UTC (GMT)')
  })

  it('writes a zero offset as "GMT" whatever the ICU build spells it ("GMT+0" on CI\'s Node 22)', () => {
    const spy = vi.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts').mockReturnValue([{ type: 'timeZoneName', value: 'GMT+0' }])
    try {
      expect(name('timezone', 'Etc/UTC')).toBe('Etc/UTC (GMT)')
    } finally {
      spy.mockRestore()
    }
  })
})

describe('dimensionValueName: technology, as the Technology block names it', () => {
  it('gives a device, a browser, a system and a screen size a capital', () => {
    expect(name('device', 'desktop')).toBe('Desktop')
    expect(name('device', 'mobile')).toBe('Mobile')
    expect(name('browser', 'firefox')).toBe('Firefox')
    expect(name('os', 'windows')).toBe('Windows')
    expect(name('screen_resolution', '1920x1080')).toBe('1920x1080')
  })

  it('keeps a name\'s own casing: "iOS" and "macOS" are never "IOS" or "MacOS"', () => {
    expect(name('os', 'iOS')).toBe('iOS')
    expect(name('os', 'macOS')).toBe('macOS')
    expect(name('browser', 'Chrome')).toBe('Chrome')
  })
})

describe('dimensionValueName: sources, events, pages and campaigns', () => {
  it('names a referrer by its brand, as the Sources block does, and a campaign\'s source the same way', () => {
    expect(name('referrer', 'google.com')).toBe('Google')
    expect(name('referrer', 'Direct')).toBe('Direct')
    expect(name('utm_source', 'twitter')).toBe('X')
  })

  it('names an event as the Events block does, under either of its two filter kinds', () => {
    expect(name('event_name', 'add_to_cart')).toBe('Add to cart')
    expect(name('event_name', 'outbound_link')).toBe('Outbound clicks')
    expect(name('event', 'file_download')).toBe('File downloads')
    expect(name('event', '(other)')).toBe('Other')
  })

  it('reads a page, a channel and the other campaign values as stored', () => {
    expect(name('page', '/pricing')).toBe('/pricing')
    expect(name('channel', 'Organic Search')).toBe('Organic Search')
    expect(name('utm_medium', 'email')).toBe('email')
    expect(name('utm_campaign', 'spring_sale')).toBe('spring_sale')
  })
})

describe('dimensionValueName: what it cannot name', () => {
  it('reads an unknown value as stored', () => {
    expect(name('country', 'XY')).toBe('XY')
    expect(name('country', 'Belgium')).toBe('Belgium')
    expect(name('language', 'zz-??')).toBe('zz-??')
    expect(name('timezone', 'Not/AZone')).toBe('Not/AZone')
    expect(name('some_new_dimension', 'value')).toBe('value')
  })

  it('reads the stored word "Unknown" as itself', () => {
    for (const dimension of ['country', 'region', 'city', 'language', 'timezone', 'device']) expect(name(dimension, 'Unknown')).toBe('Unknown')
  })

  it('gives an empty value no name, on every dimension', () => {
    for (const dimension of ['country', 'region', 'city', 'language', 'timezone', 'device', 'browser', 'os', 'referrer', 'event_name', 'page']) {
      expect(name(dimension, '')).toBe('')
    }
    expect(name('region', '', { country: 'T1' })).toBe('')
  })
})

describe('alpha3CountryName: Search Console\'s codes', () => {
  it('names an alpha-3 code as the alpha-2 one is named', () => {
    expect(alpha3CountryName('DEU')).toBe('Germany')
    expect(alpha3CountryName('bel')).toBe('Belgium')
    expect(alpha3CountryName('usa')).toMatch(/United States/)
  })

  it('reads a code with no twin as reported', () => {
    expect(alpha3CountryName('ZZZ')).toBe('ZZZ')
    expect(alpha3CountryName('')).toBe('')
  })
})

describe('the names it keeps', () => {
  it('makes one Intl.DisplayNames a type, never one a value', async () => {
    const Real = Intl.DisplayNames
    const types: string[] = []
    class Counted extends Real {
      constructor(locales: string[], options: Intl.DisplayNamesOptions) {
        super(locales, options)
        types.push(options.type)
      }
    }
    Object.defineProperty(Intl, 'DisplayNames', { value: Counted, configurable: true, writable: true })
    try {
      vi.resetModules()
      const fresh = await import('../valueName')
      for (const code of ['BE', 'NO', 'DE', 'FR']) fresh.dimensionValueName('country', code)
      for (const tag of ['en-US', 'fr', 'nl-BE', 'pt-BR']) fresh.dimensionValueName('language', tag)
      expect(fresh.dimensionValueName('language', 'en-GB')).toBe('English (United Kingdom)')
      expect(types.sort()).toEqual(['language', 'region'])
    } finally {
      Object.defineProperty(Intl, 'DisplayNames', { value: Real, configurable: true, writable: true })
    }
  })
})
