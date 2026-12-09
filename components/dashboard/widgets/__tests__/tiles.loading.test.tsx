import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render } from '@testing-library/react'

// The Funnels and CDN tiles while their reads load (08-12-2026, the loading shapes). The dashboard swaps its frame for
// its skeleton on every new period or filter, so the tiles mount fresh and read from nothing each time. What this pins:
//   - on its way: the figure's loading mark (and CDN's line's), never the dash, which says nothing was measured;
//   - a failed read keeps the dash and no loading mark;
//   - CDN not connected says so, with no loading mark.
const idle = { data: undefined, error: undefined, isLoading: false, mutate: vi.fn() }
const failing = { ...idle, error: new Error('boom') }
const answer = <T,>(data: T) => ({ ...idle, data })
const h = {
  useFunnels: vi.fn(),
  useFunnelListStats: vi.fn(),
  useBunnyStatus: vi.fn(),
  useBunnyOverview: vi.fn(),
  useBunnyDailyStats: vi.fn(),
}
vi.mock('@/lib/swr/dashboard', () => ({
  useFunnels: (...a: unknown[]) => h.useFunnels(...a),
  useFunnelListStats: (...a: unknown[]) => h.useFunnelListStats(...a),
  useBunnyStatus: (...a: unknown[]) => h.useBunnyStatus(...a),
  useBunnyOverview: (...a: unknown[]) => h.useBunnyOverview(...a),
  useBunnyDailyStats: (...a: unknown[]) => h.useBunnyDailyStats(...a),
  useDailyStats: () => idle,
  useRealtime: () => idle,
  useStats: () => idle,
}))
vi.mock('@/components/ui/sparkline', () => ({ Sparkline: () => null }))

import { FunnelsTile } from '../tiles'
import { CdnTile } from '@/components/cdn/CdnOverviewTile'

const SITE = 'site-1'
const dateRange = { start: '2026-11-08', end: '2026-12-07' }
const tile = (page: string) => document.querySelector<HTMLElement>(`[data-overview-tile="${page}"]`)!
const valueText = (page: string) => tile(page).querySelector('[data-tile-value]')?.textContent ?? ''
const valueLoading = (page: string) => tile(page).querySelector('[data-tile-value] .skeleton') !== null

beforeEach(() => {
  for (const hook of Object.values(h)) hook.mockReset().mockReturnValue(idle)
})

describe('the Funnels tile while its reads load', () => {
  it('on its way: the loading mark, never a dash', () => {
    render(<FunnelsTile siteId={SITE} dateRange={dateRange} />)
    expect(valueLoading('funnels')).toBe(true)
    expect(valueText('funnels')).not.toContain('—')
  })
  it('a failed read keeps the dash', () => {
    h.useFunnels.mockReturnValue(failing)
    h.useFunnelListStats.mockReturnValue(failing)
    render(<FunnelsTile siteId={SITE} dateRange={dateRange} />)
    expect(valueLoading('funnels')).toBe(false)
    expect(valueText('funnels')).toBe('—')
  })
})

describe('the CDN tile while its reads load', () => {
  it('on its way: the loading marks, never a dash', () => {
    h.useBunnyStatus.mockReturnValue(answer({ connected: true }))
    render(<CdnTile siteId={SITE} dateRange={dateRange} />)
    expect(valueLoading('cdn')).toBe(true)
    expect(tile('cdn').querySelector('[data-tile-context] .skeleton')).not.toBeNull()
    expect(valueText('cdn')).not.toContain('—')
  })
  it('a failed read keeps the dash', () => {
    h.useBunnyStatus.mockReturnValue(answer({ connected: true }))
    h.useBunnyOverview.mockReturnValue(failing)
    render(<CdnTile siteId={SITE} dateRange={dateRange} />)
    expect(valueLoading('cdn')).toBe(false)
    expect(valueText('cdn')).toBe('—')
  })
  it('not connected: says so, no loading mark', () => {
    h.useBunnyStatus.mockReturnValue(answer({ connected: false }))
    render(<CdnTile siteId={SITE} dateRange={dateRange} />)
    expect(valueLoading('cdn')).toBe(false)
    expect(tile('cdn').textContent).toContain('Bunny is not connected.')
  })
})
