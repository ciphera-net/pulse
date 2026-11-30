import { describe, it, expect } from 'vitest'
import { trimmedStep } from '../FunnelModal'

// The editor validates a step's value without the spaces around it, so it sends it that way too: a pasted " /pricing"
// saved as typed would never match an exact page step.
describe('trimmedStep', () => {
  it('trims the value and each property filter key and value', () => {
    const step = { name: 'Step 1', value: ' /pricing ', type: 'exact', category: 'event' as const, property_filters: [{ key: ' plan ', operator: 'is' as const, value: ' pro ' }] }
    expect(trimmedStep(step)).toEqual({ ...step, value: '/pricing', property_filters: [{ key: 'plan', operator: 'is', value: 'pro' }] })
  })

  it('adds no property filters to a step that had none', () => {
    expect(trimmedStep({ name: 'Step 1', value: '/pricing\t', type: 'exact' })).toEqual({ name: 'Step 1', value: '/pricing', type: 'exact' })
  })
})
