import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'

// The setup layout with the setup flow: on /setup/install it draws the flow's own scene, with no rail and no narrow
// column (the flow draws its own loading screen while its site is on its way, SetupFlowPage.test.tsx). The steps with
// no scene of their own keep the rail and the column.
let pathname = '/setup/install'
let search = ''
const replace = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  usePathname: () => pathname,
  useSearchParams: () => new URLSearchParams(search),
}))
let role: string | undefined
vi.mock('@/lib/auth/context', () => ({ useAuth: () => ({ user: { id: 'u1', org_id: 'o1', role }, loading: false }) }))
let orgs: { organization_id: string }[] = [{ organization_id: 'o1' }]
let sites: { id: string; domain: string }[] = [{ id: 's1', domain: 'example.com' }]
vi.mock('@/lib/api/organization', () => ({ getUserOrganizations: () => Promise.resolve(orgs) }))
vi.mock('@/lib/api/sites', () => ({ listSites: () => Promise.resolve(sites) }))
vi.mock('@/lib/setup/context', () => ({ SetupProvider: ({ children }: { children: React.ReactNode }) => <>{children}</> }))
vi.mock('@/components/setup/SetupRail', () => ({ default: () => <div data-testid="rail" /> }))
const stepView = vi.fn()
vi.mock('@/lib/welcomeAnalytics', () => ({ trackWelcomeStepView: (...a: unknown[]) => stepView(...a) }))
vi.mock('@ciphera-net/facet', () => ({ LoadingOverlay: () => <div data-testid="loading" /> }))
// R251: whether the plan sheet comes first (its rule is pay-first.ts's, tested there), and whether the team's owner is
// asked "How did you hear about Pulse?" (heard-from.ts). Neither is due unless a test says so.
let payFirst: { due: boolean; path: string | null } = { due: false, path: null }
vi.mock('@/components/setup-flow/pay-first', () => ({ usePayFirst: () => payFirst }))
let heardDue = false
vi.mock('@/components/setup-flow/heard-from', () => ({ useHeardFrom: () => ({ due: heardDue, record: vi.fn() }) }))

import SetupLayoutClient from '../layout-client'

const draw = () => render(
  <SetupLayoutClient>
    <div data-testid="page" />
  </SetupLayoutClient>,
)

beforeEach(() => {
  pathname = '/setup/install'
  search = ''
  role = 'owner'
  orgs = [{ organization_id: 'o1' }]
  sites = [{ id: 's1', domain: 'example.com' }]
  payFirst = { due: false, path: null }
  heardDue = false
  replace.mockReset()
  stepView.mockReset()
})

describe('the setup layout and the setup flow', () => {
  it('leaves the rail and the narrow column out for the flow on /setup/install', async () => {
    draw()
    await waitFor(() => expect(screen.getByTestId('page')).toBeTruthy())
    expect(screen.queryByTestId('rail')).toBeNull()
    expect(screen.getByTestId('page').parentElement?.className ?? '').not.toContain('max-w-lg')
  })
  it('keeps the rail on an owner\'s last page without a checkout', async () => {
    // An owner's last page without a checkout stays the plain page (the setup's own leaving before the first visit, R130).
    pathname = '/setup/done'
    draw()
    await waitFor(() => expect(screen.getByTestId('rail')).toBeTruthy())
  })
})

// The plan step and the payment's return (R129 to R132): they stand on their own sheet, so this layout adds neither its
// rail nor its narrow column.
describe('the setup layout and the plan sheets', () => {
  const bare = async () => {
    await waitFor(() => expect(screen.getByTestId('page')).toBeTruthy())
    expect(screen.queryByTestId('rail')).toBeNull()
    expect(screen.getByTestId('page').parentElement?.className ?? '').not.toContain('max-w-lg')
  }
  it('leaves the rail and the column out on /setup/plan', async () => {
    pathname = '/setup/plan'
    draw()
    await bare()
  })
  it('draws the return from the checkout on its sheet', async () => {
    pathname = '/setup/done'
    search = 'from=checkout'
    draw()
    await bare()
  })
  it('keeps the return from the checkout on /setup/done when the team has no site yet (finding 3)', async () => {
    pathname = '/setup/done'
    search = 'from=checkout'
    sites = []
    draw()
    await bare()
    expect(replace).not.toHaveBeenCalled()
  })
  it('draws a reload of the confirmed payment (?from=paid) on its sheet, with a site or without one', async () => {
    pathname = '/setup/done'
    search = 'from=paid'
    sites = []
    draw()
    await bare()
    expect(replace).not.toHaveBeenCalled()
  })
  it('keeps the return from the checkout as the server addresses it, with the plan, on /setup/done with no site', async () => {
    pathname = '/setup/done'
    search = 'from=checkout&interval=year&limit=100000&plan=business'
    sites = []
    draw()
    await bare()
    expect(replace).not.toHaveBeenCalled()
  })
  it('keeps the sheet when the done page drops ?from=checkout after the payment is confirmed', async () => {
    pathname = '/setup/done'
    search = 'from=checkout'
    const { rerender } = draw()
    await bare()
    search = ''
    rerender(
      <SetupLayoutClient>
        <div data-testid="page" />
      </SetupLayoutClient>,
    )
    await bare()
  })
  it("draws a member's last page on the sheet (finding 9), and an owner's in the plain layout", async () => {
    pathname = '/setup/done'
    role = 'member'
    const { unmount } = draw()
    await bare()
    unmount()
    role = 'owner'
    draw()
    await waitFor(() => expect(screen.getByTestId('rail')).toBeTruthy())
  })
})

// The new team's two screens (R83): they stand in the app's own frame, so this layout adds neither its rail nor its
// narrow column.
describe('the setup layout and the new team', () => {
  for (const [path, query] of [['/setup/site', ''], ['/setup/org', 'new=1']] as const) {
    it(`leaves the rail and the column out on ${path}${query ? '?' + query : ''}`, async () => {
      pathname = path
      search = query
      draw()
      await waitFor(() => expect(screen.getByTestId('page')).toBeTruthy())
      expect(screen.queryByTestId('rail')).toBeNull()
      expect(screen.getByTestId('page').parentElement?.className ?? '').not.toContain('max-w-lg')
    })
  }
  it('sends /setup/org without ?new=1 on', async () => {
    pathname = '/setup/org'
    draw()
    await waitFor(() => expect(replace).toHaveBeenCalled())
  })
})

// A plan picked on the pricing page before sign-up (plan, interval, limit) rides along on every move the guard makes:
// the sign-up callback creates the team and sends the person to /setup/org?plan=…, and a guard that dropped the query
// left them on the free plan, never reaching the checkout (billing audit 06-12-2026, fault 1).
describe('the setup guard keeps a plan picked before sign-up', () => {
  const PICKED = 'plan=business&interval=year&limit=250000'
  it('/setup/org with a team and no site goes to /setup/site with the plan', async () => {
    pathname = '/setup/org'
    search = PICKED
    sites = []
    draw()
    await waitFor(() => expect(replace).toHaveBeenCalled())
    expect(replace).toHaveBeenCalledWith('/setup/site?' + PICKED)
  })
  it('/setup/org with a team and a site goes to /setup/install with the plan', async () => {
    pathname = '/setup/org'
    search = PICKED
    draw()
    await waitFor(() => expect(replace).toHaveBeenCalled())
    expect(replace).toHaveBeenCalledWith('/setup/install?' + PICKED)
  })
  it('/setup/install with no site goes back to /setup/site with the plan', async () => {
    pathname = '/setup/install'
    search = PICKED
    sites = []
    draw()
    await waitFor(() => expect(replace).toHaveBeenCalled())
    expect(replace).toHaveBeenCalledWith('/setup/site?' + PICKED)
  })
  it('a step reached with no team goes to /setup/org with the plan', async () => {
    pathname = '/setup/site'
    search = PICKED
    orgs = []
    draw()
    await waitFor(() => expect(replace).toHaveBeenCalled())
    expect(replace).toHaveBeenCalledWith('/setup/org?' + PICKED)
  })
  it('keeps only the plan: other parameters stay behind, and no plan adds no query', async () => {
    pathname = '/setup/org'
    search = 'utm_source=x&' + PICKED
    sites = []
    draw()
    await waitFor(() => expect(replace).toHaveBeenCalled())
    expect(replace).toHaveBeenCalledWith('/setup/site?' + PICKED)
    replace.mockReset()
    search = ''
    draw()
    await waitFor(() => expect(replace).toHaveBeenCalled())
    expect(replace).toHaveBeenCalledWith('/setup/site')
  })
})

// R251 (10-12-2026): a person who chose a paid plan pays right after sign-up, before adding the site and the install.
// The guard decides it where the person arrives from sign-up (/setup/org with the plan) and on the add-site step, before
// either is drawn; the setup screen decides it after "How did you hear about Pulse?".
describe('the setup guard sends a person who chose a paid plan to the plan sheet first', () => {
  const PICKED = 'plan=business&interval=year&limit=250000'
  const SHEET = '/setup/plan?' + PICKED
  beforeEach(() => {
    search = PICKED
    payFirst = { due: true, path: SHEET }
  })

  it('from sign-up with no site yet: the sheet, before adding the site', async () => {
    pathname = '/setup/org'
    sites = []
    draw()
    await waitFor(() => expect(replace).toHaveBeenCalled())
    expect(replace).toHaveBeenCalledWith(SHEET)
    expect(replace).not.toHaveBeenCalledWith(expect.stringMatching(/^\/setup\/site/))
  })
  it('from sign-up with the site added there: the sheet, before the install', async () => {
    pathname = '/setup/org'
    draw()
    await waitFor(() => expect(replace).toHaveBeenCalled())
    expect(replace).toHaveBeenCalledWith(SHEET)
    expect(replace).not.toHaveBeenCalledWith(expect.stringMatching(/^\/setup\/install/))
  })
  it('the question about Pulse comes first where it is asked: to the setup screen with the plan, which asks it', async () => {
    pathname = '/setup/org'
    heardDue = true
    draw()
    await waitFor(() => expect(replace).toHaveBeenCalled())
    expect(replace).toHaveBeenCalledWith('/setup/install?' + PICKED)
    expect(replace).not.toHaveBeenCalledWith(SHEET)
  })
  it('a team with no site goes to the sheet even when the question is due: the question needs a site, and comes after', async () => {
    pathname = '/setup/org'
    sites = []
    heardDue = true
    draw()
    await waitFor(() => expect(replace).toHaveBeenCalled())
    expect(replace).toHaveBeenCalledWith(SHEET)
  })
  it('the add-site step is never drawn or counted before the sheet', async () => {
    pathname = '/setup/site'
    sites = []
    draw()
    await waitFor(() => expect(replace).toHaveBeenCalledWith(SHEET))
    await act(async () => new Promise((r) => setTimeout(r, 30)))
    expect(screen.queryByTestId('page')).toBeNull()
    expect(stepView).not.toHaveBeenCalled()
  })
  it('never takes away a page the person is on: the setup screen sends them on after the question', async () => {
    pathname = '/setup/install'
    heardDue = true
    draw()
    await waitFor(() => expect(screen.getByTestId('page')).toBeTruthy())
    expect(replace).not.toHaveBeenCalled()
  })
  it('lets the setup go on once the step was passed, or for a person who is not the owner', async () => {
    // pay-first.ts answers no: the plan step was passed in this visit, or the person is not the owner.
    payFirst = { due: false, path: SHEET }
    pathname = '/setup/org'
    sites = []
    const first = draw()
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/setup/site?' + PICKED))
    first.unmount()
    replace.mockReset()
    pathname = '/setup/site'
    draw()
    await waitFor(() => expect(screen.getByTestId('page')).toBeTruthy())
    expect(replace).not.toHaveBeenCalled()
    expect(stepView).toHaveBeenCalledWith(2, 'site')
  })
  it('leaves "Create a team" alone: a new team is made first', async () => {
    pathname = '/setup/org'
    search = 'new=1&' + PICKED
    draw()
    await waitFor(() => expect(screen.getByTestId('page')).toBeTruthy())
    expect(replace).not.toHaveBeenCalled()
  })
})
