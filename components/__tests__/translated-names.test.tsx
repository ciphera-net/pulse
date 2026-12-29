import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { Holds, SavedAs } from '@/components/dashboard/filter/search/saved'
import { StepColumns } from '@/components/funnels/deck/DeckParts'
import { VisitsLine, VisitsTag } from '@/components/funnels/deck/visits'
import PathLabel from '@/components/pages/PathLabel'
import { Source } from '@/components/visitors/list/parts'
import type { FunnelStats } from '@/lib/api/funnels'
import type { DimensionFilter } from '@/lib/filters'

// Parts of the pages as a translator leaves them: every word outside translate="no" is replaced (by «»), as Chrome's
// translator does. The customer's own words have to come through letter for letter, and ours have to change, or the
// page would not be translated at all.

function translated(part: ReactNode): string {
  const { container } = render(<>{part}</>)
  const walk = document.createTreeWalker(container, NodeFilter.SHOW_TEXT)
  const texts: Text[] = []
  while (walk.nextNode()) texts.push(walk.currentNode as Text)
  for (const text of texts) if (!text.parentElement?.closest('[translate="no"]')) text.data = text.data.replace(/\p{L}+/gu, '«»')
  return (container.textContent ?? '').replace(/\s+/g, ' ').trim()
}

const step = (name: string, over: Partial<FunnelStats['steps'][number]['step']>, visitors: number): FunnelStats['steps'][number] => ({
  step: { order: 1, name, value: '/bikes', type: 'exact', category: 'page', ...over }, visitors, dropoff: null, conversion: null, exit_pages: [],
})

describe('a translated page', () => {
  it('keeps a page\'s address, in every form it is written in', () => {
    expect(translated(<PathLabel path="/bikes/gravel/femsjo" />)).not.toContain('«')
  })

  it('keeps a funnel\'s steps and what they look for, and translates the words round them', () => {
    const text = translated(<StepColumns stats={{ funnel_id: 'f', steps: [
      step('Browsed bikes', { type: 'contains', value: '/bikes/' }, 100),
      step('Added to cart', { category: 'event', value: 'add_to_cart' }, 40),
      step('Step 3', { value: '/checkout' }, 10),
    ] }} />)
    for (const own of ['Browsed bikes', '/bikes/', 'Added to cart', 'add_to_cart', '/checkout']) expect(text).toContain(own)
    expect(text).toContain('«» /bikes/')
    expect(text).toContain('«» add_to_cart')
    expect(text).not.toMatch(/contains|event /)
  })

  it('keeps the values of a filter and a saved filter\'s name, and translates the sentence', () => {
    const filters: DimensionFilter[] = [{ dimension: 'page', operator: 'contains', values: ['/bikes'] }, { dimension: 'country', operator: 'is', values: ['NO'] }]
    expect(translated(<Holds filters={filters} pageValues={{}} />)).toBe('«» «» /bikes «» «» «» «»')
    expect(translated(<SavedAs name="Bikes in Norway" />)).toBe('«» «» Bikes in Norway')
  })

  it('keeps the campaign a funnel counts its visits by', () => {
    const visits: DimensionFilter[] = [{ dimension: 'utm_source', operator: 'is', values: ['spring sale'] }, { dimension: 'device', operator: 'is', values: ['Mobile'] }]
    expect(translated(<VisitsLine funnel={{ visits }} />)).toBe('«» «» «» «» «» «» spring sale «» «» «» «»·')
    expect(translated(<VisitsTag funnel={{ visits }} />)).toBe('«» «» spring sale +1')
  })

  it('keeps the site a visitor came from, and translates "Direct"', () => {
    expect(translated(<Source referrer="reddit.com" />)).toBe('Reddit')
    expect(translated(<Source referrer={null} />)).toBe('«»')
  })
})
