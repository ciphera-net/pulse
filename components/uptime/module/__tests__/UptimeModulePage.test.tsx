import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { MonitorStatus, UptimeMonitor } from '@/lib/api/uptime'
import type { Site } from '@/lib/api/sites'

// The Uptime module's page (beta uptime-module). What this pins:
//   - the page shows the check the address names (?check=), and the first check when it names none;
//   - R34: the actions line on top of the tiles gives every member the check's address, how often and from where, and
//     Edit check, Pause and Delete only to one who may manage uptime; a paused check offers Resume;
//   - Add check is offered only to one who may manage uptime;
//   - a heartbeat's line says the call it waits for, how often and how late it may be, never "from Geneva" (it comes to
//     Pulse), and never its address (the address holds its secret: it is in the check's popup).
// The blocks under the tiles are stood in for: their figures are model.test.ts's, their looks the lab's.

const asked = { value: new URLSearchParams() }
vi.mock('next/navigation', () => ({ useSearchParams: () => asked.value }))
vi.mock('swr', async (orig) => ({ ...(await orig<typeof import('swr')>()), useSWRConfig: () => ({ mutate: vi.fn() }) }))

const monitors = { value: [] as MonitorStatus[] }
vi.mock('@/lib/swr/dashboard', () => ({
  useUptimeStatus: () => ({ data: { monitors: monitors.value, overall_uptime: 100, status: 'operational', total_monitors: monitors.value.length, utc_days_before: null }, error: undefined, mutate: vi.fn() }),
  useUptimeIncidents: () => ({ data: { incidents: [], start_date: '', end_date: '' }, error: undefined, mutate: vi.fn() }),
  useSubscription: () => ({ data: { plan_id: 'business' } }),
}))
vi.mock('@/components/uptime/module/reads', () => ({
  useCheckHours: () => ({ data: undefined }),
  useCheckChecks: () => ({ data: [] }),
  useChecksBetween: () => ({ data: undefined }),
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

beforeEach(() => {
  asked.value = new URLSearchParams()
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
