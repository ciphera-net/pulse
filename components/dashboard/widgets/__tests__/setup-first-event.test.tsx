import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { MonitoringDefault } from '@/lib/api/monitoring-default'

// The dashboard's Uptime and Performance widgets of a site that has not sent its first event, in a team with the beta
// monitoring-on-by-default (option A, picked 03-12-2026): the pages' own titles, a line that fits a tile, and the pages'
// one action, installing the script. Every other case keeps the set-up tile ("No monitor yet", "Performance checks are
// off"). The site, the beta's answer and the permission are the three seams mocked; no read leaves the test.

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/sites/site-1',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}))

const seams = vi.hoisted(() => ({
  site: vi.fn(),
  starts: vi.fn(),
  can: vi.fn<(permission: string) => boolean>(() => true),
}))
vi.mock('@/lib/swr/dashboard', () => ({
  useSite: (...a: unknown[]) => seams.site(...a),
  useUptimeStatus: () => ({ data: undefined }),
  usePerformanceConfig: () => ({ data: undefined }),
  useGSCStatus: () => ({ data: undefined }),
  useBunnyStatus: () => ({ data: undefined }),
  useFunnels: () => ({ data: undefined }),
}))
vi.mock('@/lib/swr/monitoring-default', () => ({ useStartsAtFirstEvent: (...a: unknown[]) => seams.starts(...a) }))
vi.mock('@/lib/auth/permissions', () => ({ useCan: (permission: string) => seams.can(permission) }))
// The setup flow's beta, as /me lists it for the active team (null while /me has not answered).
const flags = vi.hoisted(() => ({ setupFlow: false as boolean | null }))
vi.mock('@/lib/features', () => ({ useFeature: (flag: string) => (flag === 'setup-flow' ? flags.setupFlow : false) }))

const { SetupAction } = await import('../setup')

const SITE = { id: 'site-1', domain: 'shop.example', first_event_at: null }
const BOTH: MonitoringDefault = { uptime: true, performance: true }
const NEITHER: MonitoringDefault = { uptime: false, performance: false }

function given({ site = SITE as unknown, starts = BOTH as MonitoringDefault | null, canEdit = true } = {}) {
  seams.site.mockReturnValue({ data: site })
  seams.starts.mockReturnValue(starts)
  seams.can.mockImplementation((p) => (p === 'sites.edit' ? canEdit : false))
}

beforeEach(() => {
  seams.site.mockReset()
  seams.starts.mockReset()
  seams.can.mockReset()
  flags.setupFlow = false
  sessionStorage.clear()
})
afterEach(() => cleanup())

describe('the Uptime and Performance widgets before the first event (beta, option A)', () => {
  it('Uptime says it turns on by itself, names the site, and offers the script on the site\'s settings', () => {
    given()
    const { container } = render(<SetupAction id="uptime" siteId="site-1" />)
    expect(screen.getByText('Uptime monitoring turns on by itself')).toBeInTheDocument()
    expect(screen.getByText('It starts as soon as shop.example sends its first event.')).toBeInTheDocument()
    const install = screen.getByRole('link', { name: 'Install the script' })
    expect(install).toHaveAttribute('href', '/settings/site/general')
    fireEvent.click(install)
    expect(sessionStorage.getItem('pulse_active_site')).toBe('site-1')
    expect(screen.queryByText('No monitor yet')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Add a monitor' })).toBeNull()
    expect(container.querySelector('[data-setup-action="uptime"][data-starts-at-first-event]')).not.toBeNull()
    expect(seams.starts).toHaveBeenCalledWith(SITE)
  })

  it('Performance says they turn on by themselves, with the same action', () => {
    given()
    render(<SetupAction id="performance" siteId="site-1" />)
    expect(screen.getByText('Performance checks turn on by themselves')).toBeInTheDocument()
    expect(screen.getByText('They start as soon as shop.example sends its first event.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Install the script' })).toHaveAttribute('href', '/settings/site/general')
    expect(screen.queryByText('Performance checks are off')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Turn on checks' })).toBeNull()
  })

  it('a reader who cannot edit the site gets the words and no button, as on the pages', () => {
    given({ canEdit: false })
    render(<SetupAction id="uptime" siteId="site-1" />)
    expect(screen.getByText('Uptime monitoring turns on by itself')).toBeInTheDocument()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('each tile follows its own feature: a site whose performance does not start keeps its set-up tile', () => {
    given({ starts: { uptime: true, performance: false } })
    render(<><SetupAction id="uptime" siteId="site-1" /><SetupAction id="performance" siteId="site-1" /></>)
    expect(screen.getByText('Uptime monitoring turns on by itself')).toBeInTheDocument()
    expect(screen.getByText('Performance checks are off')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Turn on checks' })).toHaveAttribute('href', '/sites/site-1/performance')
  })
})

describe('with the setup flow\'s beta (R156)', () => {
  it('"Install the script" opens the site\'s dashboard, which is the setup until the first visit, on both widgets', () => {
    flags.setupFlow = true
    given()
    render(<><SetupAction id="uptime" siteId="site-1" /><SetupAction id="performance" siteId="site-1" /></>)
    const links = screen.getAllByRole('link', { name: 'Install the script' })
    expect(links).toHaveLength(2)
    for (const link of links) expect(link).toHaveAttribute('href', '/sites/site-1')
    // The site is in the address: nothing is remembered for a settings page that is not opened.
    fireEvent.click(links[0])
    expect(sessionStorage.getItem('pulse_active_site')).toBeNull()
  })

  it('keeps Settings, General while the beta is not known yet, and still offers no button to a reader', () => {
    flags.setupFlow = null
    given()
    const first = render(<SetupAction id="uptime" siteId="site-1" />)
    expect(screen.getByRole('link', { name: 'Install the script' })).toHaveAttribute('href', '/settings/site/general')
    first.unmount()
    flags.setupFlow = true
    given({ canEdit: false })
    render(<SetupAction id="uptime" siteId="site-1" />)
    expect(screen.queryByRole('link')).toBeNull()
  })
})

describe('everywhere else the set-up tile stays', () => {
  it('outside the beta, or once the site has sent an event, Uptime says "No monitor yet" and links to its page', () => {
    given({ starts: NEITHER, site: { ...SITE, first_event_at: '2026-12-01T10:00:00Z' } })
    render(<SetupAction id="uptime" siteId="site-1" />)
    expect(screen.getByText('No monitor yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Add a monitor' })).toHaveAttribute('href', '/sites/site-1/uptime')
    expect(screen.queryByText('Uptime monitoring turns on by itself')).toBeNull()
  })

  it('while the answer is not known, the tile holds its glass with no words, so it never changes its mind', () => {
    given({ starts: null })
    const { container } = render(<SetupAction id="performance" siteId="site-1" />)
    const tile = container.querySelector('[data-setup-action="performance"]')
    expect(tile).not.toBeNull()
    expect(tile).toHaveAttribute('aria-busy', 'true')
    expect(tile?.textContent).toBe('')
  })

  it('the other widgets never ask: Search Console keeps its tile and reads neither the site nor the beta', () => {
    given()
    render(<SetupAction id="search" siteId="site-1" />)
    expect(screen.getByText('No Search Console yet')).toBeInTheDocument()
    expect(seams.site).not.toHaveBeenCalled()
    expect(seams.starts).not.toHaveBeenCalled()
  })
})
