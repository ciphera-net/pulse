// The command palette in the Community Edition (since 10-12-2026): no Audit Log entry, since the edition keeps no
// activity log, and no Integrations entry, since its Data page connects no service (Search Console, Bing and Bunny CDN
// are paid). Its build swaps lib/edition.ts for its community/ copy; so does this, for an owner in a team who holds
// every permission.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

vi.mock('@/lib/edition', async () => await import('@/community/lib/edition'))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/sites' }))
vi.mock('@/lib/swr/sites', () => ({ useSites: () => ({ sites: [] }) }))
vi.mock('@/lib/auth/permissions', () => ({ useCan: () => true }))
vi.mock('@/lib/hooks/useTeamState', () => ({ useTeamState: () => 'team' }))
vi.mock('@/components/sites/SiteFavicon', () => ({ SiteFavicon: () => null }))

import { CommandPalette } from '../CommandPalette'
import { DATA_SERVICES } from '@/components/settings/nav'

beforeEach(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }))
  // cmdk measures its list with ResizeObserver; jsdom has none.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  ;(Element.prototype as { scrollIntoView?: unknown }).scrollIntoView = vi.fn()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe("the Community Edition's command palette", () => {
  it('has no Audit Log and no Integrations entry, and keeps the rest of the settings', () => {
    render(<CommandPalette open onOpenChange={vi.fn()} currentSiteId="aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee" />)
    expect(screen.queryByText('Audit Log')).toBeNull()
    expect(screen.queryByText('Integrations')).toBeNull()
    expect(screen.queryByText('Browse integrations')).toBeNull()
    expect(screen.getByText('Team Settings')).toBeTruthy()
    expect(screen.getByText('Team Members')).toBeTruthy()
    expect(screen.getByText('Site General Settings')).toBeTruthy()
    expect(screen.getByText('Profile')).toBeTruthy()
  })

  it('connects no service on the Data page', () => {
    expect(DATA_SERVICES).toEqual([])
  })
})
