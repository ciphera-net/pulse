import { describe, expect, it } from 'vitest'
import { fillDays, searchFiltersParam } from '../searchV2'

describe('fillDays: every day of the range, the missing ones at zero', () => {
  it('keeps the answered days and fills the rest with no click, nothing shown and no position', () => {
    const got = fillDays([
      { date: '2026-11-02', clicks: 4, impressions: 40, ctr: 0.1, position: 3.5 },
    ], '2026-11-01', '2026-11-03')
    expect(got.map((d) => d.date)).toEqual(['2026-11-01', '2026-11-02', '2026-11-03'])
    expect(got[0]).toEqual({ date: '2026-11-01', clicks: 0, impressions: 0, ctr: 0, position: null })
    expect(got[1].clicks).toBe(4)
    expect(got[2].position).toBeNull()
  })

  it('crosses a month and a daylight saving change without losing or doubling a day (UTC days)', () => {
    const got = fillDays([], '2026-10-24', '2026-11-02')
    expect(got).toHaveLength(10)
    expect(new Set(got.map((d) => d.date)).size).toBe(10)
    expect(got.at(-1)?.date).toBe('2026-11-02')
  })

  it('answers nothing for an end before the start', () => {
    expect(fillDays([], '2026-11-03', '2026-11-01')).toEqual([])
  })
})

describe("searchFiltersParam: the page's filters in the Search reads' values", () => {
  it("sends a country by Google's three letters and leaves the other kinds as they are", () => {
    expect(searchFiltersParam([
      { dimension: 'country', operator: 'is', values: ['NO', 'de'] },
      { dimension: 'device', operator: 'is_not', values: ['mobile'] },
      { dimension: 'keyword', operator: 'contains', values: ['a,b'] },
    ])).toBe('v2:country|is|nor;deu,device|is_not|mobile,keyword|contains|a%2Cb')
  })

  it('sends a code it cannot convert as it is, for the server to refuse out loud', () => {
    expect(searchFiltersParam([{ dimension: 'country', operator: 'is', values: ['XX'] }])).toBe('v2:country|is|xx')
  })

  it('sends nothing without a filter', () => {
    expect(searchFiltersParam([])).toBe('')
  })
})
