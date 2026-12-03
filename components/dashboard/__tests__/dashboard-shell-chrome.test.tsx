// Where the site identity stops.
//
// The shell is handed a real siteId on /settings/site/* now — that is what keeps
// the outer rail in site mode instead of dumping you back to Your Sites. But the
// rail is the ONLY thing that may act on it there: a settings tab is still a
// settings screen, and the fix is otherwise meant to be invisible.
//
// Three consumers read a site id in this file and each shows something different
// when it is truthy — the breadcrumb (site picker, site name, Live dot), the
// content header, and the command palette, whose "Pages" group and product-tour
// action are gated on nothing but that value. Passing the rail's site to all of
// them would quietly add nine ⌘K destinations to a screen that never offered
// one, so this pins the split rather than trusting the comment on it.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'

// --- Mocks ---------------------------------------------------------------

let pathname = '/sites/s1'
vi.mock('next/navigation', () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}))
vi.mock('next/link', () => ({
  default: ({ children, href, ...rest }: any) => <a href={href} {...rest}>{children}</a>,
}))
vi.mock('framer-motion', () => ({
  AnimatePresence: ({ children }: any) => <>{children}</>,
  motion: new Proxy({}, { get: () => ({ children }: any) => <div>{children}</div> }),
}))

// See panel-footer-save.test.tsx: a bare `get: () => () => null` proxy MODULE
// hangs vitest, because the namespace object's `then` becomes a function and the
// dynamic import treats it as a never-resolving thenable.
// (Inlined twice, not shared: vi.mock is hoisted above every const.)
// The breadcrumb's caret is drawn as a marked element, so a test can see a trail that trails off; every other icon is
// nothing. React comes in through the factory (hoisted above the file's own imports).
vi.mock('@phosphor-icons/react', async () => {
  const { createElement } = await import('react')
  return new Proxy({}, {
    get: (_t, prop) => (prop === 'then' ? undefined : prop === 'CaretRight' ? () => createElement('i', { 'data-crumb-caret': '' }) : () => null),
    has: () => true,
  })
})
vi.mock('@ciphera-net/facet', () =>
  new Proxy({}, {
    get: (_t, prop) => (prop === 'then' ? undefined : () => null),
    has: () => true,
  }),
)

vi.mock('@/lib/auth/context', () => ({
  useAuth: () => ({ user: { id: 'u1', email: 'someone@example.com' }, loading: false }),
}))
// The team-state signal (PULSE-59). null, "not known", is what every test
// above ran with before the breadcrumb read it, and it gets the team layout.
let teamState: 'alone' | 'team' | null = null
vi.mock('@/lib/hooks/useTeamState', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/hooks/useTeamState')>()),
  useTeamState: () => teamState,
}))
vi.mock('@/lib/hooks/useOrgSwitcher', () => ({
  useOrgSwitcher: () => ({ orgs: [], activeOrgId: null, switchOrganization: vi.fn(), createOrganization: vi.fn() }),
}))
// The breadcrumb's site name comes from useSite (PULSE-87: the shared SWR key, so an
// in-place team switch re-fetches it). `siteAsked` records every id it is given — ''
// means no key, no request.
const siteAsked = vi.fn()
vi.mock('@/lib/swr/dashboard', () => ({
  useFunnelDetail: () => ({ data: null }),
  useSite: (id: string) => {
    siteAsked(id)
    return id && id !== 'unreadable' ? { data: { id, name: 'Example Site', domain: 'example.com' } } : { data: undefined }
  },
}))
// The team's sites: one unless a test gives it more. A team with one site has no Your Sites crumb (R124: that page
// opens the site itself), so a test about that crumb gives the team two.
const ONE_SITE = [{ id: 's1', name: 'Example Site', domain: 'example.com' }]
let teamSites = ONE_SITE
vi.mock('@/lib/swr/sites', () => ({
  useSites: () => ({ sites: teamSites, isLoading: false, error: undefined, mutate: vi.fn() }),
}))
vi.mock('@/components/sites/SiteFavicon', () => ({ SiteFavicon: () => null }))
vi.mock('@/components/onboarding/OnboardingChip', () => ({ default: () => null }))
// No real request may outlive the file: What's new reads /whats-new through SWR, which here goes to the fake API
// host and fails only after the API client's one network retry; when the file has finished by then, SWR handles the
// failure after jsdom is gone ("document is not defined", an unhandled error that failed main's test run on
// 02-12-2026). The shell is what this file tests, not What's new (components/whats-new/__tests__ cover it).
vi.mock('@/components/whats-new/WhatsNewButton', () => ({ default: () => null }))
vi.mock('@/components/keyboard/ShortcutHandler', () => ({ ShortcutHandler: () => null }))
vi.mock('@/components/keyboard/ShortcutsOverlay', () => ({ ShortcutsOverlay: () => null }))

// The three recorders. Each keeps only the LATEST value it was handed.
const seen: { sidebar?: string | null; header?: string | null; palette?: string | null } = {}
vi.mock('@/components/dashboard/Sidebar', () => ({
  default: ({ siteId }: any) => { seen.sidebar = siteId ?? null; return null },
}))
vi.mock('@/components/dashboard/ContentHeader', () => ({
  default: ({ siteId }: any) => { seen.header = siteId ?? null; return null },
}))
vi.mock('@/components/command/CommandPalette', () => ({
  CommandPalette: ({ currentSiteId }: any) => { seen.palette = currentSiteId ?? null; return null },
}))


import DashboardShell from '../DashboardShell'

async function renderAt(path: string, siteId: string | null) {
  pathname = path
  const rendered = render(<DashboardShell siteId={siteId}>{null}</DashboardShell>)
  // The rail is a next/dynamic import; give it a tick to land.
  await waitFor(() => expect(seen.sidebar).not.toBeUndefined())
  return rendered
}

beforeEach(() => {
  teamState = null
  teamSites = ONE_SITE
  seen.sidebar = undefined
  seen.header = undefined
  seen.palette = undefined
  siteAsked.mockClear()
})

describe('the dashboard chrome on a site page', () => {
  it('gives every consumer the site', async () => {
    await renderAt('/sites/s1/journeys', 's1')
    expect(seen.sidebar).toBe('s1')
    expect(seen.header).toBe('s1')
    expect(seen.palette).toBe('s1')
    await waitFor(() => expect(screen.getByText('Example Site')).toBeInTheDocument())
  })
})

describe('the dashboard chrome on a site-settings tab', () => {
  it('keeps the rail in site mode and tells nothing else', async () => {
    await renderAt('/settings/site/goals', 's1')
    expect(seen.sidebar).toBe('s1')
    // A settings screen: no site in the header, and no site actions in ⌘K.
    expect(seen.header).toBe(null)
    expect(seen.palette).toBe(null)
    // Not even ASKED for a site whose page you are not on: every call is keyless.
    expect(siteAsked.mock.calls.every(([id]) => id === '')).toBe(true)
    expect(screen.queryByText('Example Site')).toBeNull()
  })

  it('shows the settings breadcrumb, not the site one', async () => {
    await renderAt('/settings/site/general', 's1')
    expect(screen.getByText('Settings')).toBeInTheDocument()
    expect(screen.queryByText('Your Sites')).toBeNull()
  })
})

// The breadcrumb names a settings page the way the rail and the page header do: one list of pages, the same for
// somebody alone and for a team (settings overhaul R3). A route a page takes in reads as that page.
describe('the settings breadcrumb names the page', () => {
  it('calls the members route "Team", alone, in a team and while the state is not known', async () => {
    for (const state of ['alone', 'team', null] as const) {
      teamState = state
      const { unmount } = await renderAt('/settings/organization/members', null)
      expect(screen.getByText('Team')).toBeInTheDocument()
      expect(screen.queryByText('Members')).toBeNull()
      expect(screen.queryByText('Invite people')).toBeNull()
      expect(screen.getByText('Settings')).toBeInTheDocument()
      unmount()
    }
  })

  it('names a route a page takes in by that page', async () => {
    await renderAt('/settings/organization/mcp', null)
    expect(screen.getByText('Developers')).toBeInTheDocument()
  })

  it('leaves the other pages named as before', async () => {
    await renderAt('/settings/organization/billing', null)
    expect(screen.getByText('Billing')).toBeInTheDocument()
  })
})

// PULSE-87: a site this session cannot read (another team's) never has a name. The
// trail used to stop at "Pulse ›" with nothing after it; it now ends at "Your Sites".
//
// MUTATION CHECK: put "Your Sites" back inside the `siteName ?` branch and this fails.
describe('the breadcrumb for a site with no name to show', () => {
  it('ends at "Your Sites" instead of trailing off', async () => {
    teamSites = [...ONE_SITE, { id: 's2', name: 'Second Site', domain: 'second.example' }]
    await renderAt('/sites/unreadable', 'unreadable')
    const link = screen.getByRole('link', { name: /Your Sites/ })
    expect(link).toHaveAttribute('href', '/')
    expect(screen.queryByText('Example Site')).toBeNull()
    // "Pulse ›  Your Sites": one caret, between the two (and proof that the stub draws carets).
    expect(document.querySelectorAll('nav [data-crumb-caret]')).toHaveLength(1)
  })

  it('for a team with one site, ends at "Pulse" with no caret after it (R124: no Your Sites crumb)', async () => {
    await renderAt('/sites/unreadable', 'unreadable')
    expect(screen.queryByRole('link', { name: /Your Sites/ })).toBeNull()
    // Nothing follows the product crumb: no caret trailing off into nothing.
    expect(document.querySelectorAll('nav [data-crumb-caret]')).toHaveLength(0)
  })
})
