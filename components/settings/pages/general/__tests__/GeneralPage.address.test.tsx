import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'

/**
 * Settings → General, the Address row (the setup flow's beta; R10: a site's address can be changed until its first
 * visit; the approved drawing R57/R60, the lab's lab/address.tsx). The row edits the page's draft, a look-up runs once
 * the typing stops, the page's own save bar saves it through the address's own route, and the box is off after the
 * first visit and while something is connected. Every request is a stand-in: nothing here reaches a network.
 */

const h = vi.hoisted(() => ({
  site: null as Record<string, unknown> | null,
  install: undefined as Record<string, unknown> | undefined,
  installAsked: [] as (string | undefined)[],
  beta: true as boolean | null,
  canEdit: true,
  calls: [] as string[],
  siteMutate: vi.fn(),
  installMutate: vi.fn(),
  keyMutate: vi.fn(),
  addSite: vi.fn(),
  updateSite: vi.fn(),
  getSiteFresh: vi.fn(),
  lookupSiteAddress: vi.fn(),
  changeSiteAddress: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock('@/lib/swr/dashboard', () => ({
  useSite: () => ({ data: h.site, error: undefined, isValidating: false, mutate: h.siteMutate }),
  useInstallStatus: (siteId: string | undefined) => {
    h.installAsked.push(siteId)
    return { data: siteId ? h.install : undefined, mutate: h.installMutate }
  },
}))
vi.mock('@/lib/auth/permissions', () => ({ useCan: (perm: string) => (perm === 'sites.edit' ? h.canEdit : true) }))
vi.mock('@/lib/hold/pending', () => ({ usePendingKeys: () => new Set<string>() }))
vi.mock('@/lib/features', () => ({ useSettledFeature: () => h.beta }))
vi.mock('@/lib/swr/sites', () => ({ useSitesCache: () => ({ addSite: h.addSite }) }))
vi.mock('swr', async (importOriginal) => ({
  ...(await importOriginal<typeof import('swr')>()),
  useSWRConfig: () => ({ mutate: h.keyMutate }),
}))
vi.mock('@/lib/api/sites', () => ({
  updateSite: (...a: unknown[]) => {
    h.calls.push('fields')
    return h.updateSite(...a)
  },
  getSiteFresh: (...a: unknown[]) => {
    h.calls.push('reread')
    return h.getSiteFresh(...a)
  },
}))
vi.mock('@/lib/api/site-address', () => ({
  lookupSiteAddress: (...a: unknown[]) => {
    h.calls.push('look')
    return h.lookupSiteAddress(...a)
  },
  changeSiteAddress: (...a: unknown[]) => {
    h.calls.push('address')
    return h.changeSiteAddress(...a)
  },
}))

// The save bar portals into a slot the settings shell owns and renders nothing without one.
vi.mock('@/components/settings/shell-slots', () => ({ useSaveSlot: () => document.body, useHeaderSlot: () => null }))
vi.mock('next/link', () => ({
  default: ({ children, href, ...props }: { children?: ReactNode; href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}))
vi.mock('@/components/sites/SiteFavicon', () => ({ SiteFavicon: () => <span data-testid="favicon" /> }))
// Facet for real (the Input's own error line and its own `disabled`), but the timezone menu and the toasts.
vi.mock('@ciphera-net/facet', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@ciphera-net/facet')>()),
  Select: () => <div data-testid="timezone" />,
  toast: { success: vi.fn(), error: (...a: unknown[]) => h.toastError(...a) },
}))
// The other sections have their own hooks and tests.
vi.mock('../TrackingScriptSection', () => ({ TrackingScriptSection: () => null }))
vi.mock('../KeptOutSection', () => ({ KeptOutSection: () => null }))
vi.mock('../ConnectionsSection', () => ({
  useSiteConnections: () => ({ list: { status: 'ready', connections: [] }, reload: vi.fn() }),
  useConnectionsSettled: () => true,
  ConnectionsSection: () => null,
}))
vi.mock('@/components/sites/DeleteSiteModal', () => ({ default: () => null }))
// The beta answer above is every beta's, the GitHub App connection's too: its parts stand in as an edition without
// them, so this page asks GitHub's routes nothing (components/github-connect/__tests__ holds them).
vi.mock('@/components/sites/github-edition', () => ({
  useGitHubSettingsBeta: () => false,
  useGitHubConnectionRow: () => ({ row: null, settled: true, line: null }),
}))
vi.mock('@/components/settings/unified/ResetDataModal', () => ({ default: () => null }))

import GeneralPage from '../GeneralPage'
import { BETA_WAIT_MS, LOOK_AFTER_MS } from '../AddressRow'

const SITE = {
  id: 's1',
  name: 'Ciphera',
  domain: 'ciphera.net',
  site_key: '0123456789abcdef',
  timezone: 'Europe/Brussels',
  script_features: {},
  show_referrer_domains: false,
  first_event_at: null as string | null,
  install_status: 'never_installed',
}
const FIRST_VISIT = '2026-12-04T09:30:00Z'
const LOCKED_CAPTION = 'Locked since the first visit on 4 December 2026. Pulse counts visitors against this address.'
const FREE_CAPTION = 'You can change it until the first visit is counted.'
const KEY_LINE = "A script that carries this site's key keeps working after the change."

const found = (host: string) => ({ change: 'ok', host, look: { status: 'found', name: 'Pulse', platform: { id: 'nextjs', name: 'Next.js' }, final_host: null } })

function mount(over: Partial<typeof SITE> = {}) {
  h.site = { ...SITE, ...over }
  return render(<GeneralPage siteId="s1" />)
}
const box = () => screen.getByLabelText('Address') as HTMLInputElement
const nameBox = () => screen.getByLabelText('Name') as HTMLInputElement
/** The row's caption: the first line of its label column. */
const caption = () => box().closest('[data-kit-row]')?.querySelector('p')?.textContent ?? null
/** The labelled rows of the page, in order: Name, (Address), Timezone. */
const labels = () => Array.from(document.querySelectorAll('[data-kit-row] label')).map((l) => l.textContent)
const type = (text: string) => fireEvent.change(box(), { target: { value: text } })
const unsaved = () => screen.queryByText('Unsaved changes')
/** Presses Save changes and lets the save's requests (stand-ins that answer at once) finish inside act. */
const save = async () => {
  const button = await screen.findByRole('button', { name: /save changes/i })
  await act(async () => {
    fireEvent.click(button)
    await pause(0)
  })
}
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))
/**
 * The bar after a save that did not happen. The bar animates "Unsaved changes" out before "Saved" comes in, so the
 * absence of "Saved" alone proves nothing for a moment; a bar that says Saved has no Save button at all, so the button
 * back and enabled is the proof.
 */
async function stillUnsaved() {
  await waitFor(() => expect(screen.getByRole('button', { name: /save changes/i })).toBeEnabled())
  expect(unsaved()).toBeInTheDocument()
  expect(screen.queryByText('Saved')).toBeNull()
}

beforeEach(() => {
  h.site = null
  h.install = undefined
  h.installAsked = []
  h.beta = true
  h.canEdit = true
  h.calls = []
  for (const f of [h.siteMutate, h.installMutate, h.keyMutate, h.addSite, h.updateSite, h.getSiteFresh, h.lookupSiteAddress, h.changeSiteAddress, h.toastError]) f.mockReset()
  h.siteMutate.mockResolvedValue(undefined)
  h.installMutate.mockResolvedValue(undefined)
  h.updateSite.mockResolvedValue(undefined)
  // A look-up that never answers unless a test says otherwise.
  h.lookupSiteAddress.mockImplementation(() => new Promise(() => {}))
})

describe('the Address row and the setup flow beta', () => {
  it("without the beta: today's page, no Address row, and no read of the install status", () => {
    h.beta = false
    mount()
    expect(labels()).toEqual(['Name', 'Timezone'])
    expect(screen.queryByLabelText('Address')).toBeNull()
    expect(screen.queryByText(FREE_CAPTION)).toBeNull()
    // Non-vacuous: the page asked the hook, never for the site.
    expect(h.installAsked.length).toBeGreaterThan(0)
    expect(h.installAsked.every((id) => id === undefined)).toBe(true)
  })

  it('with the beta: the row stands between Name and Timezone, the address in its box, no button, no save bar', () => {
    mount()
    expect(labels()).toEqual(['Name', 'Address', 'Timezone'])
    expect(box().value).toBe('ciphera.net')
    expect(box().disabled).toBe(false)
    expect(caption()).toBe(FREE_CAPTION)
    expect(box().closest('[data-kit-row]')!.querySelectorAll('button')).toHaveLength(0)
    expect(unsaved()).toBeNull()
    expect(h.installAsked).toContain('s1')
  })

  it('while the betas are not known: the loading state, then the page without the row once the wait is over, held', async () => {
    h.beta = null
    const view = mount()
    // Non-vacuous: the page's own loading state is what stands there, not an empty page.
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
    expect(document.querySelector('[data-kit-row]')).toBeNull()
    await pause(300)
    expect(document.querySelector('[data-kit-row]')).toBeNull()
    await waitFor(() => expect(labels()).toEqual(['Name', 'Timezone']), { timeout: BETA_WAIT_MS + 3000 })
    // An answer after the page is drawn puts no row under it while the page is open.
    h.beta = true
    view.rerender(<GeneralPage siteId="s1" />)
    expect(labels()).toEqual(['Name', 'Timezone'])
  })

  it('an answer within the wait: the page is drawn once, with the row already in it', () => {
    h.beta = null
    const view = mount()
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
    expect(document.querySelector('[data-kit-row]')).toBeNull()
    h.beta = true
    view.rerender(<GeneralPage siteId="s1" />)
    expect(labels()).toEqual(['Name', 'Address', 'Timezone'])
  })
})

describe('typing an address', () => {
  it('looks at it once the typing stops, not at every key, and says what it found', async () => {
    let answer: (v: unknown) => void = () => {}
    h.lookupSiteAddress.mockImplementation(() => new Promise((r) => (answer = r)))
    mount()
    type('pulse.ciphera.ne')
    await pause(LOOK_AFTER_MS / 2)
    type('pulse.ciphera.net')
    expect(h.lookupSiteAddress).not.toHaveBeenCalled()
    expect(await screen.findByText('Looking at pulse.ciphera.net')).toBeInTheDocument()
    expect(h.lookupSiteAddress).toHaveBeenCalledTimes(1)
    expect(h.lookupSiteAddress).toHaveBeenCalledWith('s1', 'pulse.ciphera.net')
    await act(async () => answer(found('pulse.ciphera.net')))
    expect(screen.getByText('pulse.ciphera.net runs on Next.js')).toBeInTheDocument()
    expect(screen.getByText('Found')).toBeInTheDocument()
    expect(screen.getByText('Pulse')).toBeInTheDocument()
    expect(screen.getByText(KEY_LINE)).toBeInTheDocument()
    expect(screen.queryByText('Looking at pulse.ciphera.net')).toBeNull()
    expect(unsaved()).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /save changes/i })).toBeInTheDocument()
  })

  it('text that is not an address yet is not looked at, and the bar offers the save', async () => {
    mount()
    type('pulse')
    await pause(LOOK_AFTER_MS + 300)
    expect(h.lookupSiteAddress).not.toHaveBeenCalled()
    expect(unsaved()).toBeInTheDocument()
  })

  it('an address Pulse could not open can still be the change', async () => {
    h.lookupSiteAddress.mockResolvedValue({ change: 'ok', host: 'shop.new-brand.com', look: { status: 'unreachable' } })
    mount()
    type('shop.new-brand.com')
    expect(await screen.findByText('Pulse could not open shop.new-brand.com. If the site is not live yet, you can still change to it.')).toBeInTheDocument()
    expect(screen.getByText(KEY_LINE)).toBeInTheDocument()
    expect(box().getAttribute('aria-invalid')).toBeNull()
  })

  it.each([
    [{ change: 'taken', host: 'pulse.ciphera.net' }, 'pulse.ciphera.net is already on Pulse in another team.'],
    [{ change: 'yours', host: 'docs.ciphera.net', site_id: 'other' }, 'docs.ciphera.net is already one of your sites.'],
  ])("a refusal from the look-up stands as the box's error line, and Save sends nothing (%s)", async (answer, line) => {
    h.lookupSiteAddress.mockResolvedValue(answer)
    mount()
    type(answer.host)
    expect(await screen.findByText(line)).toBeInTheDocument()
    expect(box().getAttribute('aria-invalid')).toBe('true')
    expect(screen.queryByText(KEY_LINE)).toBeNull()
    await save()
    await stillUnsaved()
    expect(h.updateSite).not.toHaveBeenCalled()
    expect(h.changeSiteAddress).not.toHaveBeenCalled()
  })

  it('a look-up that does not answer says so and holds nothing up: Save sends the address', async () => {
    h.lookupSiteAddress.mockRejectedValue(new TypeError('Failed to fetch'))
    h.changeSiteAddress.mockResolvedValue({ change: 'ok', host: 'pulse.ciphera.net' })
    h.getSiteFresh.mockResolvedValue({ ...SITE, domain: 'pulse.ciphera.net' })
    mount()
    type('pulse.ciphera.net')
    expect(await screen.findByText('Pulse could not look at this address just now.')).toBeInTheDocument()
    await save()
    await waitFor(() => expect(h.changeSiteAddress).toHaveBeenCalledWith('s1', 'pulse.ciphera.net'))
    expect(await screen.findByText('Saved')).toBeInTheDocument()
  })

  it('keeps the focus in the box while its error line comes and goes', async () => {
    h.lookupSiteAddress.mockResolvedValue({ change: 'taken', host: 'pulse.ciphera.net' })
    mount()
    box().focus()
    const before = box()
    type('pulse.ciphera.net')
    await screen.findByText('pulse.ciphera.net is already on Pulse in another team.')
    // Facet keeps one field whatever its error line does (0.25.12): the same box, and it still has the focus.
    expect(box()).toBe(before)
    expect(document.activeElement).toBe(before)
    type('pulse.ciphera.netx')
    expect(screen.queryByText('pulse.ciphera.net is already on Pulse in another team.')).toBeNull()
    expect(box()).toBe(before)
    expect(document.activeElement).toBe(before)
  })

  it('the Name box keeps the focus when its error line goes at the first keystroke', async () => {
    mount()
    fireEvent.change(nameBox(), { target: { value: ' ' } })
    await save()
    expect(await screen.findByText('Give the site a name.')).toBeInTheDocument()
    nameBox().focus()
    const before = nameBox()
    fireEvent.change(nameBox(), { target: { value: 'C' } })
    expect(screen.queryByText('Give the site a name.')).toBeNull()
    expect(nameBox()).toBe(before)
    expect(document.activeElement).toBe(before)
    expect(before.value).toBe('C')
  })
})

describe('saving', () => {
  it('only the address changed: one request through its own route, then the site as the server has it', async () => {
    h.lookupSiteAddress.mockResolvedValue(found('pulse.ciphera.net'))
    h.changeSiteAddress.mockResolvedValue({ change: 'ok', host: 'pulse.ciphera.net' })
    const fresh = { ...SITE, domain: 'pulse.ciphera.net' }
    h.getSiteFresh.mockResolvedValue(fresh)
    mount()
    type('pulse.ciphera.net')
    await screen.findByText('pulse.ciphera.net runs on Next.js')
    await save()
    expect(await screen.findByText('Saved')).toBeInTheDocument()
    expect(h.calls).toEqual(['look', 'address', 'reread'])
    expect(h.changeSiteAddress).toHaveBeenCalledWith('s1', 'pulse.ciphera.net')
    expect(h.updateSite).not.toHaveBeenCalled()
    expect(box().value).toBe('pulse.ciphera.net')
    expect(screen.queryByText('pulse.ciphera.net runs on Next.js')).toBeNull()
    expect(h.siteMutate).toHaveBeenCalledWith(fresh, { revalidate: false })
    expect(h.addSite).toHaveBeenCalledWith(fresh)
    expect(h.installMutate).toHaveBeenCalled()
    expect(h.keyMutate).toHaveBeenCalledWith(['install-check', 's1'])
  })

  it('a site named after its address takes the new one as its name, as the server answers, and no name is written over it', async () => {
    h.changeSiteAddress.mockResolvedValue({ change: 'ok', host: 'pulse.ciphera.net' })
    h.getSiteFresh.mockResolvedValue({ ...SITE, name: 'pulse.ciphera.net', domain: 'pulse.ciphera.net' })
    mount({ name: 'ciphera.net' })
    type('pulse.ciphera.net')
    await save()
    expect(await screen.findByText('Saved')).toBeInTheDocument()
    expect(nameBox().value).toBe('pulse.ciphera.net')
    expect(h.updateSite).not.toHaveBeenCalled()
  })

  it("with another field changed too: the page's fields first, then the address", async () => {
    h.changeSiteAddress.mockResolvedValue({ change: 'ok', host: 'pulse.ciphera.net' })
    h.getSiteFresh.mockResolvedValue({ ...SITE, name: 'Ciphera Labs', domain: 'pulse.ciphera.net' })
    mount()
    fireEvent.change(nameBox(), { target: { value: 'Ciphera Labs' } })
    type('pulse.ciphera.net')
    await save()
    expect(await screen.findByText('Saved')).toBeInTheDocument()
    expect(h.calls.filter((c) => c !== 'look')).toEqual(['fields', 'address', 'reread'])
    const sent = h.updateSite.mock.calls[0][1] as Record<string, unknown>
    expect(sent.name).toBe('Ciphera Labs')
    expect(Object.keys(sent)).not.toContain('domain')
    expect(nameBox().value).toBe('Ciphera Labs')
    expect(box().value).toBe('pulse.ciphera.net')
  })

  it('a refusal at Save stands as the error line, the bar stays on Unsaved changes, and the same text is not sent again', async () => {
    h.lookupSiteAddress.mockResolvedValue(found('pulse.ciphera.net'))
    h.changeSiteAddress.mockResolvedValue({ change: 'limited' })
    mount()
    type('pulse.ciphera.net')
    await screen.findByText('pulse.ciphera.net runs on Next.js')
    await save()
    expect(await screen.findByText("This site's address was changed 10 times today. You can change it again tomorrow.")).toBeInTheDocument()
    await stillUnsaved()
    expect(screen.queryByText('pulse.ciphera.net runs on Next.js')).toBeNull()
    expect(box().value).toBe('pulse.ciphera.net')
    expect(h.siteMutate).toHaveBeenCalled()
    await save()
    await stillUnsaved()
    expect(h.changeSiteAddress).toHaveBeenCalledTimes(1)
  })

  it('two requests and the second refused: the fields are saved, the address keeps its line, the bar never says Saved', async () => {
    h.changeSiteAddress.mockResolvedValue({ change: 'taken', host: 'pulse.ciphera.net' })
    mount()
    fireEvent.change(nameBox(), { target: { value: 'Ciphera Labs' } })
    type('pulse.ciphera.net')
    await save()
    expect(await screen.findByText('pulse.ciphera.net is already on Pulse in another team.')).toBeInTheDocument()
    expect(h.calls.filter((c) => c !== 'look')).toEqual(['fields', 'address'])
    await stillUnsaved()
    expect(h.siteMutate).toHaveBeenCalled()
    // The name is saved: Discard puts back only the address, and nothing is left unsaved.
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
    expect(nameBox().value).toBe('Ciphera Labs')
    expect(box().value).toBe('ciphera.net')
    await waitFor(() => expect(unsaved()).toBeNull())
  })

  it('two requests and the second fails: said, the fields are saved, the bar stays, and the site is read again', async () => {
    h.changeSiteAddress.mockRejectedValue(new TypeError('Failed to fetch'))
    mount()
    fireEvent.change(nameBox(), { target: { value: 'Ciphera Labs' } })
    type('pulse.ciphera.net')
    await save()
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith("Couldn't change the address. Try again."))
    expect(h.updateSite).toHaveBeenCalledTimes(1)
    await stillUnsaved()
    expect(h.siteMutate).toHaveBeenCalled()
    expect(box().value).toBe('pulse.ciphera.net')
  })

  it("the page's fields fail: said, and the address is not sent", async () => {
    h.updateSite.mockRejectedValue(new Error('500'))
    mount()
    fireEvent.change(nameBox(), { target: { value: 'Ciphera Labs' } })
    type('pulse.ciphera.net')
    await save()
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith("Couldn't save. Try again."))
    expect(h.changeSiteAddress).not.toHaveBeenCalled()
    await stillUnsaved()
  })

  it('an empty box is refused before anything is sent', async () => {
    mount()
    type('')
    await save()
    expect(await screen.findByText('Enter an address like example.com.')).toBeInTheDocument()
    await stillUnsaved()
    expect(h.updateSite).not.toHaveBeenCalled()
    expect(h.changeSiteAddress).not.toHaveBeenCalled()
  })

  it('the change is made but the site cannot be read again: said, and the box holds the address the server gave', async () => {
    h.changeSiteAddress.mockResolvedValue({ change: 'ok', host: 'pulse.ciphera.net' })
    h.getSiteFresh.mockRejectedValue(new TypeError('Failed to fetch'))
    mount()
    type('https://pulse.ciphera.net/')
    await save()
    expect(await screen.findByText('Saved')).toBeInTheDocument()
    expect(h.changeSiteAddress).toHaveBeenCalledWith('s1', 'https://pulse.ciphera.net/')
    expect(h.toastError).toHaveBeenCalledWith('The address is changed. Reload the page to see it everywhere.')
    expect(box().value).toBe('pulse.ciphera.net')
  })
})

describe('locked', () => {
  it('after the first visit: the box is off with the saved address, and the caption gives its day', () => {
    mount({ first_event_at: FIRST_VISIT, install_status: 'active' })
    expect(box().disabled).toBe(true)
    expect(box().value).toBe('ciphera.net')
    expect(caption()).toBe(LOCKED_CAPTION)
    expect(unsaved()).toBeNull()
  })

  it('a first visit that arrives while the page is open locks the row, and the typed address leaves the save', async () => {
    const view = mount()
    type('pulse.ciphera.net')
    expect(unsaved()).toBeInTheDocument()
    h.install = { install_status: 'active', first_event_at: FIRST_VISIT, last_event_at: FIRST_VISIT }
    view.rerender(<GeneralPage siteId="s1" />)
    expect(box().disabled).toBe(true)
    expect(box().value).toBe('ciphera.net')
    expect(caption()).toBe(LOCKED_CAPTION)
    await waitFor(() => expect(unsaved()).toBeNull())
  })

  it('a first visit the look-up reports: the box goes off, and the install status is read again for its day', async () => {
    h.lookupSiteAddress.mockResolvedValue({ change: 'locked', host: 'pulse.ciphera.net' })
    const view = mount()
    type('pulse.ciphera.net')
    await waitFor(() => expect(box().disabled).toBe(true))
    expect(box().value).toBe('ciphera.net')
    expect(caption()).toBe('The first visit is in, so the address is locked now.')
    expect(h.installMutate).toHaveBeenCalled()
    h.install = { install_status: 'active', first_event_at: FIRST_VISIT, last_event_at: FIRST_VISIT }
    view.rerender(<GeneralPage siteId="s1" />)
    expect(caption()).toBe(LOCKED_CAPTION)
    await waitFor(() => expect(unsaved()).toBeNull())
  })

  it('something connected: the box is off, and the caption links to Integrations', async () => {
    h.lookupSiteAddress.mockResolvedValue({ change: 'attached', host: 'pulse.ciphera.net', attached: ['search_console'] })
    mount()
    type('pulse.ciphera.net')
    await waitFor(() => expect(box().disabled).toBe(true))
    expect(box().value).toBe('ciphera.net')
    expect(caption()).toBe('Search Console is connected to ciphera.net. Disconnect it in Integrations, then change the address.')
    expect(screen.getByRole('link', { name: 'Integrations' }).getAttribute('href')).toBe('/settings/site/integrations')
    await waitFor(() => expect(unsaved()).toBeNull())
  })

  it('something connected, answered at Save: the box goes off and the bar never says Saved', async () => {
    h.changeSiteAddress.mockResolvedValue({ change: 'attached', host: 'pulse.ciphera.net', attached: ['search_console', 'bing'] })
    mount()
    type('pulse.ciphera.net')
    await save()
    await waitFor(() => expect(box().disabled).toBe(true))
    expect(caption()).toBe(
      'Search Console and Bing Webmaster Tools are connected to ciphera.net. Disconnect them in Integrations, then change the address.',
    )
    expect(screen.getByRole('link', { name: 'Integrations' })).toBeInTheDocument()
    await waitFor(() => expect(unsaved()).toBeNull())
    // Past the bar's own animations: a bar that went to Saved would show it now.
    await pause(500)
    expect(screen.queryByText('Saved')).toBeNull()
  })

  it('a member who may not edit: the box is off like every box of the page, and nothing is looked at or saved', async () => {
    h.canEdit = false
    mount()
    expect(box().disabled).toBe(true)
    expect(nameBox().disabled).toBe(true)
    expect(box().value).toBe('ciphera.net')
    expect(caption()).toBe(FREE_CAPTION)
    expect(screen.queryByRole('button', { name: /save changes/i })).toBeNull()
    await pause(LOOK_AFTER_MS + 100)
    expect(h.lookupSiteAddress).not.toHaveBeenCalled()
  })
})
