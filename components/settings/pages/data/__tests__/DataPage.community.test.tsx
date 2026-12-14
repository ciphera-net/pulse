import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { SWRConfig } from 'swr'

// Settings → Data in the Community Edition: Search Console, Bing and Bunny CDN are paid there, so its build swaps the
// page's edition seam for community/components/settings/pages/data/edition.tsx, which has no service. This file does
// the same and reads what an admin sees: no Connected services section, no line about them, and no status asked for.

vi.mock('@/components/settings/pages/data/edition', async () => await import('@/community/components/settings/pages/data/edition'))
vi.mock('framer-motion', () => import('@/components/settings/__tests__/framer-mock'))

const h = vi.hoisted(() => ({ statusAsked: [] as string[] }))

vi.mock('@/lib/auth/permissions', () => ({ useCan: () => true }))
vi.mock('@/lib/features', () => ({ useSettledFeature: () => false, useFeature: () => false }))
vi.mock('@/lib/swr/dashboard', () => {
  const status = (id: string) => {
    h.statusAsked.push(id)
    return { data: { connected: false }, error: undefined, isLoading: false, mutate: () => undefined }
  }
  return {
    useSite: () => ({ data: { id: 'site-1', domain: 'example.com', name: 'Example', timezone: 'Europe/Brussels' }, error: undefined, mutate: () => undefined }),
    // The Community Edition's team has no plan (community/lib/swr/dashboard-cloud.ts).
    useSubscription: () => ({ data: null }),
    useDataWindow: () => ({ from: '2026-03-01', through: '2026-11-06' }),
    useGSCStatus: status,
    useBingStatus: status,
    useBunnyStatus: status,
    // A site that has had its first visit: a new import may start (components/setup-flow/import-gate.ts).
    useInstallStatus: () => ({ data: { install_status: 'active' }, error: undefined, isLoading: false, available: true, mutate: () => undefined }),
  }
})
vi.mock('@/lib/hooks/useDisplayZone', () => ({ useDisplayZone: () => ({ zone: 'Europe/Brussels' }) }))
vi.mock('@/lib/api/dataImports', () => ({
  getImportSources: vi.fn(async () => ({ sources: [{ source: 'plausible', kind: 'upload_aggregate', enabled: true }] })),
  getImportSlot: vi.fn(async () => ({ existing_import: null })),
  connectMatomo: vi.fn(),
  getMatomoProperties: vi.fn(),
  confirmDataImport: vi.fn(),
  previewDataImportEvents: vi.fn(),
}))
vi.mock('@/lib/api/goals', () => ({ listGoals: vi.fn(async () => []) }))
vi.mock('@/lib/api/stats', () => ({ getGoalStats: vi.fn(async () => []) }))
vi.mock('@/lib/import', () => ({ prepareImport: vi.fn(), deleteImport: vi.fn() }))
vi.mock('@/lib/import/app-transport', () => ({ appTransport: vi.fn() }))
vi.mock('@/components/dashboard/filter/FilterBuilder', () => ({ default: () => null }))
vi.mock('@ciphera-net/facet-hold', async () => (await import('@/lib/hold/__tests__/facetHoldStandIn')).facetHoldStandIn())

import DataPage from '../DataPage'

beforeEach(() => {
  h.statusAsked = []
})

describe('DataPage in the Community Edition', () => {
  it('starts at the import: no Connected services section, no line about them, and no service status asked for', async () => {
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <DataPage siteId="site-1" />
      </SWRConfig>,
    )
    await screen.findByText('Import history')
    const titles = [...document.querySelectorAll('[data-kit-section]')].map((s) => s.getAttribute('data-kit-section'))
    expect(titles).toEqual(['Import history', 'Export'])
    expect(screen.queryByText(/Bring numbers from/)).toBeNull()
    expect(screen.queryByText('Search Console')).toBeNull()
    expect(h.statusAsked).toEqual([])
  })
})
