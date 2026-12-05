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
vi.mock('@/lib/auth/context', () => ({ useAuth: () => ({ user: { id: 'u1', org_id: 'o1' }, loading: false }) }))
vi.mock('@/lib/api/organization', () => ({ getUserOrganizations: () => Promise.resolve([{ organization_id: 'o1' }]) }))
vi.mock('@/lib/api/sites', () => ({ listSites: () => Promise.resolve([{ id: 's1', domain: 'example.com' }]) }))
vi.mock('@/lib/setup/context', () => ({ SetupProvider: ({ children }: { children: React.ReactNode }) => <>{children}</> }))
vi.mock('@/components/setup/SetupRail', () => ({ default: () => <div data-testid="rail" /> }))
vi.mock('@/lib/welcomeAnalytics', () => ({ trackWelcomeStepView: vi.fn() }))
vi.mock('@ciphera-net/facet', () => ({ LoadingOverlay: () => <div data-testid="loading" /> }))
let flowOn: 'loading' | 'on' | 'off' = 'off'
vi.mock('@/components/setup-flow/SetupFlowPage', () => ({ useSetupFlowOn: () => flowOn }))
// The beta as /setup/org?new=1 and /setup/site read it (R83: the new team's screens in the app's own frame).
let inApp: boolean | null = false
vi.mock('@/lib/features', () => ({ useSettledFeature: () => inApp }))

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
  replace.mockReset()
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
    pathname = '/setup/plan'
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
