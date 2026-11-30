import { describe, it, expect } from 'vitest'
import { formatFunnelPct } from '../FunnelColumns'

// The house rule: whole numbers from 10%, one decimal below, decided AFTER rounding to one decimal (9.96 is "10%",
// never "10.0%"); zero is an honest "0%". The dashboard's widget prints its rate with the same rule.
describe('formatFunnelPct', () => {
  it.each([
    [0, '0%'],
    [0.04, '0.0%'],
    [0.4, '0.4%'],
    [9.94, '9.9%'],
    [9.96, '10%'],
    [10, '10%'],
    [12.6, '13%'],
    [100, '100%'],
  ])('%s reads %s', (value, said) => {
    expect(formatFunnelPct(value)).toBe(said)
  })
})
