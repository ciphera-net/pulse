import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import type { SiteConnection } from '@/lib/api/site-connections'

/**
 * Settings → General with the Connections section (option O2, R225): where the section sits (directly under Tracking
 * script, before What the script counts), that the page waits for the list as it waits for the beta so the section
 * never comes under a page already drawn, that a slow list stops holding the page after CONNECTIONS_WAIT_MS, and that a
 * person without integrations.manage is asked nothing. The section's own states are in ConnectionsSection.test.tsx.
 * Every request is a stand-in: nothing here reaches a network.
 */

const h = vi.hoisted(() => ({
  siteId: '0a000000-0000-4000-8000-000000000001',
  canManage: true,
  list: vi.fn(),
}))

vi.mock('@/lib/api/site-connections', () => ({
  listSiteConnections: (...a: unknown[]) => h.list(...a),
  revokeSiteConnection: vi.fn(),
}))
vi.mock('@/lib/swr/dashboard', () => ({
  useSite: () => ({
    data: {
      id: h.siteId,
      name: 'Status',
      domain: 'status.ciphera.net',
      timezone: 'Europe/Brussels',
      script_features: {},
      show_referrer_domains: false,
    },
    error: undefined,
    isValidating: false,
    mutate: vi.fn(),
  }),
  useInstallStatus: () => ({ data: undefined, mutate: vi.fn() }),
}))
vi.mock('@/lib/auth/permissions', () => ({ useCan: (perm: string) => (perm === 'integrations.manage' ? h.canManage : true) }))
// Without the setup flow's beta: no Address row, so the page waits for nothing but the site and the list.
vi.mock('@/lib/features', () => ({ useSettledFeature: () => false }))
vi.mock('@/lib/swr/sites', () => ({ useSitesCache: () => ({ addSite: vi.fn() }) }))
vi.mock('@/lib/api/sites', () => ({ updateSite: vi.fn(), getSiteFresh: vi.fn() }))
vi.mock('@/lib/api/site-address', () => ({ lookupSiteAddress: vi.fn(), changeSiteAddress: vi.fn() }))
vi.mock('@/lib/hooks/useDisplayZone', () => ({ useDisplayZone: (timezone?: string | null) => ({ zone: timezone ?? 'UTC' }) }))
vi.mock('@ciphera-net/facet-hold', async () => (await import('@/lib/hold/__tests__/facetHoldStandIn')).facetHoldStandIn())
// The save bar portals into a slot the settings shell owns and renders nothing without one.
vi.mock('@/components/settings/shell-slots', () => ({ useSaveSlot: () => document.body, useHeaderSlot: () => null }))
vi.mock('@ciphera-net/facet', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@ciphera-net/facet')>()),
  Select: () => <div data-testid="timezone" />,
  toast: { success: vi.fn(), error: vi.fn() },
}))
// The script section stands in as its bare section, so the page's order can be read.
vi.mock('../TrackingScriptSection', () => ({ TrackingScriptSection: () => <section data-kit-section="Tracking script" /> }))
vi.mock('../KeptOutSection', () => ({ KeptOutSection: () => null }))
vi.mock('@/components/sites/DeleteSiteModal', () => ({ default: () => null }))
vi.mock('@/components/settings/unified/ResetDataModal', () => ({ default: () => null }))

import GeneralPage from '../GeneralPage'
import { CONNECTIONS_WAIT_MS } from '../ConnectionsSection'
import { resetDeferred } from '@/lib/hold/__tests__/facetHoldStandIn'

const SITE = h.siteId

const CONNECTED: SiteConnection = {
  id: 'c-new',
  platform: 'wordpress',
  host: 'status.ciphera.net',
  created_at: '2026-12-08T09:41:00Z',
  last_used_at: null,
  plugin_version: '1.5.0',
}

/** The page's sections, in order, by their headings. */
const sections = () => [...document.querySelectorAll('[data-kit] > [data-kit-section]')].map((s) => s.getAttribute('data-kit-section'))

/** A list read that answers when the test says so. */
function heldList() {
  let answer: (list: SiteConnection[]) => void = () => {}
  h.list.mockImplementationOnce(
    () =>
      new Promise<SiteConnection[]>((resolve) => {
        answer = resolve
      }),
  )
  return (list: SiteConnection[]) => answer(list)
}

beforeEach(() => {
  // The day the connection was made is written without its year only while that year lasts: read on 1 January 2027 it
  // said "8 Dec 2026", and this file failed. So the clock stands in December. Only the clock: findBy needs real timers.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T10:00:00Z') })
  resetDeferred()
  h.canManage = true
  h.list.mockReset()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('Settings → General, the Connections section', () => {
  it('waits in its loading state for the list, then draws Connections directly under Tracking script', async () => {
    const answer = heldList()
    render(<GeneralPage siteId={SITE} />)
    expect(screen.getByRole('status', { name: 'Loading' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'What the script counts' })).toBeNull()
    expect(h.list).toHaveBeenCalledWith(SITE)

    await act(async () => answer([CONNECTED]))
    expect(await screen.findByRole('heading', { name: 'Connections' })).toBeTruthy()
    expect(sections().slice(0, 4)).toEqual(['Name and timezone', 'Tracking script', 'Connections', 'What the script counts'])
    expect(screen.getByRole('button', { name: 'Disconnect the WordPress plugin connected on 8 Dec' })).toBeTruthy()
  })

  it('has no Connections section while the site has no live connection', async () => {
    const answer = heldList()
    render(<GeneralPage siteId={SITE} />)
    await act(async () => answer([]))
    expect(await screen.findByRole('heading', { name: 'What the script counts' })).toBeTruthy()
    expect(sections().slice(0, 3)).toEqual(['Name and timezone', 'Tracking script', 'What the script counts'])
    expect(screen.queryByRole('heading', { name: 'Connections' })).toBeNull()
  })

  it('draws at once for a person who may not manage integrations, asks nothing and shows no section', () => {
    h.canManage = false
    render(<GeneralPage siteId={SITE} />)
    expect(screen.queryByRole('status', { name: 'Loading' })).toBeNull()
    expect(sections().slice(0, 3)).toEqual(['Name and timezone', 'Tracking script', 'What the script counts'])
    expect(h.list).not.toHaveBeenCalled()
  })

  it('stops waiting for a slow list after CONNECTIONS_WAIT_MS, and the section comes when the list answers', async () => {
    vi.useFakeTimers()
    const answer = heldList()
    render(<GeneralPage siteId={SITE} />)
    act(() => vi.advanceTimersByTime(CONNECTIONS_WAIT_MS - 1))
    expect(screen.getByRole('status', { name: 'Loading' })).toBeTruthy()
    act(() => vi.advanceTimersByTime(1))
    expect(screen.queryByRole('status', { name: 'Loading' })).toBeNull()
    expect(sections().slice(0, 3)).toEqual(['Name and timezone', 'Tracking script', 'What the script counts'])

    await act(async () => answer([CONNECTED]))
    expect(sections().slice(0, 4)).toEqual(['Name and timezone', 'Tracking script', 'Connections', 'What the script counts'])
  })
})
