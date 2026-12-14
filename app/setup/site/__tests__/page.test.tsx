import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'

// /setup/site: part 5's add-site screen, saying the team is ready when it was just made on "Create a team" (R83, R85).
// "Just made" is the address's `?ready=1`, the name is the active team's own record. The site a sign-up could not add,
// with the reason, is claimed once and handed to the screen (lib/setup/chosen-site.ts). The screen itself is tested in
// components/setup-flow/__tests__/AddSite.test.tsx.

let search = ''
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(search) }))
let organization: { id: string; name: string } | null = null
vi.mock('@/lib/swr/organizations', () => ({ useOrganization: () => ({ organization }) }))
vi.mock('@/components/setup-flow/AddSite', () => ({
  AddSitePage: ({ teamReady, handoff }: { teamReady?: string | null; handoff?: { domain: string; message: string } | null }) => (
    <div data-testid="add" data-team-ready={teamReady ?? ''} data-handoff={handoff ? `${handoff.domain}|${handoff.message}` : ''} />
  ),
}))
vi.mock('@/lib/api/sites', () => ({ createSite: vi.fn(), detectFramework: vi.fn() }))

import SetupSitePage from '../page'

const REASON = 'This domain is already registered to another site.'
const leave = (value: unknown) => sessionStorage.setItem('pulse_setup_site_handoff', JSON.stringify(value))

beforeEach(() => {
  search = ''
  organization = null
  sessionStorage.clear()
})

describe('/setup/site', () => {
  it("draws the add-site screen, with the ready line and the active team's own name, for a team just made", async () => {
    search = 'ready=1'
    organization = { id: 'o-new', name: 'Acme' }
    render(<SetupSitePage />)
    await act(async () => {})
    expect(screen.getByTestId('add').getAttribute('data-team-ready')).toBe('Acme')
  })
  it('says nothing when the address does not say the team was just made', async () => {
    organization = { id: 'o-new', name: 'Acme' }
    for (const s of ['', 'ready=0', 'ready=yes']) {
      search = s
      const { unmount } = render(<SetupSitePage />)
      await act(async () => {})
      expect(screen.getByTestId('add').getAttribute('data-team-ready'), s).toBe('')
      unmount()
    }
  })
  it("says nothing until the team's record is read", async () => {
    search = 'ready=1'
    render(<SetupSitePage />)
    await act(async () => {})
    expect(screen.getByTestId('add').getAttribute('data-team-ready')).toBe('')
  })
  // The sign-up could not add the site it was given, and left the address and the reason for this step.
  it('hands the add-site screen the reason from the sign-up', async () => {
    leave({ domain: 'example.com', message: REASON, at: Date.now() })
    render(<SetupSitePage />)
    await act(async () => {})
    expect(screen.getByTestId('add').getAttribute('data-handoff')).toBe(`example.com|${REASON}`)
  })
  it('reads the record once: a later visit gets none', async () => {
    leave({ domain: 'example.com', message: REASON, at: Date.now() })
    const first = render(<SetupSitePage />)
    await act(async () => {})
    first.unmount()
    render(<SetupSitePage />)
    await act(async () => {})
    expect(screen.getByTestId('add').getAttribute('data-handoff')).toBe('')
  })
})
