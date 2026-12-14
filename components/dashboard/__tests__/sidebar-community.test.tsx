// A site's sidebar in the Community Edition (since 10-12-2026). In Cloud, Site Settings ends the Infrastructure group;
// the Community Edition has none of that group's pages, so the group is not listed, and Site Settings ends the
// Analytics group instead, after Funnels, for the same people (whoever may edit the site). Its foot is Help & Support,
// opening the self-hosting docs. Its build swaps lib/edition.ts and the foot for their community/ copies; so does this.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('@/lib/edition', async () => await import('@/community/lib/edition'))
vi.mock('@/components/dashboard/SidebarFoot', async () => await import('@/community/components/dashboard/SidebarFoot'))

vi.mock('next/navigation', () => ({ usePathname: () => '/sites/s1' }))
vi.mock('next/link', () => ({
  default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock('@/lib/swr/sites', () => ({
  useSites: () => ({ sites: [{ id: 's1', name: 'Example', domain: 'example.com' }], isLoading: false, error: undefined, mutate: vi.fn() }),
  FaviconPreloader: () => null,
}))
let canEdit = true
vi.mock('@/lib/auth/permissions', () => ({ useCan: () => canEdit }))
vi.mock('@/lib/sidebar-context', () => ({ useSidebar: () => ({ collapsed: false, toggle: vi.fn() }) }))
vi.mock('@/components/sites/SiteFavicon', () => ({ SiteFavicon: () => null }))
vi.mock('@/lib/hooks/useTeamState', () => ({ useTeamState: () => 'team' }))
// A bare `get: () => () => null` proxy module hangs vitest unless `then` is undefined (sidebar-settings-active.test.tsx).
vi.mock('@phosphor-icons/react', () =>
  new Proxy({}, { get: (_t, prop) => (prop === 'then' ? undefined : () => null), has: () => true }),
)
vi.mock('@ciphera-net/facet', () =>
  new Proxy(
    {},
    {
      get: (_t, prop) => {
        if (prop === 'then') return undefined
        if (prop === 'Tooltip') {
          const Tooltip = ({ children }: { children: React.ReactNode }) => <>{children}</>
          Tooltip.displayName = 'Tooltip'
          return Tooltip
        }
        return () => null
      },
      has: () => true,
    },
  ),
)

import Sidebar from '../Sidebar'

function renderSidebar() {
  return render(<Sidebar siteId="s1" mobileOpen={false} onMobileClose={() => {}} onMobileOpen={() => {}} onOpenPalette={() => {}} />)
}
/** The site's own links, in the order the menu draws them. */
const siteLinks = () =>
  screen
    .getAllByRole('link')
    .map((a) => a.getAttribute('href') ?? '')
    .filter((href) => href.startsWith('/sites/s1') || href.startsWith('/settings/site'))

beforeEach(() => {
  canEdit = true
})

describe("a site's sidebar in the Community Edition", () => {
  it('ends Analytics with Site Settings, after Funnels, and lists no Infrastructure group', () => {
    renderSidebar()
    expect(siteLinks()).toEqual([
      '/sites/s1',
      '/sites/s1/pages',
      '/sites/s1/journeys',
      '/sites/s1/visitors',
      '/sites/s1/funnels',
      '/settings/site/general?siteId=s1',
    ])
    expect(screen.getByRole('link', { name: /Site Settings/ })).toBeTruthy()
    expect(screen.getByText('Analytics')).toBeTruthy()
    expect(screen.queryByText('Infrastructure')).toBeNull()
  })

  it('lists Site Settings only for someone who may edit the site, as in Cloud', () => {
    canEdit = false
    renderSidebar()
    expect(screen.queryByRole('link', { name: /Site Settings/ })).toBeNull()
    expect(siteLinks().at(-1)).toBe('/sites/s1/funnels')
  })

  it('ends with Help & Support, which opens the self-hosting docs', () => {
    renderSidebar()
    const help = screen.getByRole('link', { name: 'Help & Support' })
    expect(help).toHaveAttribute('href', 'https://docs.ciphera.net/pulse/self-hosting#support')
    expect(help).toHaveAttribute('target', '_blank')
  })
})
