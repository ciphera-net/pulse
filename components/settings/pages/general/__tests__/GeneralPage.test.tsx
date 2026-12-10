import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'

/**
 * Settings → General, the script's switches. The version lock (Subresource Integrity) was removed on 07-11-2026:
 * "What the script counts" offers no switch for it, and a save never writes `sri`. A site that saved the switch
 * before then keeps its stored key, because the page MERGES its keys over the stored object, and nothing reads it.
 */

const useSiteMock = vi.fn()
vi.mock('@/lib/swr/dashboard', () => ({
  useSite: () => useSiteMock(),
  useInstallStatus: () => ({ data: undefined, mutate: vi.fn() }),
}))
vi.mock('@/lib/auth/permissions', () => ({ useCan: () => true }))
vi.mock('@/lib/hold/pending', () => ({ usePendingKeys: () => new Set<string>() }))
// This file is about the page without the setup flow's beta: no Address row (its own file covers the row).
vi.mock('@/lib/features', () => ({ useSettledFeature: () => false }))
vi.mock('@/lib/swr/sites', () => ({ useSitesCache: () => ({ addSite: vi.fn() }) }))

const updateSite = vi.fn()
const changeSiteAddress = vi.fn()
vi.mock('@/lib/api/sites', () => ({ updateSite: (...a: unknown[]) => updateSite(...a), getSiteFresh: vi.fn() }))
vi.mock('@/lib/api/site-address', () => ({ lookupSiteAddress: vi.fn(), changeSiteAddress: (...a: unknown[]) => changeSiteAddress(...a) }))

// The save bar portals into a slot the settings shell owns and renders nothing without one.
vi.mock('@/components/settings/shell-slots', () => ({ useSaveSlot: () => document.body, useHeaderSlot: () => null }))

// The script section, the kept-out section and the two dialogs have their own hooks and tests; this file is about the
// switches and the save.
vi.mock('../TrackingScriptSection', () => ({
  // What the page hands the section, so a test can read it: the address and the site's key.
  TrackingScriptSection: ({ domain, siteKey }: { domain: string; siteKey?: string }) => (
    <div data-testid="tracking-script-section" data-domain={domain} data-site-key={siteKey ?? ''} />
  ),
}))
vi.mock('../KeptOutSection', () => ({ KeptOutSection: () => null }))
// The Connections section reads its own list and has its own tests (ConnectionsSection.test.tsx,
// GeneralPage.connections.test.tsx): here the site has no connection and nothing is asked.
vi.mock('../ConnectionsSection', () => ({
  useSiteConnections: () => ({ list: { status: 'ready', connections: [] }, reload: vi.fn() }),
  useConnectionsSettled: () => true,
  ConnectionsSection: () => null,
}))
vi.mock('@/components/sites/DeleteSiteModal', () => ({ default: () => null }))
vi.mock('@/components/settings/unified/ResetDataModal', () => ({ default: () => null }))

interface ButtonProps {
  children?: ReactNode
  onClick?: () => void
  disabled?: boolean
}
interface ToggleProps {
  checked: boolean
  onChange: () => void
  disabled?: boolean
  'aria-label'?: string
}
interface InputProps {
  id?: string
  value?: string
  onChange?: (e: { target: { value: string } }) => void
}

// Facet stand-ins: real DOM, so the switches and the save bar can be found by role and name.
vi.mock('@ciphera-net/facet', () => ({
  cn: (...a: unknown[]) => a.filter(Boolean).join(' '),
  Button: ({ children, onClick, disabled }: ButtonProps) => (
    <button type="button" onClick={onClick} disabled={disabled}>
      {children}
    </button>
  ),
  Input: ({ id, value, onChange }: InputProps) => <input id={id} value={value} onChange={(e) => onChange?.(e)} />,
  Select: () => <div />,
  Toggle: ({ checked, onChange, disabled, 'aria-label': ariaLabel }: ToggleProps) => (
    <button type="button" role="switch" aria-checked={checked} aria-label={ariaLabel} disabled={disabled} onClick={() => onChange()} />
  ),
  toast: { success: vi.fn(), error: vi.fn() },
}))

import GeneralPage from '../GeneralPage'

function mount(scriptFeatures: Record<string, unknown>, siteKey?: string) {
  useSiteMock.mockReturnValue({
    data: {
      id: 's1',
      name: 'Demo',
      domain: 'example.com',
      site_key: siteKey,
      timezone: 'Europe/Brussels',
      script_features: scriptFeatures,
      show_referrer_domains: false,
    },
    error: undefined,
    isValidating: false,
    mutate: vi.fn(),
  })
  return render(<GeneralPage siteId="s1" />)
}

async function saveAfterTurningOffScrollDepth() {
  fireEvent.click(screen.getByRole('switch', { name: 'Scroll depth' }))
  fireEvent.click(await screen.findByRole('button', { name: /save changes/i }))
  await waitFor(() => expect(updateSite).toHaveBeenCalledTimes(1))
  return updateSite.mock.calls[0][1] as { script_features: Record<string, unknown> }
}

beforeEach(() => {
  updateSite.mockReset()
  updateSite.mockResolvedValue(undefined)
  changeSiteAddress.mockReset()
})

describe('Settings → General without the version lock', () => {
  it('offers no switch to lock the script to a version', () => {
    mount({ sri: true })
    // Non-vacuous: the section's other switches are on screen.
    expect(screen.getByRole('switch', { name: 'Scroll depth' })).toBeTruthy()
    expect(screen.getByRole('switch', { name: 'File downloads' })).toBeTruthy()
    expect(screen.queryByText(/Lock the script/i)).toBeNull()
    expect(screen.queryByText(/Subresource Integrity/i)).toBeNull()
  })

  it('keeps a stored sri key as it was when it saves, and writes none of its own', async () => {
    mount({ sri: true, storage: 'session', scroll: true })
    const sent = await saveAfterTurningOffScrollDepth()
    expect(sent.script_features).toEqual({
      sri: true,
      storage: 'session',
      scroll: false,
      outbound: true,
      downloads: true,
      interactions: false,
      clicks: true,
      copy: true,
      forms: true,
    })
  })

  it('adds no sri key to a site that never had one', async () => {
    mount({})
    const sent = await saveAfterTurningOffScrollDepth()
    expect(Object.keys(sent.script_features)).not.toContain('sri')
    expect(sent.script_features.scroll).toBe(false)
  })
})

// The Do Not Track and Global Privacy Control switches were removed on 05-12-2026 (tracker v1.13.0): every site counts
// those browsers like any other, so the page offers neither switch and its save names neither field.
describe('Settings → General without the privacy-signal switches', () => {
  it('offers no Do Not Track or Global Privacy Control switch', () => {
    mount({})
    // Non-vacuous: the section's other switches are on screen.
    expect(screen.getByRole('switch', { name: 'Outbound links' })).toBeTruthy()
    expect(screen.queryByText(/Do Not Track/i)).toBeNull()
    expect(screen.queryByText(/Global Privacy Control/i)).toBeNull()
  })

  it('saves neither respect_dnt nor respect_gpc', async () => {
    mount({})
    await saveAfterTurningOffScrollDepth()
    const payload = updateSite.mock.calls[0][1] as Record<string, unknown>
    expect(payload.script_features).toBeTruthy()
    expect(Object.keys(payload)).not.toContain('respect_dnt')
    expect(Object.keys(payload)).not.toContain('respect_gpc')
  })
})

// Tracker v1.12.0 (04-12-2026): the script carries the site's own key, so the page hands the section the key of the
// site it shows. Without it the section would print the script without a key for every site.
describe("Settings → General and the site's key", () => {
  it("hands the script section the site's key with its address", () => {
    mount({}, '90a89df27dc1d0fd')
    const section = screen.getByTestId('tracking-script-section')
    expect(section.getAttribute('data-domain')).toBe('example.com')
    expect(section.getAttribute('data-site-key')).toBe('90a89df27dc1d0fd')
  })

  it('hands it no key for a site whose record carries none', () => {
    mount({})
    expect(screen.getByTestId('tracking-script-section').getAttribute('data-site-key')).toBe('')
  })
})

// Without the setup flow's beta the page is today's: no Address row, and a save is the one request it always was.
describe('Settings → General without the setup flow beta', () => {
  it('draws no Address row', () => {
    mount({})
    // Non-vacuous: the rows around it are drawn.
    expect(screen.getByLabelText('Name')).toBeTruthy()
    expect(screen.getByText('Timezone')).toBeTruthy()
    expect(screen.queryByLabelText('Address')).toBeNull()
    expect(screen.queryByText('You can change it until the first visit is counted.')).toBeNull()
  })

  it('saves the page with one request and never changes the address', async () => {
    mount({})
    await saveAfterTurningOffScrollDepth()
    expect(changeSiteAddress).not.toHaveBeenCalled()
  })
})
