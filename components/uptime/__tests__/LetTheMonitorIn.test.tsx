import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { LetTheMonitorIn } from '../LetTheMonitorIn'
import { MONITOR_ADDRESS, MONITOR_USER_AGENT } from '../uptimeMetrics'

// What a customer is told to change in their firewall. An address lets in the checks from Geneva alone, so a check
// that also runs from elsewhere is told to go by the monitor's name.

const said = (places: string[] | null | undefined) => {
  const { container } = render(<LetTheMonitorIn places={places} />)
  return { text: container.textContent ?? '', by: container.querySelector('[data-let-monitor-in]')?.getAttribute('data-let-monitor-in'), kept: [...container.querySelectorAll('[translate="no"]')].map((e) => e.textContent) }
}

describe('LetTheMonitorIn', () => {
  it('goes by the address while the check runs from Geneva alone', () => {
    // An answer without places is from before there were any: Geneva.
    for (const places of [['gva'], [], null, undefined]) {
      const { text, by } = said(places)
      expect(by).toBe('address')
      expect(text).toContain(`allow the address ${MONITOR_ADDRESS} in your firewall`)
      expect(text).toContain('IP Access rule with the action Allow')
      expect(text).toContain(MONITOR_USER_AGENT)
    }
  })

  it('goes by the name once the check runs from another place too, and says why the address is not enough', () => {
    for (const places of [['gva', 'fra'], ['sin'], ['gva', 'lon', 'iad']]) {
      const { text, by } = said(places)
      expect(by).toBe('name')
      expect(text).toContain(`allow requests with the user agent ${MONITOR_USER_AGENT} in your firewall`)
      expect(text).toContain('custom rule with the action Skip')
      expect(text).toContain(`Only the checks from Geneva come from a fixed address, ${MONITOR_ADDRESS}.`)
      expect(text).not.toContain('allow the address')
    }
  })

  it('leaves both as they are on a translated page: they are copied into a rule', () => {
    expect(said(['gva']).kept).toEqual([MONITOR_ADDRESS, MONITOR_USER_AGENT])
    expect(said(['fra']).kept).toEqual([MONITOR_USER_AGENT, MONITOR_ADDRESS])
  })
})
