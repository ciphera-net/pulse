/**
 * The site step's note on a page without the right setup code (security review F1; components/ce/signup/site.tsx).
 * What these pin: the refused page shows the ruled sentence in the line the field's own refusal uses, announced, and
 * in place of every other note; a page with its code shows the look-up's notes as before.
 */
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { FirstRunFlow, Lookup } from '../flow'
import { LookupNote } from '../site'
import { WORDS } from '@/lib/ce/signup/words'

afterEach(cleanup)

function flowWith(codeRefused: boolean, lookup: Lookup): FirstRunFlow {
  return { codeRefused, lookup, keepAddress: () => {} } as unknown as FirstRunFlow
}

describe('LookupNote and the setup code', () => {
  it('shows the ruled sentence on a refused page, in place of the look-up notes', () => {
    render(<LookupNote flow={flowWith(true, { state: 'unreachable', host: 'example.com' })} />)
    expect(screen.getByRole('alert').textContent).toBe(WORDS.setupCode)
    expect(screen.queryByText(/could not open/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Use this address' })).toBeNull()
  })

  it('shows the look-up notes as before on a page with its code', () => {
    render(<LookupNote flow={flowWith(false, { state: 'invalid' })} />)
    expect(screen.getByText('Enter an address like example.com.')).toBeTruthy()
    expect(screen.queryByText(WORDS.setupCode)).toBeNull()
  })

  it('shows nothing on an idle page with its code', () => {
    const { container } = render(<LookupNote flow={flowWith(false, { state: 'idle' })} />)
    expect(container.textContent).toBe('')
  })
})
