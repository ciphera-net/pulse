import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'

// The install step after the 11-09-2026 rebuild. Two things are pinned here
// because both were the trap: (1) Continue goes to the DASHBOARD, not to a
// pricing page — unless the person brought a plan with them from the pricing
// page, in which case checkout is what they came for; (2) there is no
// "Skip for now" any more, because it was a door that was not a door.

const mockPush = vi.fn()
let search = new URLSearchParams()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: vi.fn() }),
  useSearchParams: () => search,
}))

const completeStep = vi.fn()
let site: { id: string; name: string; domain: string } | null = { id: 's1', name: 'walltest.example.com', domain: 'walltest.example.com' }
let pendingPlan: { planId: string; interval: string; limit: number } | null = null
vi.mock('@/lib/setup/context', () => ({
  useSetup: () => ({ site, pendingPlan, completeStep }),
}))

vi.mock('@/lib/swr/sites', () => ({
  useSites: () => ({ sites: [], isLoading: false }),
}))
vi.mock('@/lib/api/sites', () => ({ verifySite: vi.fn().mockResolvedValue(undefined) }))
// The two blocks are stubs that keep the props the page hands them, so the tests
// below can press what the real blocks would press (a copy, a platform pick, the
// first event arriving).
let scriptBlockProps: { onScriptCopy?: () => void; onPlatformPick?: (platform: string) => void } = {}
let installStateProps: { onFirstEvent?: () => void } = {}
vi.mock('@/components/sites/ScriptSetupBlock', () => ({
  default: (props: typeof scriptBlockProps) => {
    scriptBlockProps = props
    return <div data-testid="script-block" />
  },
}))
vi.mock('@/components/setup/InstallStateBlock', () => ({
  default: (props: typeof installStateProps) => {
    installStateProps = props
    return <div data-testid="install-state" />
  },
}))
const trackScriptCopied = vi.fn()
const trackPlatformPicked = vi.fn()
const trackInstallContinued = vi.fn()
vi.mock('@/lib/welcomeAnalytics', () => ({
  trackWelcomeScriptCopied: () => trackScriptCopied(),
  trackWelcomePlatformPicked: (platform: string) => trackPlatformPicked(platform),
  trackWelcomeInstallContinued: (installed: boolean) => trackInstallContinued(installed),
}))
vi.mock('@/components/sites/SiteFavicon', () => ({ SiteFavicon: () => <span data-testid="favicon" /> }))
// The new setup flow (beta `setup-flow`) is its own component with its own tests (components/setup-flow); here only
// the switch between it and today's step is pinned.
let flowOn: 'loading' | 'on' | 'off' = 'off'
vi.mock('@/components/setup-flow/SetupFlowPage', () => ({
  useSetupFlowOn: () => flowOn,
  SetupFlowPage: () => <div data-testid="setup-flow" />,
}))
vi.mock('@ciphera-net/facet', async () => ({
  // EmptyState draws with Facet's own button classes and cn; anything stubbed below wins.
  ...(await vi.importActual<typeof import('@ciphera-net/facet')>('@ciphera-net/facet').then((f) => ({ buttonVariants: f.buttonVariants, cn: f.cn }))),
  Button: ({ children, ...props }: any) => <button {...props}>{children}</button>,
  Spinner: (props: any) => <div data-testid="spinner" {...props} />,
}))

import SetupInstallPage from '../page'
import { SETUP_COPY } from '@/lib/setup/copy'

beforeEach(() => {
  mockPush.mockClear()
  completeStep.mockClear()
  trackScriptCopied.mockClear()
  trackPlatformPicked.mockClear()
  trackInstallContinued.mockClear()
  scriptBlockProps = {}
  installStateProps = {}
  search = new URLSearchParams()
  site = { id: 's1', name: 'walltest.example.com', domain: 'walltest.example.com' }
  pendingPlan = null
  flowOn = 'off'
})

describe('SetupInstallPage with the beta setup-flow', () => {
  it('draws the new flow, and nothing of today\'s step, when the flow is on', () => {
    flowOn = 'on'
    render(<SetupInstallPage />)
    expect(screen.getByTestId('setup-flow')).toBeTruthy()
    expect(screen.queryByTestId('script-block')).toBeNull()
    expect(screen.queryByRole('button', { name: SETUP_COPY.installContinue })).toBeNull()
  })
  it('draws nothing while the flag or the site is not known yet (the layout shows its loading screen)', () => {
    flowOn = 'loading'
    const { container } = render(<SetupInstallPage />)
    expect(container.textContent).toBe('')
  })
  it('draws today\'s step when the flow is off', () => {
    render(<SetupInstallPage />)
    expect(screen.queryByTestId('setup-flow')).toBeNull()
    expect(screen.getByTestId('script-block')).toBeTruthy()
  })
})

describe('SetupInstallPage', () => {
  it('reads its heading and line from the one copy file, and shows the site as a chip', () => {
    render(<SetupInstallPage />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(SETUP_COPY.install.heading)
    expect(screen.getByText(SETUP_COPY.install.dek)).toBeTruthy()
    expect(screen.getByTestId('site-chip').textContent).toContain('walltest.example.com')
  })

  // 🔴 THE FIX. Step 4 used to be a pricing page; two of two external signups
  // reached it and left. Continue now goes to done.
  it('Continue goes to /setup/done, never to the plan step, for a normal signup', () => {
    render(<SetupInstallPage />)
    fireEvent.click(screen.getByRole('button', { name: SETUP_COPY.installContinue }))
    expect(completeStep).toHaveBeenCalledWith('install')
    expect(mockPush).toHaveBeenCalledWith('/setup/done')
    expect(mockPush).not.toHaveBeenCalledWith(expect.stringContaining('/setup/plan'))
  })

  // 🔑 THE ONE EXCEPTION: intent the person brought with them. Somebody who
  // picked a plan on the pricing page carries it through the wizard, and for
  // them checkout is what they came for — cutting this edge would land a buyer
  // on /setup/done and never ask them to pay.
  it('Continue goes to checkout, keeping the chosen plan, when a plan was brought from the pricing page', () => {
    pendingPlan = { planId: 'business', interval: 'year', limit: 100000 }
    search = new URLSearchParams('plan=business&interval=year&limit=100000')
    render(<SetupInstallPage />)
    fireEvent.click(screen.getByRole('button', { name: SETUP_COPY.installContinueToCheckout }))
    expect(mockPush).toHaveBeenCalledWith('/setup/plan?plan=business&interval=year&limit=100000')
  })

  it('has NO "Skip for now" — leaving is free because Continue leads to the dashboard', () => {
    render(<SetupInstallPage />)
    expect(screen.queryByText(/skip for now/i)).toBeNull()
  })

  it('still explains itself when no site is attached, and offers the way back', () => {
    site = null
    render(<SetupInstallPage />)
    expect(screen.getByText(/no site is attached/i)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Back to site setup' }))
    expect(mockPush).toHaveBeenCalledWith('/setup/site')
  })

  // What people do on this screen was not counted until 02-12-2026: the funnel
  // saw who reached the step and who reached "done", and nothing in between.
  describe('counts what happens on the step', () => {
    it('counts a copy of the script and a platform pick', () => {
      render(<SetupInstallPage />)
      scriptBlockProps.onScriptCopy?.()
      scriptBlockProps.onPlatformPick?.('wordpress')
      expect(trackScriptCopied).toHaveBeenCalledTimes(1)
      expect(trackPlatformPicked).toHaveBeenCalledWith('wordpress')
    })

    it('counts Continue as not installed while no event has been seen', () => {
      render(<SetupInstallPage />)
      fireEvent.click(screen.getByRole('button', { name: SETUP_COPY.installContinue }))
      expect(trackInstallContinued).toHaveBeenCalledTimes(1)
      expect(trackInstallContinued).toHaveBeenCalledWith(false)
    })

    it('counts Continue as installed once the install state reported the first event', () => {
      render(<SetupInstallPage />)
      act(() => installStateProps.onFirstEvent?.())
      fireEvent.click(screen.getByRole('button', { name: SETUP_COPY.installContinue }))
      expect(trackInstallContinued).toHaveBeenCalledWith(true)
    })
  })
})
