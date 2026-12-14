import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { docsUrl } from '@/lib/docs'
import type { InstallCheckState } from '@/lib/api/install-check'

// ---------------------------------------------------------------------------
// The dashboard said one sentence for three different situations: never
// installed, stopped reporting, and working fine with no traffic in range.
// These tests pin the distinction — including the case that must stay SILENT,
// because a banner on a healthy site is the failure mode that would get this
// feature switched off.
// ---------------------------------------------------------------------------

let sites: Array<Record<string, unknown>> = []
let canEdit = true

vi.mock('@/lib/swr/sites', () => ({
  useSites: () => ({ sites, isLoading: false, error: undefined, mutate: vi.fn() }),
}))

vi.mock('@/lib/auth/permissions', () => ({
  useCan: () => canEdit,
}))

// The banner's own live reading. It used to read only the site LIST, which
// nothing refreshes while you sit on the dashboard — so somebody who pasted
// the snippet in another tab watched the charts fill in around a banner still
// telling them to install it.
let liveStatus: string | undefined
vi.mock('@/lib/swr/dashboard', () => ({
  useInstallStatus: () => ({
    data: liveStatus === undefined ? undefined : { install_status: liveStatus },
  }),
}))

vi.mock('next/link', () => ({
  default: ({ children, href, ...rest }: any) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

// The beta (banner-install-check) and the install check's API. Off unless a case turns it on, so every case above the
// flag's own block is the banner exactly as it was.
const beta = vi.hoisted(() => ({ on: false, setupFlow: false as boolean | null }))
vi.mock('@/lib/features', () => ({
  useFeature: (flag: string) => (flag === 'setup-flow' ? beta.setupFlow : beta.on && flag === 'banner-install-check'),
}))
const api = vi.hoisted(() => ({ get: vi.fn(), start: vi.fn() }))
vi.mock('@/lib/api/install-check', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/install-check')>()),
  getInstallCheck: api.get,
  startInstallCheck: api.start,
}))

import { toast } from '@ciphera-net/facet'
import { ApiError } from '@/lib/api/client'
import { InstallCheckLimitError } from '@/lib/api/install-check'
import InstallBanner from '../InstallBanner'

const site = (install_status?: string) => [
  { id: 's1', domain: 'example.com', install_status },
]

beforeEach(() => {
  sites = site('never_installed')
  canEdit = true
  liveStatus = undefined
  beta.on = false
  beta.setupFlow = false
  sessionStorage.clear()
  api.get.mockReset().mockResolvedValue({ status: 'none' })
  api.start.mockReset()
})

describe('InstallBanner', () => {
  it('is silent for a reporting site', () => {
    sites = site('active')
    const { container } = render(<InstallBanner siteId="s1" />)
    expect(container.textContent).toBe('')
  })

  it('is silent when the status is unknown rather than guessing', () => {
    sites = site(undefined)
    const { container } = render(<InstallBanner siteId="s1" />)
    expect(container.textContent).toBe('')
  })

  it('is silent for a site that is not in the list', () => {
    sites = site('never_installed')
    const { container } = render(<InstallBanner siteId="someone-elses-site" />)
    expect(container.textContent).toBe('')
  })

  it('names the never-installed case and links setup', () => {
    render(<InstallBanner siteId="s1" />)
    expect(screen.getByText('Waiting for the first event')).toBeTruthy()
    expect(screen.getByText(/Install the tracking script on example\.com/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Set up →' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Read the docs' }).getAttribute('href')).toBe(
      docsUrl('script-installation'),
    )
  })

  it('says something different for a site that went quiet', () => {
    sites = site('stalled')
    render(<InstallBanner siteId="s1" />)
    expect(screen.getByText('No recent events')).toBeTruthy()
    // The never-installed sentence must not be reused: this site DID report.
    expect(screen.queryByText(/Install the tracking script/)).toBeNull()
    expect(screen.getByRole('link', { name: 'Troubleshooting guide' }).getAttribute('href')).toBe(
      docsUrl('troubleshooting'),
    )
  })

  it('"Set up" opens the site\'s own settings, remembering which site', () => {
    render(<InstallBanner siteId="s1" />)
    const setUp = screen.getByRole('link', { name: 'Set up →' })
    expect(setUp.getAttribute('href')).toBe('/settings/site/general')
    fireEvent.click(setUp)
    expect(sessionStorage.getItem('pulse_active_site')).toBe('s1')
  })

  it('with the setup flow\'s beta, "Set up" opens the site\'s dashboard, which is the setup (R156)', () => {
    beta.setupFlow = true
    render(<InstallBanner siteId="s1" />)
    const setUp = screen.getByRole('link', { name: 'Set up →' })
    expect(setUp.getAttribute('href')).toBe('/sites/s1')
    fireEvent.click(setUp)
    // The site is in the address: nothing is remembered for a settings page that is not opened.
    expect(sessionStorage.getItem('pulse_active_site')).toBeNull()
  })

  it('keeps "Set up" on settings while the beta is not known yet', () => {
    beta.setupFlow = null
    render(<InstallBanner siteId="s1" />)
    expect(screen.getByRole('link', { name: 'Set up →' }).getAttribute('href')).toBe('/settings/site/general')
  })

  it('with the beta, a site that went quiet is still sent to check its snippet in settings: that is not "add the script"', () => {
    beta.setupFlow = true
    sites = site('stalled')
    render(<InstallBanner siteId="s1" />)
    const check = screen.getByRole('link', { name: 'Check the snippet →' })
    expect(check.getAttribute('href')).toBe('/settings/site/general')
    fireEvent.click(check)
    expect(sessionStorage.getItem('pulse_active_site')).toBe('s1')
  })

  it('offers no setup link to someone who cannot edit the site', () => {
    canEdit = false
    render(<InstallBanner siteId="s1" />)
    expect(screen.getByText('Waiting for the first event')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Set up →' })).toBeNull()
    // The docs link is still there — a viewer can still learn what is wrong.
    expect(screen.getByRole('link', { name: 'Read the docs' })).toBeTruthy()
  })
})

// ---------------------------------------------------------------------------
// #16 — the banner must clear itself.
// ---------------------------------------------------------------------------
describe('InstallBanner — it watches the thing it is about', () => {
  it('disappears when the poll says the script started reporting', () => {
    // The site LIST still says never_installed — nothing refreshes it while
    // you sit here. The live reading is what changed, and it must win.
    sites = site('never_installed')
    liveStatus = 'active'
    const { container } = render(<InstallBanner siteId="s1" />)
    expect(container.firstChild).toBeNull()
  })

  it('falls back to the list for the first frame, before the poll answers', () => {
    sites = site('never_installed')
    liveStatus = undefined
    render(<InstallBanner siteId="s1" />)
    expect(screen.getByText('Waiting for the first event')).toBeTruthy()
  })

  it('still says nothing when neither source knows', () => {
    // An unknown status is not a licence to guess. Absence of a banner is the
    // good state, and it is also the honest one here.
    sites = []
    liveStatus = undefined
    const { container } = render(<InstallBanner siteId="s1" />)
    expect(container.firstChild).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// The install check from the banner (option A, 02-12-2026), behind the beta
// banner-install-check: the same four steps as Settings, under the banner's row.
// ---------------------------------------------------------------------------
describe('InstallBanner with the install check (beta)', () => {
  const NOW = new Date().toISOString()
  const failedMissing: InstallCheckState = {
    status: 'done', finished_at: NOW, passed: false,
    steps: [
      { key: 'page', state: 'pass', status: 200, ms: 1200 },
      { key: 'tag', state: 'fail', cause: 'missing' },
      { key: 'script', state: 'skipped' },
      { key: 'visit', state: 'skipped' },
    ],
  }
  const passed: InstallCheckState = {
    status: 'done', finished_at: NOW, passed: true,
    steps: [
      { key: 'page', state: 'pass', status: 200, ms: 1200 },
      { key: 'tag', state: 'pass' },
      { key: 'script', state: 'pass' },
      { key: 'visit', state: 'pass' },
    ],
  }
  const mount = () => render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <InstallBanner siteId="s1" />
    </SWRConfig>,
  )
  const actions = () => [...document.querySelectorAll('.shrink-0.items-center a, .shrink-0.items-center button')].map((e) => e.textContent)

  beforeEach(() => { beta.on = true })

  it('offers the check first on a site that went quiet, in place of "Check the snippet"', async () => {
    sites = site('stalled')
    mount()
    expect(screen.getByText('No recent events')).toBeTruthy()
    expect(actions()).toEqual(['Check installation', 'Troubleshooting guide'])
    expect(screen.queryByText('Check the snippet →')).toBeNull()
    // Nothing is checked, and no steps show, until it is asked for.
    expect(document.querySelector('[data-install-check]')).toBeNull()
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('s1'))
    expect(api.start).not.toHaveBeenCalled()
  })

  it('keeps "Set up →" first before the first event, with the check second', () => {
    mount()
    expect(screen.getByText('Waiting for the first event')).toBeTruthy()
    expect(actions()).toEqual(['Set up →', 'Check installation'])
  })

  it('runs the check and shows its four steps under the banner at once', async () => {
    sites = site('stalled')
    let answer!: (st: InstallCheckState) => void
    api.start.mockReturnValue(new Promise<InstallCheckState>((res) => { answer = res }))
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Check installation' }))
    expect(api.start).toHaveBeenCalledWith('s1')
    // Before the server has answered: the running steps, and a button that cannot be pressed twice.
    expect(screen.getByText('Opening example.com in a test browser. This takes about 20 seconds.')).toBeTruthy()
    expect(screen.getAllByText('Checking…')).toHaveLength(5) // four steps and the button
    expect(screen.getByRole('button', { name: 'Checking…' })).toHaveProperty('disabled', true)
    expect(document.querySelectorAll('[data-install-check-step]')).toHaveLength(4)
    await act(async () => { answer({ status: 'running', started_at: NOW }) })
  })

  it('sends a missing script to Settings, on this site, and offers to check again', async () => {
    sites = site('stalled')
    api.start.mockResolvedValue(failedMissing)
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Check installation' }))
    const link = await screen.findByRole('link', { name: 'Add the script →' })
    expect(link.getAttribute('href')).toBe('/settings/site/general')
    sessionStorage.removeItem('pulse_active_site')
    fireEvent.click(link)
    expect(sessionStorage.getItem('pulse_active_site')).toBe('s1')
    expect(screen.getByText("Checked just now. Test visits aren't counted.")).toBeTruthy()
    expect(document.querySelector('[data-install-check-step="tag"]')?.getAttribute('data-tone')).toBe('fail')
    expect(screen.getByRole('button', { name: 'Check again' })).toBeTruthy()
    expect(screen.queryByText(/below/)).toBeNull()
  })

  it('says a pass keeps the banner until real visits arrive', async () => {
    sites = site('stalled')
    api.start.mockResolvedValue(passed)
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Check installation' }))
    expect(await screen.findByText("Checked just now. The script works, so new visits show here as they arrive. Test visits aren't counted.")).toBeTruthy()
    expect(screen.getByText('No recent events')).toBeTruthy()
    expect(document.querySelectorAll('[data-tone="pass"]')).toHaveLength(4)
  })

  it('shows a check already running (started on Settings) and keeps its steps once it ends', async () => {
    sites = site('stalled')
    api.get.mockResolvedValueOnce({ status: 'running', started_at: NOW }).mockResolvedValue(failedMissing)
    mount()
    expect(await screen.findByText('Opening example.com in a test browser. This takes about 20 seconds.')).toBeTruthy()
    // The 2 s poll brings the result; the steps stay where they are.
    expect(await screen.findByRole('link', { name: 'Add the script →' }, { timeout: 4000 })).toBeTruthy()
    expect(document.querySelector('[data-install-check]')).not.toBeNull()
  })

  it('gives someone who cannot edit the site the banner as it was, and asks nothing', async () => {
    canEdit = false
    sites = site('stalled')
    mount()
    expect(actions()).toEqual(['Troubleshooting guide'])
    await act(async () => {})
    expect(api.get).not.toHaveBeenCalled()
  })

  // R294: a site starts at most 30 checks an hour. Past it a start is refused with the time to wait: a wait, never a
  // failure.
  it('past the limit keeps the latest check, holds "Check again" and says when it can run again', async () => {
    sites = site('stalled')
    api.get.mockResolvedValue(failedMissing)
    api.start.mockRejectedValue(new InstallCheckLimitError(600))
    const failure = vi.spyOn(toast, 'error')
    try {
      mount()
      await waitFor(() => expect(api.get).toHaveBeenCalledWith('s1'))
      fireEvent.click(screen.getByRole('button', { name: 'Check installation' }))
      expect(await screen.findByText('You can check again in 10 minutes.')).toBeTruthy()
      expect(screen.getByRole('button', { name: 'Check again' })).toHaveProperty('disabled', true)
      // The latest check is still the one shown under the banner.
      expect(document.querySelector('[data-install-check-step="tag"]')?.getAttribute('data-tone')).toBe('fail')
      expect(failure).not.toHaveBeenCalled()
    } finally {
      failure.mockRestore()
    }
  })

  it("keeps today's answer to a 429 that is not the limit: the failure is said and the action stays free", async () => {
    sites = site('stalled')
    api.start.mockRejectedValue(new ApiError('Too many requests', 429, { error: 'rate_limited' }))
    const failure = vi.spyOn(toast, 'error')
    try {
      mount()
      fireEvent.click(screen.getByRole('button', { name: 'Check installation' }))
      await waitFor(() => expect(failure).toHaveBeenCalledWith("Couldn't start the check. Try again."))
      expect(screen.queryByText(/You can check again/)).toBeNull()
      expect(screen.getByRole('button', { name: 'Check installation' })).toHaveProperty('disabled', false)
    } finally {
      failure.mockRestore()
    }
  })

  it('with the beta off, is the banner as it was and asks nothing', async () => {
    beta.on = false
    sites = site('stalled')
    mount()
    expect(actions()).toEqual(['Check the snippet →', 'Troubleshooting guide'])
    await act(async () => {})
    expect(api.get).not.toHaveBeenCalled()
  })
})
