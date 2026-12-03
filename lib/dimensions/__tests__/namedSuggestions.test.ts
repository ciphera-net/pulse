import { describe, it, expect } from 'vitest'
import { namedSuggestions } from '../namedSuggestions'

// The filter's value lists name each value as the dashboard does (lib/dimensions/namedSuggestions, over valueName).
// Only the label is named: what a suggestion filters by is always the stored value.

describe('namedSuggestions', () => {
  it('labels each value as the dashboard names it, and keeps the stored value to filter by', () => {
    expect(namedSuggestions('device', [{ value: 'desktop', count: 9 }])).toEqual([{ value: 'desktop', label: 'Desktop', count: 9 }])
    expect(namedSuggestions('country', [{ value: 'BE', count: 3 }, { value: 'T1', count: 1 }])).toEqual([
      { value: 'BE', label: 'Belgium', count: 3 },
      { value: 'T1', label: 'Tor Network', count: 1 },
    ])
    expect(namedSuggestions('region', [{ value: 'Oregon', count: 2, country: 'US' }, { value: 'XX', count: 1, country: 'T1' }])).toEqual([
      { value: 'Oregon', label: 'Oregon', count: 2, country: 'US' },
      { value: 'XX', label: 'Tor Network', count: 1, country: 'T1' },
    ])
    expect(namedSuggestions('utm_medium', [{ value: 'email', count: 4 }])).toEqual([{ value: 'email', label: 'email', count: 4 }])
  })

  it('makes stored values that read the same one suggestion, which filters by all of them, the most counted first', () => {
    expect(namedSuggestions('referrer', [{ value: 'www.google.com', count: 2 }, { value: 'google.com', count: 5 }, { value: 'bing.com', count: 1 }])).toEqual([
      { value: 'google.com', label: 'Google', count: 7, values: ['google.com', 'www.google.com'] },
      { value: 'bing.com', label: 'Bing', count: 1 },
    ])
  })

  it('makes two spellings of one locale one language, as the Languages card does', () => {
    expect(namedSuggestions('language', [{ value: 'en-US', count: 5 }, { value: 'fr', count: 2 }, { value: 'en-us', count: 1 }])).toEqual([
      { value: 'en-US', label: 'English (United States)', count: 6, values: ['en-US', 'en-us'] },
      { value: 'fr', label: 'French', count: 2 },
    ])
  })

  it('keeps two places of one name in two countries apart, each with its flag', () => {
    expect(namedSuggestions('city', [{ value: 'Paris', count: 5, country: 'FR' }, { value: 'Paris', count: 1, country: 'US' }]).map((s) => s.country)).toEqual(['FR', 'US'])
  })
})
