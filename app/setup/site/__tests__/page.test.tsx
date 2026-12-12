import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react'

// P5 wizard-step tests (25-08-2026): the site step's ruled-C1 resume view —
// an org that already has a site gets "Pick up where you left off" (fact row,
// Continue to install, quiet add-another), never the create form that invited
// duplicate sites; a fresh org still gets the create form; and skipping must
// NOT mark the step complete (skip ≠ done, the server-truth stepper contract).

const mockPush = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

vi.mock('@/lib/auth/context', () => ({
  useAuth: () => ({ user: { org_id: 'org-1' } }),
}))

const markOnboardingComplete = vi.fn().mockResolvedValue(undefined)
vi.mock('@/lib/auth/landing-target', () => ({
  markOnboardingComplete: (...a: unknown[]) => markOnboardingComplete(...a),
}))

const setSite = vi.fn()
const completeStep = vi.fn()
vi.mock('@/lib/setup/context', () => ({
  useSetup: () => ({ setSite, completeStep }),
}))

let sitesState: { sites: unknown[]; isLoading: boolean } = { sites: [], isLoading: false }
const addSite = vi.fn().mockResolvedValue(undefined)
vi.mock('@/lib/swr/sites', () => ({
  useSites: () => sitesState,
  useSitesCache: () => ({ addSite }),
}))

const createSite = vi.fn()
vi.mock('@/lib/api/sites', () => ({
  createSite: (...a: unknown[]) => createSite(...a),
  detectFramework: vi.fn().mockResolvedValue({}),
}))

const trackSkipped = vi.fn()
vi.mock('@/lib/welcomeAnalytics', () => ({
  trackWelcomeSiteAdded: vi.fn(),
  trackWelcomeSiteSkipped: (...args: unknown[]) => trackSkipped(...args),
}))

vi.mock('@ciphera-net/facet', () => ({
  getAuthErrorMessage: () => '',
  Button: ({ children, ...props }: any) => <button {...props}>{children}</button>,
  Input: (props: any) => <input {...props} />,
  Spinner: (props: any) => <div data-testid="spinner" {...props} />,
  Select: ({ value, onChange, options, groups, placeholder, className, ...props }: any) => (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value)} {...props}>
      <option value="">{placeholder}</option>
      {groups
        ? groups.map((g: any) => (
            <optgroup key={g.label} label={g.label}>
              {g.options.map((o: any) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </optgroup>
          ))
        : options?.map((o: any) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  ),
  GlobeIcon: () => <span />,
}))

// The setup flow's beta (part 5 on this route, R83): off here unless a case says it is not known yet; the new screen is
// AddSite's own test.
let beta: boolean | null = false
vi.mock('@/lib/features', () => ({ useFeature: () => beta, useSettledFeature: () => beta }))
import SetupSitePage from '../page'

const site = (domain: string, createdAt: string) => ({
  id: 'site-' + domain,
  domain,
  created_at: createdAt,
  verified: true,
})

beforeEach(() => {
  beta = false
  mockPush.mockClear()
  setSite.mockClear()
  completeStep.mockClear()
  trackSkipped.mockClear()
  markOnboardingComplete.mockClear()
  createSite.mockReset()
  addSite.mockClear()
  sitesState = { sites: [], isLoading: false }
})

describe('SetupSitePage', () => {
  it('shows the resume view when the org already has a site — never the create form', () => {
    sitesState = { sites: [site('example.com', '2026-08-01T00:00:00Z')], isLoading: false }
    render(<SetupSitePage />)
    expect(screen.getByText('Pick up where you left off')).toBeTruthy()
    expect(screen.getByText('example.com')).toBeTruthy()
    expect(screen.queryByRole('form')).toBeNull()
  })

  it('resumes with the NEWEST site and routes Continue to install with it', () => {
    sitesState = {
      sites: [site('old.com', '2026-07-01T00:00:00Z'), site('new.com', '2026-08-20T00:00:00Z')],
      isLoading: false,
    }
    render(<SetupSitePage />)
    expect(screen.getByText('new.com')).toBeTruthy()
    fireEvent.click(screen.getByText('Continue to install'))
    expect(setSite).toHaveBeenCalledWith(expect.objectContaining({ domain: 'new.com' }))
    expect(mockPush).toHaveBeenCalledWith('/setup/install')
  })

  it('lets "Add another site" reach the create form from the resume view', () => {
    sitesState = { sites: [site('example.com', '2026-08-01T00:00:00Z')], isLoading: false }
    render(<SetupSitePage />)
    fireEvent.click(screen.getByText('Add another site'))
    expect(screen.queryByText('Pick up where you left off')).toBeNull()
  })

  // 🔴 11-09-2026: the created site goes INTO the shared sites cache, through
  // the bound-mutate hook. The old `mutateSites()` was a global-cache mutate
  // the app's provider never saw, so /sites showed "No sites yet" until a
  // refresh. The hook is mocked here; its cache behaviour is pinned against a
  // real SWR provider in lib/swr/__tests__/sites-cache.test.tsx.
  it('writes the created site into the shared cache and moves on to install', async () => {
    const created = site('example.com', '2026-09-11T20:00:00Z')
    createSite.mockResolvedValueOnce(created)
    render(<SetupSitePage />)
    fireEvent.change(screen.getByLabelText('Domain'), { target: { value: 'https://www.example.com/pricing' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add site' }))
    await waitFor(() => expect(addSite).toHaveBeenCalledWith(created))
    expect(createSite).toHaveBeenCalledWith(expect.objectContaining({ domain: 'example.com', name: 'example.com' }))
    // The zone is ALWAYS sent (the backend's fallback for an omitted field is
    // UTC), prefilled from the device and shown in a field the person can change.
    const sent = createSite.mock.calls[0][0] as { timezone?: string }
    expect(typeof sent.timezone).toBe('string')
    expect(sent.timezone).not.toBe('')
    expect(() => new Intl.DateTimeFormat('en', { timeZone: sent.timezone })).not.toThrow()
    expect(screen.getByLabelText('Timezone')).toHaveValue(sent.timezone)
    expect(setSite).toHaveBeenCalledWith(created)
    expect(completeStep).toHaveBeenCalledWith('site')
    expect(mockPush).toHaveBeenCalledWith('/setup/install')
  })

  it('shows the create form for a fresh org', () => {
    render(<SetupSitePage />)
    expect(screen.queryByText('Pick up where you left off')).toBeNull()
  })

  it('shows only a spinner while sites load — no create-form flash', () => {
    sitesState = { sites: [], isLoading: true }
    render(<SetupSitePage />)
    expect(screen.getByTestId('spinner')).toBeTruthy()
    expect(screen.queryByText('Pick up where you left off')).toBeNull()
  })

  // best-way-B (owner ruling 05-09): the site step is a hard gate — there is no
  // skip. A workspace needs one site to produce any data, so the only forward
  // move on the create form is to add a site. This test used to assert the skip
  // existed and routed to /setup/plan; it now pins that it is GONE.
  it('has NO skip control — the step is a hard gate', () => {
    render(<SetupSitePage />)
    expect(screen.queryByText('Skip for now')).toBeNull()
    // and nothing here routes to /setup/plan (the old skip's destination)
    expect(mockPush).not.toHaveBeenCalledWith('/setup/plan')
    expect(trackSkipped).not.toHaveBeenCalled()
  })

  // 🔴 11-09-2026: THE SITE IS THE FINISH LINE. onboarding_completed_at used to
  // be written in exactly one place — /setup/done, after payment state settles
  // — so the onboarding wall was cleared only by completing a funnel that ends
  // in a PRICING decision. A stranger who would not pick a plan yet AND could
  // not paste a script tag was locked out of the product entirely, whatever
  // "Skip for now" did. Measured live on Pulse's first external signup.
  it('records onboarding completion the moment the site is created', async () => {
    createSite.mockResolvedValue({ id: 's1', name: 'example.com', domain: 'example.com' })
    render(<SetupSitePage />)
    fireEvent.change(screen.getByLabelText('Domain'), { target: { value: 'example.com' } })
    fireEvent.submit(screen.getByText('Add site').closest('form')!)
    await waitFor(() => expect(markOnboardingComplete).toHaveBeenCalledWith('org-1'))
    expect(mockPush).toHaveBeenCalledWith('/setup/install')
  })

  it('does NOT record completion when the site was refused', async () => {
    createSite.mockRejectedValue(new Error('domain already in use'))
    render(<SetupSitePage />)
    fireEvent.change(screen.getByLabelText('Domain'), { target: { value: 'taken.com' } })
    fireEvent.submit(screen.getByText('Add site').closest('form')!)
    await waitFor(() => expect(screen.queryByText('Adding...')).toBeNull())
    expect(markOnboardingComplete).not.toHaveBeenCalled()
  })
})

describe('SetupSitePage resume copy (PULSE-59)', () => {
  it('never tells a new person about a workspace', () => {
    sitesState = { sites: [site('example.com', '2026-08-01T00:00:00Z')], isLoading: false }
    const { container } = render(<SetupSitePage />)
    expect(screen.getByText('Your site is already set up.')).toBeTruthy()
    expect(container.textContent).not.toMatch(/workspace|organi[sz]ation/i)
  })
})

// The sign-in callback adds the site a person named on the sign-up page. When it could not, it
// leaves the address and the reason in this tab (lib/setup/chosen-site.ts) and lands here.
describe('SetupSitePage after the callback could not add the chosen site', () => {
  const REASON = 'This domain is already registered to another site.'
  const leave = (value: unknown) => sessionStorage.setItem('pulse_setup_site_handoff', JSON.stringify(value))

  beforeEach(() => sessionStorage.clear())

  it('opens with the address filled in and the reason under it', async () => {
    leave({ domain: 'example.com', message: REASON, at: Date.now() })
    render(<SetupSitePage />)
    await waitFor(() => expect(screen.getByLabelText('Domain')).toHaveValue('example.com'))
    expect(screen.getByText(REASON)).toBeTruthy()
  })

  // 🔴 A page never adds a site because an earlier page said so. The person presses the button.
  it('submits nothing by itself', async () => {
    leave({ domain: 'example.com', message: REASON, at: Date.now() })
    render(<SetupSitePage />)
    await waitFor(() => expect(screen.getByLabelText('Domain')).toHaveValue('example.com'))
    await new Promise((r) => setTimeout(r, 50))
    expect(createSite).not.toHaveBeenCalled()
    expect(mockPush).not.toHaveBeenCalled()
  })

  it('lets the person try again with one press, and moves on when it works', async () => {
    leave({ domain: 'example.com', message: REASON, at: Date.now() })
    createSite.mockResolvedValueOnce(site('example.com', '2026-12-02T19:00:00Z'))
    render(<SetupSitePage />)
    await waitFor(() => expect(screen.getByLabelText('Domain')).toHaveValue('example.com'))
    fireEvent.click(screen.getByRole('button', { name: 'Add site' }))
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/setup/install'))
    expect(createSite).toHaveBeenCalledWith(expect.objectContaining({ domain: 'example.com' }))
  })

  it('reads the record once: a later visit starts with an empty form', async () => {
    leave({ domain: 'example.com', message: REASON, at: Date.now() })
    const first = render(<SetupSitePage />)
    await waitFor(() => expect(screen.getByLabelText('Domain')).toHaveValue('example.com'))
    first.unmount()
    expect(sessionStorage.getItem('pulse_setup_site_handoff')).toBeNull()
    render(<SetupSitePage />)
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.getByLabelText('Domain')).toHaveValue('')
    expect(screen.queryByText(REASON)).toBeNull()
  })

  it('shows nothing from a record that is too old or is not a host', async () => {
    leave({ domain: 'example.com', message: REASON, at: Date.now() - 11 * 60 * 1000 })
    const old = render(<SetupSitePage />)
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.getByLabelText('Domain')).toHaveValue('')
    expect(screen.queryByText(REASON)).toBeNull()
    old.unmount()

    leave({ domain: 'https://evil.example/x', message: REASON, at: Date.now() })
    render(<SetupSitePage />)
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.getByLabelText('Domain')).toHaveValue('')
    expect(screen.queryByText(REASON)).toBeNull()
  })

  it('leaves the resume view alone when the team already has a site', async () => {
    leave({ domain: 'example.com', message: REASON, at: Date.now() })
    sitesState = { sites: [site('mine.example', '2026-08-01T00:00:00Z')], isLoading: false }
    render(<SetupSitePage />)
    expect(screen.getByText('Pick up where you left off')).toBeTruthy()
    expect(screen.queryByText(REASON)).toBeNull()
  })
})

// The team's beta decides which page this is, and its answer can come after the first draw: nothing is drawn until
// it is known, so today's form never shows first, and the sign-up's reason reaches whichever page draws.
describe('SetupSitePage while the beta is not known yet', () => {
  const REASON = 'This domain is already registered to another site.'
  const leave = (value: unknown) => sessionStorage.setItem('pulse_setup_site_handoff', JSON.stringify(value))

  beforeEach(() => sessionStorage.clear())

  it("draws neither page, so today's form never shows first", async () => {
    beta = null
    const { container } = render(<SetupSitePage />)
    await act(async () => {})
    expect(container.innerHTML).toBe('')
    expect(screen.queryByLabelText('Domain')).toBeNull()
  })

  it("shows the reason from the sign-up on today's form once the beta turns out to be off", async () => {
    leave({ domain: 'example.com', message: REASON, at: Date.now() })
    beta = null
    const view = render(<SetupSitePage />)
    await act(async () => {})
    expect(screen.queryByLabelText('Domain')).toBeNull()
    beta = false
    view.rerender(<SetupSitePage />)
    expect(screen.getByLabelText('Domain')).toHaveValue('example.com')
    expect(screen.getByText(REASON)).toBeTruthy()
  })
})
