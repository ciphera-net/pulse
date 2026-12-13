import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'

// /setup/site for a team with the setup flow's beta: part 5's add-site screen, saying the team is ready when it was
// just made on "Create a team" (R83, R85). "Just made" is the address's `?ready=1`, the name is the active team's own
// record. Today's form without the beta is page.test.tsx's.

let flowOn: boolean | null = true
vi.mock('@/lib/features', () => ({ useFeature: () => flowOn, useSettledFeature: () => flowOn }))
let search = ''
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(search) }))
let organization: { id: string; name: string } | null = null
vi.mock('@/lib/swr/organizations', () => ({ useOrganization: () => ({ organization }) }))
// The setup context is not read for the line: a team switch emptied it on production (06-12-2026).
vi.mock('@/lib/setup/context', () => ({ useSetup: () => ({ orgId: null, orgName: null, setSite: vi.fn(), completeStep: vi.fn() }) }))
vi.mock('@/lib/auth/context', () => ({ useAuth: () => ({ user: { id: 'u1', org_id: 'o-new' } }) }))
vi.mock('@/components/setup-flow/AddSite', () => ({
  AddSitePage: ({ teamReady, handoff }: { teamReady?: string | null; handoff?: { domain: string; message: string } | null }) => (
    <div data-testid="add" data-team-ready={teamReady ?? ''} data-handoff={handoff ? `${handoff.domain}|${handoff.message}` : ''} />
  ),
}))
vi.mock('@/lib/swr/sites', () => ({ useSites: () => ({ sites: [], isLoading: false }), useSitesCache: () => ({ addSite: vi.fn() }) }))
vi.mock('@/lib/api/sites', () => ({ createSite: vi.fn(), detectFramework: vi.fn() }))

import SetupSitePage from '../page'

beforeEach(() => {
  flowOn = true
  search = ''
  organization = null
  sessionStorage.clear()
})

describe('/setup/site with the setup flow', () => {
  it("draws the new add-site screen, with the ready line and the active team's own name, for a team just made", () => {
    search = 'ready=1'
    organization = { id: 'o-new', name: 'Acme' }
    render(<SetupSitePage />)
    expect(screen.getByTestId('add').getAttribute('data-team-ready')).toBe('Acme')
  })
  it('says nothing when the address does not say the team was just made', () => {
    organization = { id: 'o-new', name: 'Acme' }
    for (const s of ['', 'ready=0', 'ready=yes']) {
      search = s
      const { unmount } = render(<SetupSitePage />)
      expect(screen.getByTestId('add').getAttribute('data-team-ready'), s).toBe('')
      unmount()
    }
  })
  it("says nothing until the team's record is read", () => {
    search = 'ready=1'
    render(<SetupSitePage />)
    expect(screen.getByTestId('add').getAttribute('data-team-ready')).toBe('')
  })
  // The sign-up could not add the site it was given, and left the address and the reason for this step
  // (lib/setup/chosen-site.ts). The beta's answer can come after the page's first draw.
  it('hands the add-site screen the reason from the sign-up when the beta arrives after the first draw', async () => {
    const REASON = 'This domain is already registered to another site.'
    sessionStorage.setItem('pulse_setup_site_handoff', JSON.stringify({ domain: 'example.com', message: REASON, at: Date.now() }))
    flowOn = null
    const view = render(<SetupSitePage />)
    await act(async () => {})
    flowOn = true
    view.rerender(<SetupSitePage />)
    expect(screen.getByTestId('add').getAttribute('data-handoff')).toBe(`example.com|${REASON}`)
  })
  it('draws no new screen while the beta is off or not known', () => {
    search = 'ready=1'
    organization = { id: 'o-new', name: 'Acme' }
    for (const state of [false, null]) {
      flowOn = state
      const { unmount } = render(<SetupSitePage />)
      expect(screen.queryByTestId('add')).toBeNull()
      unmount()
    }
  })
})
