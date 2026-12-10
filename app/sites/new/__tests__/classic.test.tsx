import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useEffect } from 'react'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { SWRConfig, useSWRConfig } from 'swr'
import type { Site } from '@/lib/api/sites'

// /sites/new's plan-limit gate vs. the shared sites cache (11-09-2026).
//
// The created site is written straight into the sites cache (lib/swr/sites.tsx,
// useSitesCache().addSite). That is the fix for a fleet that said "No sites
// yet" after the wizard — and it exposed this page's limit check, which
// depended on `sites` and bounced to `/` whenever `sites.length >= siteLimit`.
// Creating the site that FILLS the limit re-ran the check on the new count and
// yanked the person off the install snippet for the site they were just
// allowed to create. Caught in review, against the real page in a real
// provider cache; the harness below is that reproduction, kept.

const push = vi.fn()
const replace = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace }),
}))

const listSites = vi.fn<() => Promise<Site[]>>()
const createSite = vi.fn<(d: unknown) => Promise<Site>>()
const getSite = vi.fn<(id: string) => Promise<Site>>()
vi.mock('@/lib/api/sites', () => ({
  listSites: () => listSites(),
  createSite: (d: unknown) => createSite(d),
  getSite: (id: string) => getSite(id),
  getSitesOverview: vi.fn().mockResolvedValue([]),
}))
const getSubscription = vi.fn().mockResolvedValue({ plan_id: 'free' }) // limit 5 (lib/plans.ts)
vi.mock('@/lib/api/billing', () => ({
  getSubscription: () => getSubscription(),
}))
vi.mock('@/lib/utils/favicon', () => ({ FAVICON_SERVICE_URL: 'https://icons.example' }))
vi.mock('@/lib/utils/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }))
vi.mock('@/lib/welcomeAnalytics', () => ({
  trackSiteCreatedFromDashboard: vi.fn(),
  trackSiteCreatedScriptCopied: vi.fn(),
}))
const toastError = vi.fn()
vi.mock('@ciphera-net/facet', () => ({
  toast: { success: vi.fn(), error: (...a: unknown[]) => toastError(...a) },
  Button: ({ children, ...props }: any) => <button {...props}>{children}</button>,
  Input: (props: any) => <input {...props} />,
  CheckCircleIcon: () => <span />,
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
}))
vi.mock('@/components/sites/ScriptSetupBlock', () => ({
  // The site's key the page hands the block is readable, so a test can tell it was passed on.
  default: ({ siteId, site }: { siteId: string; site: { site_key?: string } }) => (
    <div data-testid="script-setup-block" data-site-key={site.site_key ?? ''}>{siteId}</div>
  ),
}))

// Today's page, which the route draws for every team without the setup flow's beta (../page.tsx chooses).
import NewSitePage from '../classic'

const mk = (id: string): Site =>
  ({ id, user_id: 'u', domain: `${id}.example`, name: id, uptime_enabled: false, created_at: '2026-09-11T20:00:00Z' }) as Site

// The free plan allows 5 sites: FOUR is one short of the limit, FIVE is at it.
const FOUR = ['one', 'two', 'three', 'four'].map(mk)
const FIVE = [...FOUR, mk('five')]

// A sibling inside the same provider, standing in for the other useSites()
// consumers mounted alongside /sites/new (the shell, the sidebar switcher):
// its bound mutate lets a test change the shared list from "elsewhere".
type SharedMutate = ReturnType<typeof useSWRConfig>['mutate']
function Elsewhere({ onReady }: { onReady: (m: SharedMutate) => void }) {
  const { mutate } = useSWRConfig()
  useEffect(() => { onReady(mutate) }, [mutate, onReady])
  return null
}

let mutateShared: SharedMutate
function renderPage() {
  const cache = new Map<string, unknown>()
  render(
    <SWRConfig value={{ provider: () => cache as never }}>
      <Elsewhere onReady={(m) => { mutateShared = m }} />
      <NewSitePage />
    </SWRConfig>,
  )
  return { cache }
}

beforeEach(() => {
  push.mockClear()
  replace.mockClear()
  toastError.mockClear()
  listSites.mockReset()
  createSite.mockReset()
  getSite.mockReset()
  sessionStorage.clear()
})

describe('NewSitePage plan-limit gate', () => {
  it('creating the site that fills the limit keeps the success screen — no bounce, no "limit reached"', async () => {
    listSites.mockResolvedValue(FOUR) // 4 of 5
    const fifth = mk('five')
    createSite.mockResolvedValue(fifth)
    const { cache } = renderPage()

    const submit = await screen.findByRole('button', { name: /create|add/i })
    await waitFor(() => expect(submit).not.toBeDisabled())
    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: 'five' } })
    fireEvent.change(screen.getByLabelText(/domain/i), { target: { value: 'five.example' } })
    fireEvent.click(submit)

    await screen.findByTestId('script-setup-block')
    // The write really landed in the shared cache, and the gate did not re-fire on it.
    await waitFor(() => expect((cache.get('sites') as { data?: Site[] }).data).toHaveLength(5))
    expect(screen.getByTestId('script-setup-block').textContent).toBe('five')
    expect(replace).not.toHaveBeenCalled()
    expect(toastError).not.toHaveBeenCalled()
  })

  it('"Edit site details" after filling the limit returns to the form with the at-limit notice and Create OFF at once — never a bounce', async () => {
    listSites.mockResolvedValue(FOUR)
    createSite.mockResolvedValue(mk('five'))
    renderPage()
    const submit = await screen.findByRole('button', { name: /create|add/i })
    await waitFor(() => expect(submit).not.toBeDisabled())
    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: 'five' } })
    fireEvent.change(screen.getByLabelText(/domain/i), { target: { value: 'five.example' } })
    fireEvent.click(submit)
    await screen.findByTestId('script-setup-block')

    fireEvent.click(screen.getByRole('button', { name: 'Edit site details' }))
    // The form is back and Create is off in the SAME render — `atLimit` is
    // derived from the live list, not a flag that catches up after a fetch.
    expect(screen.getByRole('button', { name: /create|add/i })).toBeDisabled()
    expect(screen.getByText(/Plan limit reached/)).toBeTruthy()
    // Even a submit that bypasses the disabled button never reaches the API.
    fireEvent.submit(screen.getByRole('button', { name: /create|add/i }).closest('form')!)
    await new Promise((r) => setTimeout(r, 30))
    expect(createSite).toHaveBeenCalledTimes(1)
    expect(replace).not.toHaveBeenCalled()
    expect(toastError).not.toHaveBeenCalled()
  })

  it('a stored site that no longer exists makes the visit an ARRIVAL — at the limit it bounces like one', async () => {
    sessionStorage.setItem('pulse_last_created_site', JSON.stringify({ id: 'gone' }))
    listSites.mockResolvedValue(FIVE) // 5 of 5, none of them "gone"
    getSite.mockRejectedValue(new Error('404'))
    renderPage()
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'))
    expect(toastError).toHaveBeenCalledWith(expect.stringMatching(/limit reached \(5 sites\)/))
    expect(sessionStorage.getItem('pulse_last_created_site')).toBeNull()
  })

  it('reloading the success screen at the limit is not an arrival — even when the sites list settles before the site does', async () => {
    // sessionStorage still names the created site; the page rehydrates it with
    // getSite. Make the unrelated sites list resolve FIRST (5 of 5) and hold the
    // site fetch back, which is the ordering that used to bounce.
    sessionStorage.setItem('pulse_last_created_site', JSON.stringify({ id: 'five' }))
    listSites.mockResolvedValue(FIVE)
    let releaseSite!: (s: Site) => void
    getSite.mockReturnValue(new Promise<Site>((r) => { releaseSite = r }))
    renderPage()

    await waitFor(() => expect(listSites).toHaveBeenCalled())
    // Give the limit effect every chance to fire on the settled list.
    await waitFor(() => expect(getSite).toHaveBeenCalledWith('five'))
    await new Promise((r) => setTimeout(r, 50))
    expect(replace).not.toHaveBeenCalled()
    expect(toastError).not.toHaveBeenCalled()

    releaseSite(mk('five'))
    await screen.findByTestId('script-setup-block')
    expect(screen.getByTestId('script-setup-block').textContent).toBe('five')
  })

  it('is usable before the plan check has settled — the server enforces the cap; a slow check must not dead-end the form', async () => {
    listSites.mockResolvedValue(FIVE) // at the limit, not yet known to the client
    // EVERY plan check is slow (the check re-runs as `sites`/`loading` change,
    // and a slow billing endpoint is slow for all of them).
    let releasePlan!: (v: unknown) => void
    getSubscription.mockReturnValue(new Promise((r) => { releasePlan = r }))
    createSite.mockRejectedValue(new Error('free plan is limited to 5 site(s). Please upgrade.')) // what the server says
    renderPage()
    const submit = await screen.findByRole('button', { name: /create|add/i })
    expect(submit).not.toBeDisabled() // no hold: a check that never answered would otherwise dead-end the form
    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: 'six' } })
    fireEvent.change(screen.getByLabelText(/domain/i), { target: { value: 'six.example' } })
    fireEvent.click(submit)
    await waitFor(() => expect(createSite).toHaveBeenCalledTimes(1)) // the request goes out …
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1)) // … and the server's refusal is what the person sees
    expect(replace).not.toHaveBeenCalled()
    releasePlan({ plan_id: 'free' })
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/')) // once known, the arrival rule applies
  })

  it('never bounces a person whose own creation is in flight, even if the list fills up from elsewhere meanwhile', async () => {
    listSites.mockResolvedValue(FOUR) // 4 of 5
    let releaseCreate!: (s: Site) => void
    createSite.mockReturnValue(new Promise<Site>((r) => { releaseCreate = r }))
    renderPage()
    const submit = await screen.findByRole('button', { name: /create|add/i })
    await waitFor(() => expect(submit).not.toBeDisabled())
    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: 'five' } })
    fireEvent.change(screen.getByLabelText(/domain/i), { target: { value: 'five.example' } })
    fireEvent.click(submit)
    await waitFor(() => expect(createSite).toHaveBeenCalledTimes(1))

    // A teammate's creation lands in the shared list while ours is pending.
    await act(async () => { await mutateShared('sites', [...FOUR, mk('theirs')], { revalidate: false }) })
    await new Promise((r) => setTimeout(r, 30))
    expect(replace).not.toHaveBeenCalled()
    expect(toastError).not.toHaveBeenCalled()

    // Ours resolves: its own outcome is what the person sees.
    releaseCreate(mk('five'))
    await screen.findByTestId('script-setup-block')
    expect(replace).not.toHaveBeenCalled()
  })

  it('arriving AT the limit still bounces home with the limit toast, as before', async () => {
    listSites.mockResolvedValue(FIVE) // 5 of 5
    renderPage()
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'))
    expect(toastError).toHaveBeenCalledWith(expect.stringMatching(/limit reached \(5 sites\)/))
    expect(createSite).not.toHaveBeenCalled()
  })

  it('sends the device timezone with the create call, prefilled in a visible field (the form used to send none and every site landed on UTC)', async () => {
    listSites.mockResolvedValue([mk('one')])
    createSite.mockResolvedValue(mk('two'))
    renderPage()
    const submit = await screen.findByRole('button', { name: /create|add/i })
    await waitFor(() => expect(submit).not.toBeDisabled())
    const tzField = screen.getByLabelText('Timezone') as HTMLSelectElement
    await waitFor(() => expect(tzField.value).not.toBe(''))
    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: 'two' } })
    fireEvent.change(screen.getByLabelText(/domain/i), { target: { value: 'two.example' } })
    fireEvent.change(tzField, { target: { value: 'Europe/Brussels' } })
    fireEvent.click(submit)
    await screen.findByTestId('script-setup-block')
    expect(createSite).toHaveBeenCalledWith(expect.objectContaining({ domain: 'two.example', timezone: 'Europe/Brussels' }))
  })
})

// Tracker v1.12.0 (04-12-2026): the script carries the site's own key. "Site created" is where most people copy the
// script, so the block must get the key of the site that was just made, and again after a reload of that screen.
describe("NewSitePage and the new site's key", () => {
  const withKey = (id: string, key: string): Site => ({ ...mk(id), site_key: key }) as Site

  it('hands the install block the key the server gave the site it just created', async () => {
    listSites.mockResolvedValue([])
    createSite.mockResolvedValue(withKey('one', '90a89df27dc1d0fd'))
    renderPage()
    const submit = await screen.findByRole('button', { name: /create|add/i })
    await waitFor(() => expect(submit).not.toBeDisabled())
    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: 'one' } })
    fireEvent.change(screen.getByLabelText(/domain/i), { target: { value: 'one.example' } })
    fireEvent.click(submit)

    const block = await screen.findByTestId('script-setup-block')
    expect(block.textContent).toBe('one')
    expect(block.getAttribute('data-site-key')).toBe('90a89df27dc1d0fd')
  })

  it('hands it the key again when the screen is reloaded and the site is read back', async () => {
    sessionStorage.setItem('pulse_last_created_site', JSON.stringify({ id: 'one' }))
    listSites.mockResolvedValue([withKey('one', '90a89df27dc1d0fd')])
    getSite.mockResolvedValue(withKey('one', '90a89df27dc1d0fd'))
    renderPage()
    const block = await screen.findByTestId('script-setup-block')
    expect(block.getAttribute('data-site-key')).toBe('90a89df27dc1d0fd')
  })
})
