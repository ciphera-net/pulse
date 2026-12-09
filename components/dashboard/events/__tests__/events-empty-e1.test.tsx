import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'

// The Events block with no event in the range, with the setup flow's beta (look E1, EmptyFacts.look): the list's ghost
// rows and the block's own note take the whole card, and the properties pane, which has no event to show, is left
// out. Without the beta the block splits as it did, its pane saying what it will hold. No request leaves the test.

vi.mock('@/lib/swr/dashboard', () => ({
  useEventPropertyKeys: () => ({ data: [], error: undefined, isLoading: false, mutate: vi.fn() }),
  useEventPropertyValues: () => ({ data: [], error: undefined, isLoading: false, mutate: vi.fn() }),
}))
vi.mock('@/lib/auth/permissions', () => ({ useCan: () => true }))

import EventsBlock from '../EventsBlock'
import { EmptyFactsProvider, type BlockLook } from '@/lib/dashboard/emptyFacts'

const facts = (look?: BlockLook) => ({ filtered: false, neverVisited: false, canWiden: true, nobodyLive: false, look })
const show = (look?: BlockLook) =>
  render(
    <EmptyFactsProvider value={facts(look)}>
      <EventsBlock goalCounts={[]} siteId="site-1" dateRange={{ start: '2026-12-07', end: '2026-12-07' }} totals={{ pageviews: 120, visitors: 80 }} />
    </EmptyFactsProvider>,
  )

afterEach(() => cleanup())

describe('the Events block with no event', () => {
  it('with the beta: one card, its tabs over the ghost rows, the block\'s own note in its middle', () => {
    show('note')
    expect(document.querySelector('[data-events-pane="properties"]')).toBeNull()
    expect(document.querySelector('[data-events-block]')?.className).not.toContain('lg:grid-cols-2')
    const card = document.querySelector('[data-events-pane="list"] [data-skeleton-note-card]') as HTMLElement
    expect(card.querySelector('h3')?.textContent).toBe('No events in this range')
    expect(card.querySelector('p')?.textContent).toBe('Try a longer range.')
    expect([...card.querySelectorAll('a, button')].map((a) => a.textContent)).toEqual(['How to send events'])
    expect(document.querySelectorAll('[data-events-pane="list"] [data-ghost-row]')).toHaveLength(6)
    expect(document.querySelector('[data-events-pane="list"]')?.textContent).toContain('Your events')
  })

  it('without the beta: split as today, the pane saying what it will hold', () => {
    show()
    expect(document.querySelector('[data-events-pane="properties"]')?.textContent).toBe('An event\'s properties show here.')
    expect(document.querySelector('[data-skeleton-note]')).toBeNull()
  })
})
