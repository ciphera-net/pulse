import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

// /setup/site for a team with the setup flow's beta: part 5's add-site screen, saying the team is ready when it was
// just made on "Create a team" (R83, R85). Today's form without the beta is page.test.tsx's.

let flowOn: boolean | null = true
vi.mock('@/lib/features', () => ({ useFeature: () => flowOn }))
let setupOrg: { orgId: string | null; orgName: string | null } = { orgId: null, orgName: null }
vi.mock('@/lib/setup/context', () => ({ useSetup: () => ({ ...setupOrg, setSite: vi.fn(), completeStep: vi.fn() }) }))
vi.mock('@/lib/auth/context', () => ({ useAuth: () => ({ user: { id: 'u1', org_id: 'o-new' } }) }))
vi.mock('@/components/setup-flow/AddSite', () => ({
  AddSitePage: ({ teamReady }: { teamReady?: string | null }) => <div data-testid="add" data-team-ready={teamReady ?? ''} />,
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }))
vi.mock('@/lib/swr/sites', () => ({ useSites: () => ({ sites: [], isLoading: false }), useSitesCache: () => ({ addSite: vi.fn() }) }))
vi.mock('@/lib/api/sites', () => ({ createSite: vi.fn(), detectFramework: vi.fn() }))

import SetupSitePage from '../page'

beforeEach(() => {
  flowOn = true
  setupOrg = { orgId: null, orgName: null }
})

describe('/setup/site with the setup flow', () => {
  it('draws the new add-site screen, with the ready line for the team just made', () => {
    setupOrg = { orgId: 'o-new', orgName: 'Acme' }
    render(<SetupSitePage />)
    expect(screen.getByTestId('add').getAttribute('data-team-ready')).toBe('Acme')
  })
  it('says nothing about a team made earlier and left, or in another tab', () => {
    setupOrg = { orgId: 'o-other', orgName: 'Other' }
    render(<SetupSitePage />)
    expect(screen.getByTestId('add').getAttribute('data-team-ready')).toBe('')
  })
  it('draws no new screen while the beta is off or not known', () => {
    for (const state of [false, null]) {
      flowOn = state
      const { unmount } = render(<SetupSitePage />)
      expect(screen.queryByTestId('add')).toBeNull()
      unmount()
    }
  })
})
