import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react'

// The Uptime and Performance pages before a site's first event, in a team with the beta monitoring-on-by-default
// (option B, picked 02-12-2026), and the beta's weekly-or-monthly rule for performance checks. The pages render with
// their real children and data hooks; `apiRequest` is replaced (integrationHarness), so what is read and written is
// observed where it leaves the app. The flag and the permission are the two seams mocked.

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/sites/7d1c6f0e-4b86-4a3c-9a0b-0f1e2d3c4b5a/uptime',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}))

const mockUseCan = vi.fn<(permission: string) => boolean>(() => true)
vi.mock('@/lib/auth/permissions', () => ({ useCan: (permission: string) => mockUseCan(permission) }))

// The beta, as /me lists it for the active team: true, false, or null while /me has not answered.
let mockBeta: boolean | null = true
// The setup flow's beta (R156): off unless a case turns it on.
let mockSetupFlow: boolean | null = false
vi.mock('@/lib/features', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/features')>()),
  useFeature: (flag: string) => (flag === 'monitoring-on-by-default' ? mockBeta : flag === 'setup-flow' ? mockSetupFlow : false),
}))

let rec: Recorder
const sent: { endpoint: string; body: unknown }[] = []
vi.mock('@/lib/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  default: (endpoint: string, options?: RequestInit) => {
    if (options?.body) sent.push({ endpoint, body: JSON.parse(String(options.body)) })
    return rec.request(endpoint, options)
  },
}))

// Not under test here: the range picker, glossary glyphs and the instruments drawn once checks exist.
vi.mock('@/components/ui/DateRangePicker', () => ({ default: () => <div data-testid="range-picker" /> }))
vi.mock('@/components/dashboard/MetricInfoTip', () => ({ TermInfoTip: () => null }))
vi.mock('@/components/performance/PerformanceTrend', () => ({ PerformanceTrend: () => null }))
vi.mock('@/components/performance/ScoreGauge', () => ({ default: () => null }))

import UptimeSurface from '../UptimeSurface'
import PerformanceSurface from '../PerformanceSurface'
import { ApiError } from '@/lib/api/client'
import { DEMO, MEMBER, SITE, SITE_ID, DATA_WINDOW, recorder, renderInScope, type Recorder, type Routes } from './integrationHarness'

/** A site of the team that has sent no event yet, with uptime off. */
const NO_EVENT_YET = { ...SITE, uptime_enabled: false, first_event_at: null, last_event_at: null }
const HAS_EVENTS = { ...SITE, uptime_enabled: false, first_event_at: '2026-11-01T10:00:00Z', last_event_at: '2026-12-02T10:00:00Z' }

const UPTIME_TITLE = 'Uptime monitoring turns on by itself'
const UPTIME_LINE =
  'As soon as shop.example sends its first event, Pulse starts checking https://shop.example every 5 minutes and emails you if it goes down.'
const PERF_TITLE = 'Performance checks turn on by themselves'
// The ruled line (02-12-2026), with its email part back since the report emails went out to the beta (03-12-2026).
const PERF_LINE = 'As soon as shop.example sends its first event, Pulse checks its speed every week and emails you each report.'

/** The performance settings the server holds for a site with no row: its default answer. */
const NO_CONFIG = { site_id: SITE_ID, enabled: false, frequency: 'weekly', next_check_at: null }
const NO_CHECKS = { checks: [], attempts: [] }

function routes(overrides: Routes = {}): Routes {
  return {
    '': NO_EVENT_YET,
    // The Uptime page's range waits on its own window (a public page holds its skeleton until the range is known).
    '/data-window': { surfaces: { ...DATA_WINDOW.surfaces, uptime: DATA_WINDOW.surfaces.search } },
    '/uptime/status': { status: 'operational', monitors: [], total_monitors: 0 },
    '/uptime/incidents': { incidents: [] },
    '/performance/config': NO_CONFIG,
    '/performance/latest': NO_CHECKS,
    '/performance/history': { checks: [] },
    '/monitoring-default': { uptime: true, performance: true },
    ...overrides,
  }
}

const readsOf = (route: string) => rec.reads.filter((r) => r.route === route)

/**
 * The Uptime page draws its off state before its status read starts, then its skeleton while that read runs, then the
 * off state again (as it does today): wait for that read before asserting on what the page settled on.
 */
const uptimeSettled = () => waitFor(() => expect(readsOf('/uptime/status').length).toBeGreaterThan(0))

beforeEach(() => {
  mockBeta = true
  mockSetupFlow = false
  mockUseCan.mockReset().mockReturnValue(true)
  sent.length = 0
  sessionStorage.clear()
  // jsdom has no layout, so no scrollIntoView (the Select scrolls its highlighted option into view).
  Element.prototype.scrollIntoView = vi.fn()
  rec = recorder(routes())
})

afterEach(() => {
  cleanup()
})

describe('Uptime before the first event, with the beta', () => {
  it('says monitoring turns on by itself, alone on the page, and offers to install the script', async () => {
    const { container } = renderInScope(<UptimeSurface />, MEMBER)
    await uptimeSettled()
    expect(await screen.findByText(UPTIME_TITLE)).toBeInTheDocument()
    expect(screen.getByText(UPTIME_LINE)).toBeInTheDocument()
    // Today's off state is gone: no "is off", no button that enables it, no faded metric column.
    expect(screen.queryByText('Uptime monitoring is off')).toBeNull()
    expect(screen.queryByRole('button', { name: /Enable uptime monitoring/ })).toBeNull()
    expect(container.querySelector('[aria-hidden="true"].border-r')).toBeNull()
    // No block behind it, and the domain in the line's own font.
    const state = container.querySelector('[data-page-empty-state]') as HTMLElement
    expect(state).not.toBeNull()
    expect(state.closest('.bg-card, .border')).toBeNull()
    expect(state.querySelector('.font-mono')).toBeNull()
    // The one action opens Settings → General for THIS site.
    const install = screen.getByRole('link', { name: 'Install the script' })
    expect(install).toHaveAttribute('href', '/settings/site/general')
    fireEvent.click(install)
    expect(sessionStorage.getItem('pulse_active_site')).toBe(SITE_ID)
    expect(readsOf('/monitoring-default')).toHaveLength(1)
    expect(rec.writes()).toEqual([])
  })

  it('offers no button to a member who cannot edit the site', async () => {
    mockUseCan.mockImplementation((permission) => permission !== 'sites.edit')
    renderInScope(<UptimeSurface />, MEMBER)
    await uptimeSettled()
    expect(await screen.findByText(UPTIME_TITLE)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Install the script' })).toBeNull()
  })

  it('shows neither state while the answer is on its way', async () => {
    rec = recorder(routes({ '/monitoring-default': () => new Promise(() => {}) }))
    renderInScope(<UptimeSurface />, MEMBER)
    await waitFor(() => expect(readsOf('/monitoring-default')).toHaveLength(1))
    await new Promise((r) => setTimeout(r, 400))
    expect(screen.queryByText(UPTIME_TITLE)).toBeNull()
    expect(screen.queryByText('Uptime monitoring is off')).toBeNull()
  })
})

describe('with the setup flow\'s beta, the page is its skeleton with one note (look E1), whose one action opens the site\'s dashboard, which is the setup (R156)', () => {
  /** The note's card, and the one action in it. */
  const note = () => document.querySelector('[data-skeleton-note-card]') as HTMLElement

  it('on Uptime, the note on the availability panel, and nothing is remembered for a settings page that is not opened', async () => {
    mockSetupFlow = true
    renderInScope(<UptimeSurface />, MEMBER)
    await uptimeSettled()
    expect(await screen.findByText(UPTIME_TITLE)).toBeInTheDocument()
    expect(note().querySelector('h3')?.textContent).toBe(UPTIME_TITLE)
    expect(note().querySelector('p')?.textContent).toBe(UPTIME_LINE)
    expect(note().querySelectorAll('a, button')).toHaveLength(1)
    const add = screen.getByRole('link', { name: 'Add the script' })
    expect(add).toHaveAttribute('href', `/sites/${SITE_ID}`)
    expect(screen.queryByRole('link', { name: 'Install the script' })).toBeNull()
    // The page's title stays; the panel, the incidents and the recent checks are the skeleton.
    expect(screen.getByRole('heading', { name: 'Uptime' })).toBeInTheDocument()
    expect(document.querySelector('[data-skeleton-note] [data-uptime-panel-ghost]')).not.toBeNull()
    const ghost = document.querySelector('[data-uptime-empty]') as HTMLElement
    for (const word of ['Availability', 'Response time', 'Checks', 'Incidents', 'Recent checks']) expect(ghost.textContent).toContain(word)
    fireEvent.click(add)
    expect(sessionStorage.getItem('pulse_active_site')).toBeNull()
    expect(rec.writes()).toEqual([])
  })

  it('on Performance, the note on the scores', async () => {
    mockSetupFlow = true
    renderInScope(<PerformanceSurface />, MEMBER)
    expect(await screen.findByText(PERF_TITLE)).toBeInTheDocument()
    expect(note().querySelector('p')?.textContent).toBe(PERF_LINE)
    expect(note().querySelectorAll('a, button')).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'Add the script' })).toHaveAttribute('href', `/sites/${SITE_ID}`)
    expect(document.querySelector('[data-skeleton-note] [data-performance-scores-ghost]')).not.toBeNull()
    const ghost = document.querySelector('[data-performance-empty]') as HTMLElement
    for (const word of ['Category scores', 'Page load timeline', 'Metrics', 'Largest Contentful Paint', 'Performance score trend']) expect(ghost.textContent).toContain(word)
  })

  it('without the button for a member who cannot edit the site', async () => {
    mockSetupFlow = true
    mockUseCan.mockImplementation((permission) => permission !== 'sites.edit')
    renderInScope(<UptimeSurface />, MEMBER)
    await uptimeSettled()
    expect(await screen.findByText(UPTIME_TITLE)).toBeInTheDocument()
    expect(note().querySelectorAll('a, button')).toHaveLength(0)
  })

  it('keeps Settings, General while the beta is not known yet', async () => {
    mockSetupFlow = null
    renderInScope(<UptimeSurface />, MEMBER)
    await uptimeSettled()
    expect(await screen.findByText(UPTIME_TITLE)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Install the script' })).toHaveAttribute('href', '/settings/site/general')
  })
})

describe('Uptime keeps its "is off" state wherever it does not start by itself', () => {
  async function expectTodaysOffState() {
    await uptimeSettled()
    expect(await screen.findByText('Uptime monitoring is off')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Enable uptime monitoring' })).toBeInTheDocument()
    expect(screen.queryByText(UPTIME_TITLE)).toBeNull()
  }

  it('when somebody already decided for this site (the server says it will not start by itself)', async () => {
    rec = recorder(routes({ '/monitoring-default': { uptime: false, performance: true } }))
    renderInScope(<UptimeSurface />, MEMBER)
    await expectTodaysOffState()
  })

  it('for a team without the beta, which asks nothing', async () => {
    mockBeta = false
    renderInScope(<UptimeSurface />, MEMBER)
    await expectTodaysOffState()
    expect(readsOf('/monitoring-default')).toEqual([])
  })

  it('for a site that has sent events, which asks nothing', async () => {
    rec = recorder(routes({ '': HAS_EVENTS }))
    renderInScope(<UptimeSurface />, MEMBER)
    await expectTodaysOffState()
    expect(readsOf('/monitoring-default')).toEqual([])
  })

  it('when the read fails, claiming nothing', async () => {
    rec = recorder(routes({ '/monitoring-default': new ApiError('boom', 500) }))
    renderInScope(<UptimeSurface />, MEMBER)
    await expectTodaysOffState()
  })
})

describe('a public page (the demo) never asks', () => {
  it('makes no monitoring-default read on either page, even with a flag read that says yes', async () => {
    // useFeature answers false on a public page; the mock says yes to prove the hook checks the scope itself.
    const uptime = renderInScope(<UptimeSurface />, DEMO)
    expect(await screen.findByText('No uptime data yet')).toBeInTheDocument()
    uptime.unmount()
    renderInScope(<PerformanceSurface />, DEMO)
    expect(await screen.findByText('No performance checks yet')).toBeInTheDocument()
    expect(readsOf('/monitoring-default')).toEqual([])
    expect(rec.prefixes()).toEqual(new Set(['public']))
    expect(screen.queryByText(PERF_TITLE)).toBeNull()
  })
})

describe('Performance before the first event, with the beta', () => {
  it('says checks turn on by themselves, with no frequency to choose', async () => {
    const { container } = renderInScope(<PerformanceSurface />, MEMBER)
    expect(await screen.findByText(PERF_TITLE)).toBeInTheDocument()
    expect(screen.getByText(PERF_LINE)).toBeInTheDocument()
    expect(screen.queryByText('Performance monitoring is off')).toBeNull()
    expect(screen.queryByText('Check frequency')).toBeNull()
    const state = container.querySelector('[data-page-empty-state]') as HTMLElement
    expect(state.closest('.bg-card, .border')).toBeNull()
    expect(screen.getByRole('link', { name: 'Install the script' })).toHaveAttribute('href', '/settings/site/general')
    expect(rec.writes()).toEqual([])
  })

  it('keeps "is off" where the server says checks will not start by themselves', async () => {
    rec = recorder(routes({ '/monitoring-default': { uptime: true, performance: false } }))
    renderInScope(<PerformanceSurface />, MEMBER)
    expect(await screen.findByText('Performance monitoring is off')).toBeInTheDocument()
    expect(screen.queryByText(PERF_TITLE)).toBeNull()
  })
})

describe('the beta offers weekly or monthly checks only', () => {
  async function optionsOf(trigger: HTMLElement) {
    fireEvent.click(trigger)
    const list = await screen.findByRole('listbox')
    return within(list).getAllByRole('option').map((o) => o.textContent?.trim())
  }

  it('in the off state: Weekly and Monthly, a stored daily starting weekly, and enabling sends weekly', async () => {
    rec = recorder(routes({
      '': HAS_EVENTS,
      '/performance/config': { ...NO_CONFIG, frequency: 'daily', created_at: '2026-10-01T00:00:00Z', updated_at: '2026-10-02T00:00:00Z' },
    }))
    renderInScope(<PerformanceSurface />, MEMBER)
    expect(await screen.findByText('Performance monitoring is off')).toBeInTheDocument()
    const trigger = screen.getByRole('button', { name: /Weekly/ })
    expect(await optionsOf(trigger)).toEqual(['Weekly', 'Monthly'])
    fireEvent.click(screen.getByRole('button', { name: 'Enable performance monitoring' }))
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toEqual({ endpoint: `/sites/${SITE_ID}/performance/config`, body: { enabled: true, frequency: 'weekly' } })
  })

  it('a team without the beta still has Daily (control)', async () => {
    mockBeta = false
    rec = recorder(routes({ '': HAS_EVENTS }))
    renderInScope(<PerformanceSurface />, MEMBER)
    expect(await screen.findByText('Performance monitoring is off')).toBeInTheDocument()
    expect(await optionsOf(screen.getByRole('button', { name: /Weekly/ }))).toEqual(['Daily', 'Weekly', 'Monthly'])
  })

  const ON = (frequency: string) => ({
    ...NO_CONFIG, enabled: true, frequency, next_check_at: '2026-12-09T08:00:00Z',
    created_at: '2026-10-01T00:00:00Z', updated_at: '2026-10-02T00:00:00Z',
  })

  it('while checks run weekly: no Daily in the toolbar', async () => {
    rec = recorder(routes({ '': HAS_EVENTS, '/performance/config': ON('weekly') }))
    renderInScope(<PerformanceSurface />, MEMBER)
    expect(await optionsOf(await screen.findByRole('button', { name: 'Weekly checks' }))).toEqual(['Weekly checks', 'Monthly checks'])
  })

  it('while a site still checks daily: Daily stays listed as its setting, so the select names what runs', async () => {
    rec = recorder(routes({ '': HAS_EVENTS, '/performance/config': ON('daily') }))
    renderInScope(<PerformanceSurface />, MEMBER)
    expect(await optionsOf(await screen.findByRole('button', { name: 'Daily checks' }))).toEqual(['Daily checks', 'Weekly checks', 'Monthly checks'])
  })
})
