import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { MonitorStatus, UptimeDomainFacts, UptimeMaintenanceWindow, UptimeMonitor, UptimeResponseTimesResponse } from '@/lib/api/uptime'
import type { Site } from '@/lib/api/sites'
import { formatSiteTime } from '@/lib/utils/siteTime'

// The Uptime module's page (beta uptime-module). What this pins:
//   - the page shows the check the address names (?check=), and the first check when it names none;
//   - R34: the actions line on top of the tiles gives every member the check's address, how often and from where, and
//     Edit check, Pause and Delete only to one who may manage uptime; a paused check offers Resume;
//   - Add check is offered only to one who may manage uptime;
//   - a save that made a new webhook keeps the popup open as the new check's Edit check with the webhook's secret shown
//     (ruling R52), and its next Save closes it; a save that made none closes the popup as before;
//   - a heartbeat's line says the call it waits for, how often and how late it may be, never "from Geneva" (it comes to
//     Pulse), and never its address (the address holds its secret: it is in the check's popup);
//   - planned work (phase 5): Plan maintenance only to one who may manage uptime; work going on for the picked check
//     takes its status line (Paused still says Paused); a day of planned work says so in its tile's label; the check's
//     windows are on the Maintenance tab, and a coming one opens its popup for one who may change it;
//   - a domain's expiry (phase 3): its line says the domain, once a day and when it warns (R38), then ONE card (R32) and
//     no tiles, blocks or date picker; the top bar says where the domain stands; before the first read the card says
//     Pulse is reading it (R37);
//   - the places (phase 4, R40): the line says how many places, and the Places list draws each named place from its
//     own checks, a dash where a place made none in the range.
// The blocks under the tiles are stood in for: their figures are model.test.ts's, their looks the lab's.

const asked = { value: new URLSearchParams() }
vi.mock('next/navigation', () => ({ useSearchParams: () => asked.value }))
vi.mock('swr', async (orig) => ({ ...(await orig<typeof import('swr')>()), useSWRConfig: () => ({ mutate: vi.fn() }) }))

const monitors = { value: [] as MonitorStatus[] }
const NO_INCIDENTS = { data: { incidents: [], start_date: '', end_date: '' }, error: undefined }
const incidentsRead = { value: NO_INCIDENTS as { data: unknown; error: unknown } }
vi.mock('@/lib/swr/dashboard', () => ({
  useUptimeStatus: () => ({ data: { monitors: monitors.value, overall_uptime: 100, status: 'operational', total_monitors: monitors.value.length, utc_days_before: null }, error: undefined, mutate: vi.fn() }),
  useUptimeIncidents: () => ({ ...incidentsRead.value, mutate: vi.fn() }),
  useSubscription: () => ({ data: { plan_id: 'business' } }),
}))
const windows = { value: [] as UptimeMaintenanceWindow[] }
// Whether the scope may read the planned work at all (a share link has no route for it: the read is never made).
const maintenanceAvailable = { value: true }
// Whether the status page's settings were asked (only while its popup is open).
const statusPageAsked = vi.fn()
// A domain check's registration: undefined while it loads, null before the first read.
const domainFacts = { value: null as UptimeDomainFacts | null | undefined }
const domainAsked = vi.fn()
// The range by the hour, with each place's summary (phase 4); undefined while it loads.
const hoursRead = { value: undefined as UptimeResponseTimesResponse | undefined }
vi.mock('@/components/uptime/module/reads', () => ({
  useCheckDomain: (_site: string, id: string | undefined) => {
    domainAsked(id)
    return { data: id ? domainFacts.value : undefined, error: undefined, mutate: vi.fn() }
  },
  useCheckHours: () => ({ data: hoursRead.value }),
  useCheckChecks: () => ({ data: [] }),
  useChecksBetween: () => ({ data: undefined }),
  useUptimeMaintenance: () => (maintenanceAvailable.value
    ? { data: { windows: windows.value, timezone: 'Europe/Brussels' }, error: undefined, mutate: vi.fn(), available: true }
    : { data: undefined, error: undefined, mutate: vi.fn(), available: false }),
  useUptimeStatusPage: (_site: string, enabled: boolean) => {
    statusPageAsked(enabled)
    return { data: undefined, error: undefined, mutate: vi.fn() }
  },
}))
// The add check popup's saves and its alerts' read (the real module otherwise), so no test here reaches the network.
const created = vi.fn()
const updated = vi.fn()
const alertsRead = vi.fn()
const alertsSaved = vi.fn()
vi.mock('@/lib/api/uptime', async (orig) => ({
  ...(await orig<typeof import('@/lib/api/uptime')>()),
  createUptimeCheck: (...args: unknown[]) => created(...args),
  updateUptimeCheck: (...args: unknown[]) => updated(...args),
  getUptimeAlerts: (...args: unknown[]) => alertsRead(...args),
  saveUptimeAlerts: (...args: unknown[]) => alertsSaved(...args),
}))
vi.mock('@/components/uptime/module/SlowHeat', () => ({ SlowHeat: () => <div data-testid="heat" /> }))
vi.mock('@/components/uptime/module/Deck', () => ({ Deck: () => <div data-testid="deck" /> }))
vi.mock('@/components/ui/DateRangePicker', () => ({ default: () => <div data-testid="range-picker" /> }))
vi.mock('@/lib/hooks/useDisplayZone', () => ({ useDisplayZone: () => ({ mode: 'site', zone: 'Europe/Brussels', label: '' }) }))
vi.mock('@/lib/hold/useDeferredRemoval', () => ({ useDeferredRemoval: () => vi.fn() }))
vi.mock('@/lib/hold/pending', () => ({ usePendingKeys: () => new Set<string>() }))
vi.mock('@/components/sites/SiteFavicon', () => ({ SiteFavicon: () => <span /> }))

import UptimeModulePage from '../UptimeModulePage'

function monitor(over: Partial<UptimeMonitor>): UptimeMonitor {
  return {
    id: 'm1', site_id: 'site-1', name: 'Home page', url: 'https://example.com/', check_interval_seconds: 300,
    expected_status_code: 200, timeout_seconds: 30, enabled: true, last_checked_at: null, last_status: 'up',
    last_response_time_ms: null, tls_expires_at: null, tls_issuer: null, tls_checked_at: null, created_at: '', updated_at: '',
    kind: 'page', config: {}, places: ['gva'], ...over,
  }
}
const SITE = { id: 'site-1', domain: 'example.com', name: 'Example', timezone: 'Europe/Brussels' } as Site
const PICKER = {} as React.ComponentProps<typeof UptimeModulePage>['picker']
const page = (canManage: boolean) => render(<UptimeModulePage site={SITE} range={{ start: '2026-12-01', end: '2026-12-07' }} apiPeriod={undefined} picker={PICKER} canManage={canManage} />)

const TZ = 'Europe/Brussels'
const HOUR = 3_600_000
const iso = (ms: number) => new Date(ms).toISOString()
function win(over: Partial<UptimeMaintenanceWindow>): UptimeMaintenanceWindow {
  return {
    id: 'w1', site_id: 'site-1', name: 'Server move', starts_at: iso(Date.now() + 48 * HOUR), ends_at: iso(Date.now() + 49 * HOUR),
    repeats: 'once', monitor_ids: ['m1'], notice_on: false, notice_look: 'top', notice_text: '', notice_link: false,
    ended_occurrence: null, ended_early_at: null, created_at: '', updated_at: '',
    now: null, next: null, last: null, occurrences: [], ...over,
  }
}

const NO_ALERTS = { email: 'team', slack: null, discord: null, webhook: null }

beforeEach(() => {
  created.mockReset()
  updated.mockReset()
  alertsRead.mockReset()
  alertsRead.mockResolvedValue(NO_ALERTS)
  alertsSaved.mockReset()
  alertsSaved.mockResolvedValue(NO_ALERTS)
  asked.value = new URLSearchParams()
  statusPageAsked.mockClear()
  incidentsRead.value = NO_INCIDENTS
  windows.value = []
  maintenanceAvailable.value = true
  domainFacts.value = null
  domainAsked.mockClear()
  hoursRead.value = undefined
  monitors.value = [
    { monitor: monitor({}), daily_stats: [], overall_uptime: 100 },
    { monitor: monitor({ id: 'm2', name: 'Checkout', url: 'https://example.com/checkout', check_interval_seconds: 60 }), daily_stats: [], overall_uptime: 100 },
  ]
})

describe('the Uptime module\'s page', () => {
  it('shows the first check when the address names none, and the one it names otherwise', () => {
    const { unmount } = page(false)
    expect(document.querySelector('[data-uptime-page="module"]')?.getAttribute('data-uptime-check')).toBe('m1')
    unmount()
    asked.value = new URLSearchParams('check=m2')
    page(false)
    expect(document.querySelector('[data-uptime-page="module"]')?.getAttribute('data-uptime-check')).toBe('m2')
    expect(screen.getByText('https://example.com/checkout')).toBeTruthy()
    expect(screen.getByText('every minute')).toBeTruthy()
  })

  it('gives every member the line\'s facts, and its actions and Add check only to one who may manage uptime', () => {
    const { unmount } = page(false)
    expect(document.querySelector('[data-uptime-actions="line"]')).toBeTruthy()
    expect(screen.getByText('from Geneva')).toBeTruthy()
    expect(document.querySelector('[data-uptime-action]')).toBeNull()
    expect(document.querySelector('[data-uptime-add]')).toBeNull()
    unmount()
    page(true)
    expect([...document.querySelectorAll('[data-uptime-action]')].map((b) => b.textContent)).toEqual(['Edit check', 'Pause', 'Delete'])
    expect(document.querySelector('[data-uptime-add]')).toBeTruthy()
  })

  it('names a check once in the picker when it is named after its address (R62)', () => {
    monitors.value = [
      { monitor: monitor({ name: 'https://example.com/' }), daily_stats: [], overall_uptime: 100 },
      { monitor: monitor({ id: 'm2', name: 'Checkout', url: 'https://example.com/checkout', check_interval_seconds: 60 }), daily_stats: [], overall_uptime: 100 },
    ]
    page(false)
    fireEvent.click(document.querySelector('[data-uptime-picker]')?.closest('button') as HTMLElement)
    const options = [...document.querySelectorAll('[role="listbox"] [role="option"]')].map((o) => o.textContent)
    expect(options).toEqual(['https://example.com/', 'Checkouthttps://example.com/checkout'])
  })

  it('keeps Add check to its plus on a phone, as its two neighbours keep to their icons (R67)', () => {
    page(true)
    const add = document.querySelector('[data-uptime-add]') as HTMLElement
    expect(add.getAttribute('aria-label')).toBe('Add check')
    const words = add.querySelector('span') as HTMLElement
    expect(words.textContent).toBe('Add check')
    expect(words.className.split(' ')).toEqual(expect.arrayContaining(['hidden', 'sm:inline']))
    const plan = document.querySelector('[data-uptime-plan] span') as HTMLElement
    expect(plan.className.split(' ')).toEqual(expect.arrayContaining(['hidden', 'sm:inline']))
  })

  it('says on the actions line which destinations Pulse switched off, to every member (R47)', () => {
    monitors.value = [{ monitor: monitor({}), daily_stats: [], overall_uptime: 100, alerts_off: ['discord', 'slack'] }]
    page(false)
    expect(document.querySelector('[data-uptime-alerts-off]')?.textContent).toBe('Slack and Discord alerts are off: the last 20 sends failed. Edit the check to turn them on again.')
  })

  it('says a heartbeat waits for a call, every day, up to its lateness, and is checked from nowhere', () => {
    monitors.value = [{ monitor: monitor({ id: 'hb', name: 'Nightly backup', kind: 'heartbeat', url: '', check_interval_seconds: 86400, config: { grace: 900 }, heartbeat_token: '0123456789abcdef0123456789abcdef' }), daily_stats: [], overall_uptime: 100 }]
    page(false)
    const line = document.querySelector('[data-uptime-actions="line"]')?.textContent ?? ''
    expect(line).toContain('a call from your job')
    expect(line).toContain('every day')
    expect(line).toContain('up to 15 minutes late')
    expect(line).not.toContain('Geneva')
    expect(document.body.textContent).not.toContain('checked from')
    expect(document.body.textContent).not.toContain('0123456789abcdef0123456789abcdef')
  })

  it('offers Resume for a paused check, and opens the popup on the check from Edit check', () => {
    monitors.value = [{ monitor: monitor({ enabled: false }), daily_stats: [], overall_uptime: 100 }]
    page(true)
    expect(screen.getByRole('button', { name: 'Resume' })).toBeTruthy()
    expect(document.querySelector('[data-uptime-status="paused"]')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Edit check' }))
    expect(screen.getByRole('heading', { name: 'Edit check' })).toBeTruthy()
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Home page')
  })
})

describe('planned work on the Uptime module\'s page', () => {
  it('offers Plan maintenance only to one who may manage uptime, and opens its popup', () => {
    const { unmount } = page(false)
    expect(document.querySelector('[data-uptime-plan]')).toBeNull()
    unmount()
    page(true)
    fireEvent.click(document.querySelector('[data-uptime-plan]')!)
    expect(screen.getByRole('heading', { name: 'Plan maintenance' })).toBeTruthy()
  })

  it('says the work going on for the picked check where its status stands, and nothing of it for another check', () => {
    const end = Date.now() + HOUR
    windows.value = [win({ now: { start: iso(Date.now() - HOUR), end: iso(end) } })]
    const { unmount } = page(false)
    const line = document.querySelector('[data-uptime-status="maintenance"]')?.textContent ?? ''
    expect(line).toContain('Maintenance')
    expect(line).toContain(`Server move, until ${formatSiteTime(end, TZ)}`)
    unmount()
    asked.value = new URLSearchParams('check=m2')
    page(false)
    expect(document.querySelector('[data-uptime-status="maintenance"]')).toBeNull()
  })

  it('still says Paused for a paused check while work goes on', () => {
    monitors.value = [{ monitor: monitor({ enabled: false }), daily_stats: [], overall_uptime: 100 }]
    windows.value = [win({ now: { start: iso(Date.now() - HOUR), end: iso(Date.now() + HOUR) } })]
    page(false)
    expect(document.querySelector('[data-uptime-status="paused"]')).toBeTruthy()
    expect(document.querySelector('[data-uptime-status="maintenance"]')).toBeNull()
  })

  it('says a day of planned work in its tile\'s label', () => {
    const start = Math.floor((Date.now() - 30 * HOUR) / HOUR) * HOUR
    const span = { start: iso(start), end: iso(start + HOUR) }
    windows.value = [win({ starts_at: span.start, ends_at: span.end, last: span, occurrences: [span] })]
    page(false)
    const labels = [...document.querySelectorAll('[data-uptime-tile]')].map((t) => t.textContent ?? '')
    expect(labels.filter((l) => l.includes(`planned work ${formatSiteTime(start, TZ)} to ${formatSiteTime(start + HOUR, TZ)}`))).toHaveLength(1)
  })

  it('lists the check\'s windows on its Maintenance tab, and opens a coming one in its popup for one who may change it', () => {
    const next = { start: iso(Date.now() + 48 * HOUR), end: iso(Date.now() + 49 * HOUR) }
    windows.value = [win({ next })]
    const { unmount } = page(false)
    fireEvent.click(screen.getByRole('radio', { name: 'Maintenance' }))
    expect(document.querySelector('[data-uptime-row="w1"]')).toBeTruthy()
    expect(document.querySelector('[data-row-open="w1"]')).toBeNull()
    unmount()
    page(true)
    fireEvent.click(screen.getByRole('radio', { name: 'Maintenance' }))
    fireEvent.click(document.querySelector('[data-row-open="w1"]')!)
    expect(screen.getByRole('heading', { name: 'Edit maintenance' })).toBeTruthy()
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Server move')
  })

  it('offers no Maintenance tab where the scope cannot read the planned work, instead of loading it forever', () => {
    // A read that is never made never answers: the tab would show its loading rows for good (found before the
    // release, when the demo had no route for it).
    maintenanceAvailable.value = false
    page(false)
    expect(screen.getByRole('radio', { name: 'Incidents' })).toBeTruthy()
    expect(screen.getByRole('radio', { name: 'Checks' })).toBeTruthy()
    expect(screen.queryByRole('radio', { name: 'Maintenance' })).toBeNull()
  })
})

describe("a domain expiry check's page", () => {
  const expiryCheck = () => monitor({ id: 'dx', name: 'Domain', kind: 'expiry', url: 'example.com', check_interval_seconds: 86400, config: { warn: 30 } })
  const read = (over: Partial<UptimeDomainFacts> = {}): UptimeDomainFacts => ({
    monitor_id: 'dx', domain: 'example.com', read_at: new Date().toISOString(), read_error: null, answered_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 95 * 86_400_000).toISOString(), registered_at: '2014-03-14T10:20:31Z', registrar: 'Gandi SAS',
    registrar_url: 'https://www.gandi.net', name_servers: ['ns1.gandi.net'], transfer_lock: true, dnssec: true, warned_at: null, ...over,
  })

  // MUST FAIL ON: tiles, blocks or a date picker on a domain's page (nothing on it follows the dates); the line saying
  // "every day" or "from Geneva"; the domain's facts not read, or a page check's hours read for it.
  it('draws its line and one card, and no tiles, blocks or date picker', () => {
    monitors.value = [{ monitor: expiryCheck(), daily_stats: [], overall_uptime: 100 }]
    domainFacts.value = read()
    page(true)
    expect(domainAsked).toHaveBeenCalledWith('dx')
    const line = document.querySelector('[data-uptime-actions="line"]')?.textContent ?? ''
    expect(line).toContain('example.com')
    expect(line).toContain('once a day')
    expect(line).toContain('warns 30 days before')
    expect(line).not.toContain('every day')
    expect(line).not.toContain('Geneva')
    expect([...document.querySelectorAll('[data-uptime-action]')].map((b) => b.textContent)).toEqual(['Edit check', 'Pause', 'Delete'])
    expect(document.querySelector('[data-uptime-block="domain-page"]')?.getAttribute('data-domain-stage')).toBe('fine')
    expect(screen.getByText(/^Expires in 9[45] days$/)).toBeTruthy()
    expect(document.querySelector('[data-uptime-block="tiles"]')).toBeNull()
    expect(screen.queryByTestId('heat')).toBeNull()
    expect(screen.queryByTestId('range-picker')).toBeNull()
    expect(document.querySelector('[data-uptime-status="expiry-fine"]')).toBeTruthy()
  })

  it('says Pulse is reading the registry before the first read', () => {
    monitors.value = [{ monitor: expiryCheck(), daily_stats: [], overall_uptime: 100 }]
    page(false)
    expect(screen.getByText('Reading the registry', { selector: 'p' })).toBeTruthy()
    expect(screen.getByText("Pulse is reading example.com's registration. This takes about a minute.")).toBeTruthy()
  })

  it('keeps the date picker and reads no registry for a page check', () => {
    page(false)
    expect(screen.getByTestId('range-picker')).toBeTruthy()
    expect(domainAsked).not.toHaveBeenCalledWith('m1')
    expect(document.querySelector('[data-uptime-block="domain-page"]')).toBeNull()
  })
})

// 08-12-2026 (the loading shapes): a new range keeps no old answer, and the range's incidents mark its days and fill its
// list. Until they answer, the page keeps its loading shapes: never a range drawn with "No incidents in this period."
// for the wait.
describe('the Uptime module\'s page while the range\'s incidents load', () => {
  it('keeps its loading shapes until the incidents answer, then draws the page', () => {
    incidentsRead.value = { data: undefined, error: undefined }
    // A fresh element each time: React skips an identical element, and the page would never re-read its hooks.
    const el = () => <UptimeModulePage site={SITE} range={{ start: '2026-12-01', end: '2026-12-07' }} apiPeriod={undefined} picker={PICKER} canManage={false} />
    const view = render(el())
    expect(screen.queryByText('No incidents in this period.')).toBeNull()
    expect(document.querySelector('.skeleton')).not.toBeNull()
    incidentsRead.value = NO_INCIDENTS
    view.rerender(el())
    expect(screen.getByText('No incidents in this period.')).toBeTruthy()
  })
})

// Phase 6: the public status page is set up from the top bar, by one who may manage uptime, once there is a check to
// show; its settings are read only when its popup opens.
describe("the Uptime module's status page button", () => {
  // MUST FAIL ON: the button offered to a member who may not manage uptime; the settings read before the popup opens;
  // the popup not opening from the button.
  it('is offered to a manager, and its popup reads the settings only once opened', () => {
    page(false)
    expect(document.querySelector('[data-uptime-status-page]')).toBeNull()
  })

  it('opens the popup and asks for the settings', () => {
    page(true)
    const button = document.querySelector('[data-uptime-status-page]') as HTMLButtonElement
    expect(button).toBeTruthy()
    expect(statusPageAsked).not.toHaveBeenCalledWith(true)
    fireEvent.click(button)
    expect(statusPageAsked).toHaveBeenCalledWith(true)
    expect(screen.getByText('Status page', { selector: 'h2' })).toBeTruthy()
  })
})

describe('the places a check runs from (phase 4, owner ruling R40)', () => {
  it('says how many places, and draws each from its own checks, a dash for one with none in the range', () => {
    monitors.value = [{ monitor: monitor({ places: ['gva', 'fra', 'iad'] }), daily_stats: [], overall_uptime: 100 }]
    hoursRead.value = {
      granularity: 'hour', buckets: [], summary: null, start_date: '2026-12-01', end_date: '2026-12-07',
      places: [
        { place: 'gva', checks: 100, up: 99, failed: 1, avg_response_ms: 210 },
        { place: 'iad', checks: 100, up: 100, failed: 0, avg_response_ms: 95 },
      ],
    }
    page(false)
    expect(screen.getAllByText('from 3 places').length).toBeGreaterThan(0)
    const rows = [...document.querySelectorAll('[data-uptime-block="places"] [data-uptime-row]')].map((r) => r.textContent)
    expect(rows).toEqual(expect.arrayContaining([
      expect.stringContaining('Geneva'), expect.stringContaining('Frankfurt'), expect.stringContaining('Virginia'),
    ]))
    const of = (name: string) => rows.find((r) => r?.includes(name)) ?? ''
    expect(of('Geneva')).toContain('99.00%')
    expect(of('Geneva')).toContain('210 ms')
    expect(of('Virginia')).toContain('100%')
    expect(of('Virginia')).toContain('95 ms')
    expect(of('Frankfurt')).not.toMatch(/%|ms/)
  })
})

describe('a new webhook keeps the popup open on its check (owner ruling R52)', () => {
  const HOOK = { on: true, address: 'https://hooks.example.com/pulse', secret: 'pulse_whsec_new', off_reason: null, last_status: null, last_sent_at: null }
  const addCheck = (withWebhook: boolean) => {
    fireEvent.click(screen.getByRole('button', { name: 'Add check' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Status API' } })
    fireEvent.change(screen.getByLabelText('Address'), { target: { value: 'https://example.com/status' } })
    if (withWebhook) {
      fireEvent.click(screen.getByRole('switch', { name: 'Webhook' }))
      fireEvent.change(screen.getByLabelText('Webhook address'), { target: { value: 'https://hooks.example.com/pulse' } })
    }
    fireEvent.click(document.querySelector('[data-form-submit]') as HTMLElement)
  }

  it("turns Add check into the new check's Edit check with the secret shown, and its next Save closes it", async () => {
    const made = monitor({ id: 'm3', name: 'Status API', url: 'https://example.com/status' })
    created.mockResolvedValue(made)
    alertsSaved.mockResolvedValue({ ...NO_ALERTS, webhook: HOOK })
    alertsRead.mockResolvedValue({ ...NO_ALERTS, webhook: HOOK })
    page(true)
    addCheck(true)
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Edit check' })).toBeTruthy())
    await waitFor(() => expect(screen.getByText('pulse_whsec_new')).toBeTruthy())
    expect(alertsRead).toHaveBeenCalledWith('site-1', 'm3')
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Status API')
    updated.mockResolvedValue(made)
    fireEvent.click(document.querySelector('[data-form-submit]') as HTMLElement)
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Edit check' })).toBeNull())
    expect(updated).toHaveBeenCalledWith('site-1', 'm3', expect.objectContaining({ name: 'Status API' }))
    expect(alertsSaved).toHaveBeenCalledTimes(1)
  })

  it('closes the popup after a save that made no new webhook', async () => {
    created.mockResolvedValue(monitor({ id: 'm3', name: 'Status API', url: 'https://example.com/status' }))
    page(true)
    addCheck(false)
    await waitFor(() => expect(created).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Add check' })).toBeNull())
    expect(screen.queryByRole('heading', { name: 'Edit check' })).toBeNull()
    expect(alertsSaved).not.toHaveBeenCalled()
  })
})
