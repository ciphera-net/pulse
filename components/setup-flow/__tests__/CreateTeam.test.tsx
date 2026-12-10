import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'

// "Create a team" for a team with the setup flow's beta (R83 option 1, its words R85): every line as approved, the
// facts as the server will make them (R68: the beta switch of the team the person is in), the name's rule, and the
// way on to the new team's "Add a site".

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn() }) }))
let displayName: string | undefined = 'Sam Example'
vi.mock('@/lib/auth/context', () => ({ useAuth: () => ({ user: { id: 'u1', org_id: 'o1', display_name: displayName } }) }))
type Org = { id: string; name: string; beta_features_enabled: boolean }
let organization: Org | null = null
vi.mock('@/lib/swr/organizations', () => ({ useOrganization: () => ({ organization }) }))
const createTeam = vi.fn<(name: string) => Promise<{ id: string; name: string }>>()
let createTeamOptions: unknown = null
vi.mock('@/lib/setup/create-team', () => ({
  useCreateTeam: (opts: unknown) => {
    createTeamOptions = opts
    return (name: string) => createTeam(name)
  },
}))
// AddSite.tsx lends this screen its block classes; its own reads stay out of reach.
vi.mock('@/lib/api/site-lookup', () => ({ lookupSite: vi.fn(), fetchSitePicture: vi.fn() }))
vi.mock('@/lib/api/sites', () => ({ createSite: vi.fn() }))
vi.mock('@/lib/swr/sites', () => ({ useSitesCache: () => ({ addSite: vi.fn() }) }))
vi.mock('@/lib/auth/permissions', () => ({ useCan: () => false }))

import { CreateTeamPage, defaultTeamName } from '../CreateTeam'
import { ApiError } from '@/lib/api/client'

const field = () => screen.getByLabelText('Team name') as HTMLInputElement
const button = () => document.querySelector('[data-team-button]') as HTMLButtonElement
const text = (sel: string) => document.querySelector(sel)?.textContent ?? null

beforeEach(() => {
  displayName = 'Sam Example'
  organization = { id: 'o1', name: 'Ciphera', beta_features_enabled: true }
  createTeam.mockReset()
  createTeamOptions = null
  push.mockReset()
})
afterEach(() => vi.useRealTimers())

describe('Create a team (R83, R85)', () => {
  it('draws every approved line', () => {
    render(<CreateTeamPage />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Create a team')
    expect(screen.getByText('A team has its own sites, members and plan. You can rename it later.')).toBeTruthy()
    expect(field().value).toBe("Sam's team")
    expect(field().placeholder).toBe('Acme')
    expect(text('[data-team-fact="owner"]')).toBe('You')
    expect(text('[data-team-fact="plan"]')).toBe('Free: 5 sites, 10,000 events a month')
    expect(text('[data-team-fact="beta"]')).toBe('On, as in Ciphera')
    expect(text('[data-team-foot] p')).toBe('Its first site comes next.')
    expect(button().textContent).toBe('Create team')
    expect(text('[data-team-next]')).toBe("The team's first site shows here next.")
  })

  it('names the facts as the dashboard does, with a mark before each value', () => {
    render(<CreateTeamPage />)
    const terms = Array.from(document.querySelectorAll('[data-team-facts] dt')).map((d) => d.textContent)
    expect(terms).toEqual(['Owner', 'Plan', 'Beta features'])
    for (const dd of Array.from(document.querySelectorAll('[data-team-facts] dd'))) expect(dd.querySelector('svg')).toBeTruthy()
  })

  it("says Off when the person's team has beta features off, and holds a skeleton until the team is read", () => {
    organization = { id: 'o1', name: 'Acme Labs', beta_features_enabled: false }
    const { unmount } = render(<CreateTeamPage />)
    expect(text('[data-team-fact="beta"]')).toBe('Off, as in Acme Labs')
    unmount()
    organization = null
    render(<CreateTeamPage />)
    expect(text('[data-team-fact="beta"]')).toBe('')
    expect(document.querySelector('[data-team-fact="beta"] .skeleton')).toBeTruthy()
  })

  it('starts empty for an account with no name', () => {
    displayName = undefined
    render(<CreateTeamPage />)
    expect(field().value).toBe('')
    expect(button().disabled).toBe(true)
  })

  it("draws the team's square from what is typed: its first letter, a people mark when empty", () => {
    render(<CreateTeamPage />)
    const mark = () => document.querySelector('[data-team-left] [data-team-mark]') as HTMLElement
    expect(mark().textContent).toBe('S')
    fireEvent.change(field(), { target: { value: 'acme' } })
    expect(mark().textContent).toBe('A')
    fireEvent.change(field(), { target: { value: '' } })
    expect(mark().textContent).toBe('')
    expect(mark().querySelector('svg')).toBeTruthy()
  })

  it('offers Create team only for a name of three characters or more', () => {
    render(<CreateTeamPage />)
    fireEvent.change(field(), { target: { value: ' Ab ' } })
    expect(button().disabled).toBe(true)
    fireEvent.change(field(), { target: { value: 'Abc' } })
    expect(button().disabled).toBe(false)
  })

  it("creates the team with the new screen's slugs and opens its Add a site", async () => {
    let finish!: (v: { id: string; name: string }) => void
    createTeam.mockReturnValueOnce(new Promise((r) => (finish = r)))
    render(<CreateTeamPage />)
    fireEvent.change(field(), { target: { value: 'Acme' } })
    await act(async () => {
      fireEvent.submit(field().closest('form') as HTMLFormElement)
    })
    expect(createTeamOptions).toEqual({ slugs: 'robust' })
    expect(createTeam).toHaveBeenCalledWith('Acme')
    expect(button().textContent).toContain('Creating')
    expect(button().disabled).toBe(true)
    await act(async () => finish({ id: 'o-new', name: 'Acme' }))
    expect(push).toHaveBeenCalledWith('/setup/site?ready=1')
  })

  it("shows the server's own words when the create is refused, and lets the person try again", async () => {
    createTeam.mockRejectedValueOnce(new ApiError('Bad Request', 400, { error: 'Name must be between 2 and 50 characters.' }))
    render(<CreateTeamPage />)
    await act(async () => {
      fireEvent.submit(field().closest('form') as HTMLFormElement)
    })
    expect(text('[data-team-error]')).toBe('Name must be between 2 and 50 characters.')
    expect(push).not.toHaveBeenCalled()
    expect(button().disabled).toBe(false)
    expect(button().textContent).toBe('Create team')
  })
})

describe('defaultTeamName', () => {
  it("is the first name's team, as R85 drew it", () => {
    expect(defaultTeamName('Sam Example')).toBe("Sam's team")
    expect(defaultTeamName('  Ana  ')).toBe("Ana's team")
    expect(defaultTeamName('')).toBe('')
    expect(defaultTeamName(null)).toBe('')
    expect(defaultTeamName(undefined)).toBe('')
  })
})
