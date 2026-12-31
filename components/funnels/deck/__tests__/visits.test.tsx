import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { VisitsLine, VisitsTag, cleanVisits, describe as describeVisits, fitsAFunnel, visitsOf } from '../visits'
import type { DimensionFilter } from '@/lib/filters'

// A funnel's visits (R177) as the page reads and writes them: none is every visit, a condition without a value is
// never sent, the words the row's tag and the opened funnel's head show, and which saved filters a funnel can keep.

const ADS: DimensionFilter[] = [
  { dimension: 'utm_source', operator: 'is', values: ['google'] },
  { dimension: 'utm_medium', operator: 'is', values: ['cpc'] },
]

describe('a funnel\'s visits', () => {
  it('none, absent or [] is every visit', () => {
    expect(visitsOf({ visits: [] })).toBeNull()
    expect(visitsOf({})).toBeNull()
    expect(visitsOf(null)).toBeNull()
    expect(visitsOf({ visits: ADS })).toEqual(ADS)
  })

  it('values are trimmed, and a condition with none left is not sent', () => {
    expect(cleanVisits([{ dimension: 'utm_source', operator: 'is', values: [' google '] }, { dimension: 'country', operator: 'is', values: ['  '] }])).toEqual([
      { dimension: 'utm_source', operator: 'is', values: ['google'] },
    ])
    expect(cleanVisits(null)).toEqual([])
  })

  it('reads as a sentence', () => {
    expect(describeVisits(ADS)).toBe('UTM source is google and UTM medium is cpc')
    expect(describeVisits([...ADS, { dimension: 'country', operator: 'is_not', values: ['BE', 'NL'] }])).toBe('UTM source is google, UTM medium is cpc and Country is not BE or NL')
  })

  it('a saved filter fits a funnel only when every condition is a visit\'s, all to hold, one value each', () => {
    expect(fitsAFunnel({ id: '1', name: 'Google Ads', mode: 'all', filters: ADS })).toBe(true)
    expect(fitsAFunnel({ id: '2', name: 'Pricing', mode: 'all', filters: [{ dimension: 'page', operator: 'is', values: ['/pricing'] }] })).toBe(false)
    expect(fitsAFunnel({ id: '3', name: 'Any', mode: 'any', filters: ADS })).toBe(false)
    expect(fitsAFunnel({ id: '4', name: 'Two', mode: 'all', filters: [{ dimension: 'utm_source', operator: 'is', values: ['google', 'bing'] }] })).toBe(false)
  })

  it('the row\'s tag shows the first condition and how many more, the opened funnel all of them', () => {
    const { container } = render(<><VisitsTag funnel={{ visits: ADS }} /><VisitsLine funnel={{ visits: ADS }} /></>)
    const tag = container.querySelector('[data-funnel-visits-tag]') as HTMLElement
    expect(tag.textContent).toBe('UTM source google +1')
    expect(tag.getAttribute('title')).toBe('Counts only visits where UTM source is google and UTM medium is cpc')
    expect(container.querySelector('[data-funnel-visits-line]')?.textContent).toBe('Only visits where UTM source is google and UTM medium is cpc·')
  })

  it('a funnel that counts every visit shows neither', () => {
    const { container } = render(<><VisitsTag funnel={{ visits: [] }} /><VisitsLine funnel={{}} /></>)
    expect(container.querySelector('[data-funnel-visits-tag], [data-funnel-visits-line]')).toBeNull()
  })
})
