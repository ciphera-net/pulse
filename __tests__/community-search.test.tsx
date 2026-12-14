import { describe, expect, it, vi } from 'vitest'

/**
 * Search Console and Bing are paid in the self-hosted editions (since 10-12-2026), like CDN monitoring: the
 * Community Edition's build swaps lib/edition.ts and the dashboard's edition seam for their community/ copies, and
 * these tests do the same, then read every list that leads to the Search page or draws its numbers.
 */
vi.mock('@/lib/edition', async () => await import('@/community/lib/edition'))
vi.mock('@/components/dashboard/edition', async () => await import('@/community/components/dashboard/edition'))

import { hasFeature } from '@/lib/edition'
import { NAV_GROUPS, publicNavGroups } from '@/components/dashboard/siteNav'
import { memberScope } from '@/lib/scope/SiteScope'
import { NAVIGATION } from '@/components/keyboard/ShortcutsOverlay'
import { SITE_KEY_MAP } from '@/components/keyboard/ShortcutHandler'
import { DEFAULT_LAYOUT } from '@/components/dashboard/widgets/store'
import { WIDGET } from '@/components/dashboard/widgets/registry'
import { SETTINGS_PAGES } from '@/components/settings/nav'
import { SearchTile } from '@/components/dashboard/edition'

describe('the Community Edition has no Search Console or Bing', () => {
  it('has no search feature', () => {
    expect(hasFeature('search')).toBe(false)
  })

  it('lists no Search page in the site menu, a public page, the shortcuts or the pages a member has', () => {
    const labels = NAV_GROUPS.flatMap((group) => group.items.map((item) => item.label))
    expect(labels).not.toContain('Search')
    expect(labels).toContain('Funnels')
    expect(publicNavGroups(['dashboard', 'search']).flatMap((group) => group.items.map((item) => item.label))).toEqual(['Dashboard'])
    expect(NAVIGATION.map((row) => row.label)).not.toContain('Search')
    expect(SITE_KEY_MAP.s).toBeUndefined()
    expect(SITE_KEY_MAP.f).toBe('funnels')
    expect(memberScope('site-1').pages).not.toContain('search')
  })

  it('draws no Search tile and offers no Search widget, by default or in the gallery', () => {
    expect(SearchTile).toBeNull()
    expect(DEFAULT_LAYOUT.map((placed) => placed.id)).not.toContain('search')
    expect(WIDGET.get('search')).toBeUndefined()
    expect(WIDGET.get('funnels')).toBeDefined()
  })

  it("says only imports and exports in the Data page's line", () => {
    expect(SETTINGS_PAGES.find((page) => page.key === 'data')?.description).toBe('Imports and exports.')
  })
})
