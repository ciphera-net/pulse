import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'

// The setup layout with the new setup flow (beta `setup-flow`): on /setup/install it draws the flow's own scene, with
// no rail and no narrow column, and shows its loading screen while the flag or the site is not known. Everywhere else,
// and with the flow off, the layout is today's.
let pathname = '/setup/install'
const replace = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  usePathname: () => pathname,
  useSearchParams: () => new URLSearchParams(),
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

import SetupLayoutClient from '../layout-client'

const draw = () => render(
  <SetupLayoutClient>
    <div data-testid="page" />
  </SetupLayoutClient>,
)

beforeEach(() => {
  pathname = '/setup/install'
  flowOn = 'off'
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
    pathname = '/setup/site'
    draw()
    await waitFor(() => expect(screen.getByTestId('rail')).toBeTruthy())
  })
})
