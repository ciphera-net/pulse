import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { render } from '@testing-library/react'

// The Who block with a step pressed (08-12-2026, the loading shapes). The step before is its own read and answers apart
// from this step's. While it is on its way, its column and Went on show the loading mark, never the dash that says
// nothing was measured; once it answers, the figures; a failed read keeps the dash.
const read = { value: { data: undefined, error: undefined } as { data: unknown; error: unknown } }
const beforeRead = { value: { data: undefined, error: undefined } as { data: unknown; error: unknown } }
vi.mock('@/lib/swr/dashboard', () => ({
  useFunnelBreakdown: (siteId: string, _f: string, step: number) => ({ ...(siteId && step === 1 ? read.value : siteId && step === 0 ? beforeRead.value : { data: undefined, error: undefined }), mutate: vi.fn() }),
}))
vi.mock('@ciphera-net/facet', async (orig) => ({ ...(await orig<typeof import('@ciphera-net/facet')>()), Switcher: () => null }))

import { WhoBlock } from '../FunnelBlocks'
import type { FunnelStats } from '@/lib/api/funnels'

const s = (name: string, visitors: number) => ({ step: { order: 0, name, value: name, type: 'exact', category: 'page' }, visitors, dropoff: null, conversion: null, exit_pages: [] })
const STATS = { funnel_id: 'f1', steps: [s('/pricing', 300), s('/setup/site', 9)] } as unknown as FunnelStats
const RANGE = { siteId: 'site-1', start: '2026-11-08', end: '2026-12-07' }
const NOW = { step: 1, dimension: 'device', entries: [{ value: 'desktop', visitors: 6, entrants: 200, conversion: 3 }, { value: 'mobile', visitors: 3, entrants: 100, conversion: 3 }] }
const BEFORE = { step: 0, dimension: 'device', entries: [{ value: 'desktop', visitors: 200, entrants: 200, conversion: 100 }, { value: 'mobile', visitors: 100, entrants: 100, conversion: 100 }] }
const block = () => render(<WhoBlock range={RANGE} funnelId="f1" stats={STATS} step={1} />)
const rows = () => [...document.querySelectorAll<HTMLElement>('[data-funnel-block="who"] .interactive-row')]

beforeAll(() => { vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} }) })
afterAll(() => { vi.unstubAllGlobals() })

describe('the Who block while the step before loads', () => {
  it('shows the loading mark in each row\'s step-before and Went on cells, never a dash', () => {
    read.value = { data: NOW, error: undefined }
    beforeRead.value = { data: undefined, error: undefined }
    block()
    expect(rows()).toHaveLength(2)
    for (const r of rows()) {
      expect(r.querySelectorAll('.skeleton').length).toBe(2)
      expect(r.textContent).not.toContain('—')
    }
  })

  it('in hand: the figures, no loading mark', () => {
    read.value = { data: NOW, error: undefined }
    beforeRead.value = { data: BEFORE, error: undefined }
    block()
    for (const r of rows()) expect(r.querySelector('.skeleton')).toBeNull()
    expect(rows()[0].textContent).toContain('200')
  })

  it('a failed read of the step before: the dash, no loading mark', () => {
    read.value = { data: NOW, error: undefined }
    beforeRead.value = { data: undefined, error: new Error('500') }
    block()
    for (const r of rows()) {
      expect(r.querySelector('.skeleton')).toBeNull()
      expect(r.textContent).toContain('—')
    }
  })
})
