import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'

// The setup layout with the new setup flow (beta `setup-flow`): on /setup/install it draws the flow's own scene, with
// no rail and no narrow column, and shows its loading screen while the flag or the site is not known. Everywhere else,
// and with the flow off, the layout is today's.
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
let flowOn: 'loading' | 'on' | 'off' = 'off'
vi.mock('@/components/setup-flow/SetupFlowPage', () => ({ useSetupFlowOn: () => flowOn }))
// The beta as /setup/org?new=1 and /setup/site read it (R83: the new team's screens in the app's own frame).
let inApp: boolean | null = false
vi.mock('@/lib/features', () => ({ useSettledFeature: () => inApp }))
// R251: whether the plan sheet comes first (its rule is pay-first.ts's, tested there), and whether the team's owner is
// asked "How did you hear about Pulse?" (heard-from.ts). Neither is due unless a test says so.
let payFirst: { due: boolean | null; path: string | null } = { due: false, path: null }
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
  flowOn = 'off'
  inApp = false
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
    flowOn = 'on'
    draw()
    await waitFor(() => expect(screen.getByTestId('page')).toBeTruthy())
    expect(screen.queryByTestId('rail')).toBeNull()
    expect(screen.getByTestId('page').parentElement?.className ?? '').not.toContain('max-w-lg')
  })
  it('shows its loading screen while the flag or the site is not known', async () => {
    flowOn = 'loading'
    draw()
    // Past the guard's own reads, so the loading screen is the flow's and not the guard's.
    await act(async () => new Promise((r) => setTimeout(r, 30)))
    expect(replace).not.toHaveBeenCalled()
    expect(screen.getByTestId('loading')).toBeTruthy()
    expect(screen.queryByTestId('page')).toBeNull()
  })
  it('draws today\'s rail and column when the flow is off', async () => {
    draw()
    await waitFor(() => expect(screen.getByTestId('rail')).toBeTruthy())
    expect(screen.getByTestId('page').parentElement?.className).toContain('max-w-lg')
  })
  it('keeps the rail on every other step, the flow on or not', async () => {
    flowOn = 'on'
    inApp = true
    // An owner's last page without a checkout stays today's (the setup's own leaving before the first visit, R130).
    pathname = '/setup/done'
    draw()
    await waitFor(() => expect(screen.getByTestId('rail')).toBeTruthy())
  })
})

// The plan step and the payment's return (R129 to R132): with the beta they stand on their own sheet, so this layout
// adds neither its rail nor its narrow column; without it, today's layout. Both wait for the beta.
describe('the setup layout and the plan sheets', () => {
  const bare = async () => {
    await waitFor(() => expect(screen.getByTestId('page')).toBeTruthy())
    expect(screen.queryByTestId('rail')).toBeNull()
    expect(screen.getByTestId('page').parentElement?.className ?? '').not.toContain('max-w-lg')
  }
  it('leaves the rail and the column out on /setup/plan with the beta', async () => {
    pathname = '/setup/plan'
    inApp = true
    draw()
    await bare()
  })
  it("keeps today's layout on /setup/plan without the beta", async () => {
    pathname = '/setup/plan'
    draw()
    await waitFor(() => expect(screen.getByTestId('rail')).toBeTruthy())
  })
  it('shows its loading screen on /setup/plan and /setup/done while the beta is not known', async () => {
    for (const path of ['/setup/plan', '/setup/done']) {
      pathname = path
      search = path === '/setup/done' ? 'from=checkout' : ''
      inApp = null
      const { unmount } = draw()
      await act(async () => new Promise((r) => setTimeout(r, 30)))
      expect(screen.getByTestId('loading')).toBeTruthy()
      expect(screen.queryByTestId('page')).toBeNull()
      unmount()
    }
    // The guard decides nothing about a return from the checkout until the beta is known.
    expect(replace).not.toHaveBeenCalled()
  })
  it('draws the return from the checkout on its sheet with the beta', async () => {
    pathname = '/setup/done'
    search = 'from=checkout'
    inApp = true
    draw()
    await bare()
  })
  it('keeps the return from the checkout on /setup/done when the team has no site yet (finding 3)', async () => {
    pathname = '/setup/done'
    search = 'from=checkout'
    sites = []
    inApp = true
    draw()
    await bare()
    expect(replace).not.toHaveBeenCalled()
  })
  it("sends a return from the checkout with no site to /setup/site without the beta, as today", async () => {
    pathname = '/setup/done'
    search = 'from=checkout'
    sites = []
    draw()
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/setup/site'))
  })
  it('draws a reload of the confirmed payment (?from=paid) on its sheet, with a site or without one', async () => {
    pathname = '/setup/done'
    search = 'from=paid'
    sites = []
    inApp = true
    draw()
    await bare()
    expect(replace).not.toHaveBeenCalled()
  })
  it('keeps the return from the checkout as the server addresses it, with the plan, on /setup/done with no site', async () => {
    pathname = '/setup/done'
    search = 'from=checkout&interval=year&limit=100000&plan=business'
    sites = []
    inApp = true
    draw()
    await bare()
    expect(replace).not.toHaveBeenCalled()
  })
  it('keeps the sheet when the done page drops ?from=checkout after the payment is confirmed', async () => {
    pathname = '/setup/done'
    search = 'from=checkout'
    inApp = true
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
  it("draws a member's last page on the sheet with the beta (finding 9), and an owner's in today's layout", async () => {
    pathname = '/setup/done'
    inApp = true
    role = 'member'
    const { unmount } = draw()
    await bare()
    unmount()
    role = 'owner'
    draw()
    await waitFor(() => expect(screen.getByTestId('rail')).toBeTruthy())
  })
})

// The new team's two screens (R83): with the beta they stand in the app's own frame, so this layout adds neither its
// rail nor its narrow column; without it, today's layout.
describe('the setup layout and the new team', () => {
  for (const [path, query] of [['/setup/site', ''], ['/setup/org', 'new=1']] as const) {
    it(`leaves the rail and the column out on ${path}${query ? '?' + query : ''} with the beta`, async () => {
      pathname = path
      search = query
      inApp = true
      draw()
      await waitFor(() => expect(screen.getByTestId('page')).toBeTruthy())
      expect(screen.queryByTestId('rail')).toBeNull()
      expect(screen.getByTestId('page').parentElement?.className ?? '').not.toContain('max-w-lg')
    })
    it(`keeps today's layout on ${path} without the beta`, async () => {
      pathname = path
      search = query
      draw()
      await waitFor(() => expect(screen.getByTestId('rail')).toBeTruthy())
    })
  }
  it('shows its loading screen on /setup/site while the beta is not known', async () => {
    pathname = '/setup/site'
    inApp = null
    draw()
    await act(async () => new Promise((r) => setTimeout(r, 30)))
    expect(screen.getByTestId('loading')).toBeTruthy()
    expect(screen.queryByTestId('page')).toBeNull()
  })
  it('sends /setup/org without ?new=1 on, as today, with the beta', async () => {
    pathname = '/setup/org'
    inApp = true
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
    inApp = true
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
  it('waits for the beta before it decides, and draws nothing meanwhile', async () => {
    for (const path of ['/setup/org', '/setup/site']) {
      pathname = path
      payFirst = { due: null, path: SHEET }
      inApp = null
      const { unmount } = draw()
      await act(async () => new Promise((r) => setTimeout(r, 30)))
      expect(replace).not.toHaveBeenCalled()
      expect(screen.getByTestId('loading')).toBeTruthy()
      expect(screen.queryByTestId('page')).toBeNull()
      unmount()
    }
  })
  it('never takes away a page the person is on: the setup screen sends them on after the question', async () => {
    pathname = '/setup/install'
    flowOn = 'on'
    heardDue = true
    draw()
    await waitFor(() => expect(screen.getByTestId('page')).toBeTruthy())
    expect(replace).not.toHaveBeenCalled()
  })
  it('lets the setup go on once the step was passed, or without the beta, as today', async () => {
    // pay-first.ts answers no: the plan step was passed in this visit, the person is not the owner, or the beta is off.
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
