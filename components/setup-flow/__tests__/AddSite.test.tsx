import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import type { SiteLookup, SitePicture } from '@/lib/api/site-lookup'

// Adding a site, part 5 of the setup flow (R56 option 2 "In the app", R61 the timezone's flag, R65 the facts on the
// left and the right block only the site, R78 the site's icon and name where its picture will be). Every answer of
// the look-up drawn, the add and its way on, and the rule R9 keeps: never blocked by a look that did not happen.

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn() }) }))
const lookupSite = vi.fn<(site: string, opts?: { picture?: boolean }) => Promise<SiteLookup>>()
const fetchSitePicture = vi.fn<(ticket: string) => Promise<SitePicture>>()
vi.mock('@/lib/api/site-lookup', () => ({
  lookupSite: (site: string, opts?: { picture?: boolean }) => lookupSite(site, opts),
  fetchSitePicture: (ticket: string) => fetchSitePicture(ticket),
}))
const createSite = vi.fn()
const restoreSite = vi.fn<(id: string) => Promise<void>>()
vi.mock('@/lib/api/sites', () => ({ createSite: (...a: unknown[]) => createSite(...a), restoreSite: (id: string) => restoreSite(id) }))
const addSite = vi.fn()
const refreshSiteLists = vi.fn<() => Promise<void>>()
vi.mock('@/lib/swr/sites', () => ({ useSitesCache: () => ({ addSite }), useRefreshSiteLists: () => refreshSiteLists }))
let canBilling = true
let canEditSites = true
vi.mock('@/lib/auth/permissions', () => ({
  useCan: (p: string) => (p === 'billing.view' ? canBilling : p === 'sites.edit' ? canEditSites : false),
}))
const trackSiteCreatedFromDashboard = vi.fn()
vi.mock('@/lib/welcomeAnalytics', () => ({ trackSiteCreatedFromDashboard: () => trackSiteCreatedFromDashboard() }))
vi.mock('@/lib/utils/timezones', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/utils/timezones')>()),
  browserTimeZone: () => 'Europe/Brussels',
}))
vi.mock('@/components/sites/SiteFavicon', () => ({ SiteFavicon: ({ domain }: { domain: string }) => <span data-testid="favicon" data-domain={domain} /> }))
vi.mock('@/components/AppLink', () => ({
  AppLink: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

import { AddSitePage } from '../AddSite'
import { AGREED_LIMIT_NOTICE } from '@/components/settings/pages/billing/offer'

const FOUND: SiteLookup = {
  add: 'ok',
  host: 'example.com',
  look: { status: 'found', name: 'Example', platform: { id: 'nextjs', name: 'Next.js' }, final_host: null },
}

function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const field = () => screen.getByRole('textbox') as HTMLInputElement
const addButton = () => document.querySelector('[data-add-button]') as HTMLButtonElement
const q = (sel: string) => document.querySelector(sel)
const text = (sel: string) => q(sel)?.textContent ?? null

/** Type an address and press Enter; the look-up answers with `a` (or fails with it, when it is an Error). */
async function lookUp(address: string, a: SiteLookup | Error) {
  if (a instanceof Error) lookupSite.mockRejectedValueOnce(a)
  else lookupSite.mockResolvedValueOnce(a)
  fireEvent.change(field(), { target: { value: address } })
  await act(async () => {
    fireEvent.submit(field().closest('form') as HTMLFormElement)
  })
}

beforeEach(() => {
  canBilling = true
  canEditSites = true
  createSite.mockResolvedValue({ id: 's-new', domain: 'example.com', name: 'Example' })
  restoreSite.mockResolvedValue(undefined)
  refreshSiteLists.mockResolvedValue(undefined)
})
afterEach(() => vi.clearAllMocks())

describe('the page before an address', () => {
  it('asks for the address and adds nothing until Pulse has looked (R9)', () => {
    render(<AddSitePage />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Add a site')
    expect(field().placeholder).toBe('yoursite.com')
    expect(text('[data-add-fact="name"]')).toContain('Read from the site')
    expect(text('[data-add-fact="platform"]')).toContain('Read from the site')
    expect(text('[data-add-site-block]')).toBe('Your site shows here once Pulse has looked at it.')
    expect(addButton().disabled).toBe(true)
    expect(text('[data-add-foot] p')).toBe('Nothing is added until you say so.')
  })

  it('takes the timezone from this device, with its country\'s flag (R61)', () => {
    render(<AddSitePage />)
    const tz = q('[data-add-fact="timezone"]') as HTMLElement
    expect(tz.textContent).toContain('Europe/Brussels')
    expect(tz.querySelector('img')?.getAttribute('src')).toMatch(/\/flags\/be\.svg$/)
  })
})

describe('the look-up\'s answers', () => {
  it('a found site: the card, the three facts, the site on the right, and "Add site"', async () => {
    const look = deferred<SiteLookup>()
    lookupSite.mockReturnValueOnce(look.promise)
    render(<AddSitePage />)
    fireEvent.change(field(), { target: { value: 'example.com' } })
    fireEvent.submit(field().closest('form') as HTMLFormElement)
    expect(text('[data-add-looking]')).toBe('Looking at example.com')
    expect(text('[data-add-site-block]')).toBe('Looking at example.com')
    expect(lookupSite).toHaveBeenCalledWith('example.com', { picture: true })
    await act(async () => look.resolve(FOUND))
    const card = text('[data-add-card]')
    expect(card).toContain('Example')
    expect(card).toContain('Found')
    expect(card).toContain('example.com runs on Next.js')
    expect(text('[data-add-fact="name"]')).toContain('Example')
    expect(text('[data-add-fact="platform"]')).toContain('Next.js')
    expect(text('[data-add-site-shown]')).toContain('Example')
    expect(text('[data-add-site-shown]')).toContain('example.com')
    // R78: the look carried no ticket, so no picture, and nothing is asked for one.
    expect(q('[data-add-site-block] img')).toBeNull()
    expect(fetchSitePicture).not.toHaveBeenCalled()
    expect(addButton().disabled).toBe(false)
    expect(text('[data-add-foot] p')).toBe('The next screen shows how the script gets on it.')
  })

  it('a site with no name or platform found keeps those facts honest', async () => {
    render(<AddSitePage />)
    await lookUp('example.com', { add: 'ok', host: 'example.com', look: { status: 'found', name: null, platform: null, final_host: null } })
    expect(text('[data-add-card]')).toContain('example.com')
    expect(text('[data-add-fact="platform"]')).toContain('Not known yet')
  })

  it('could not open: never a dead end; "Use this address" goes on with it (R9)', async () => {
    render(<AddSitePage />)
    await lookUp('new-shop.example', { add: 'ok', host: 'new-shop.example', look: { status: 'unreachable' } })
    expect(text('[data-add-note]')).toContain('Pulse could not open new-shop.example.')
    expect(addButton().disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Use this address' }))
    expect(text('[data-add-card]')).toContain('Pulse could not open this address yet')
    expect(addButton().disabled).toBe(false)
    await act(async () => fireEvent.click(addButton()))
    expect(createSite).toHaveBeenCalledWith({ name: 'new-shop.example', domain: 'new-shop.example', timezone: 'Europe/Brussels' })
  })

  it('a look Pulse did not make can be added at once', async () => {
    render(<AddSitePage />)
    await lookUp('example.com', { add: 'ok', host: 'example.com', look: { status: 'unchecked', reason: 'limited' } })
    expect(text('[data-add-card]')).toContain('Pulse could not look at it just now')
    expect(addButton().disabled).toBe(false)
  })

  it('a look-up that did not answer: try again, or add the address as typed (R9)', async () => {
    render(<AddSitePage />)
    await lookUp(' Example.com ', new Error('offline'))
    expect(text('[data-add-note]')).toContain('Pulse could not look at this address just now.')
    expect(addButton().disabled).toBe(true)
    lookupSite.mockResolvedValueOnce(FOUND)
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Try again' })))
    expect(lookupSite).toHaveBeenCalledTimes(2)
    expect(text('[data-add-card]')).toContain('Found')

    await lookUp('Other.example', new Error('offline'))
    fireEvent.click(screen.getByRole('button', { name: 'Use this address' }))
    await act(async () => fireEvent.click(addButton()))
    expect(createSite).toHaveBeenLastCalledWith({ name: 'other.example', domain: 'other.example', timezone: 'Europe/Brussels' })
  })

  it('not an address', async () => {
    render(<AddSitePage />)
    await lookUp('my new site', { add: 'invalid' })
    expect(screen.getByRole('alert').textContent).toBe('Enter an address like example.com.')
    expect(field().getAttribute('aria-invalid')).toBe('true')
    expect(addButton().disabled).toBe(true)
  })

  it('already one of the team\'s sites: the way to it', async () => {
    render(<AddSitePage />)
    await lookUp('example.com', { add: 'yours', host: 'example.com', site_id: 's1' })
    expect(text('[data-add-note]')).toContain('example.com is already one of your sites.')
    expect(screen.getByRole('link', { name: 'Open example.com' }).getAttribute('href')).toBe('/sites/s1')
    expect(addButton().disabled).toBe(true)
  })

  it('waiting in the bin with no id (a role limited to other sites): the way to the sites, where it is restored', async () => {
    render(<AddSitePage />)
    await lookUp('example.com', { add: 'pending_deletion', host: 'example.com' })
    expect(text('[data-add-note]')).toContain('example.com is in your bin.')
    expect(text('[data-add-note]')).toContain('You deleted it recently. You can restore it from your sites, or add another address.')
    expect(screen.getByRole('link', { name: 'Open your sites' }).getAttribute('href')).toBe('/')
    expect(q('[data-add-restore]')).toBeNull()
    expect(addButton().disabled).toBe(true)
  })

  it('waiting in the bin, named, for a person who may edit sites: "Restore it" restores it, then its page opens (R262)', async () => {
    const restored = deferred<void>()
    const reread = deferred<void>()
    restoreSite.mockReturnValueOnce(restored.promise)
    refreshSiteLists.mockReturnValueOnce(reread.promise)
    render(<AddSitePage />)
    await lookUp('example.com', { add: 'pending_deletion', host: 'example.com', site_id: 's-binned' })
    expect(text('[data-add-note]')).toContain('example.com is in your bin.')
    expect(text('[data-add-note]')).toContain('You deleted it recently. Restore it to get its history back, or add another address.')
    expect(screen.queryByRole('link', { name: 'Open your sites' })).toBeNull()
    expect(addButton().disabled).toBe(true)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Restore it' }))
    })
    expect(restoreSite).toHaveBeenCalledTimes(1)
    expect(restoreSite).toHaveBeenCalledWith('s-binned')
    // While it is being restored, the field and the button wait.
    expect(field().disabled).toBe(true)
    expect((q('[data-add-restore]') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(q('[data-add-restore]') as HTMLButtonElement)
    expect(restoreSite).toHaveBeenCalledTimes(1)

    // Restored: the lists are read again before the page opens.
    await act(async () => {
      restored.resolve()
    })
    expect(refreshSiteLists).toHaveBeenCalledTimes(1)
    expect(push).not.toHaveBeenCalled()
    await act(async () => {
      reread.resolve()
    })
    expect(push).toHaveBeenCalledWith('/sites/s-binned')
    expect(createSite).not.toHaveBeenCalled()
  })

  it('a list that cannot be read again does not keep the restored site from opening', async () => {
    refreshSiteLists.mockRejectedValueOnce(new Error('offline'))
    render(<AddSitePage />)
    await lookUp('example.com', { add: 'pending_deletion', host: 'example.com', site_id: 's-binned' })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Restore it' }))
    })
    expect(push).toHaveBeenCalledWith('/sites/s-binned')
    expect(q('[data-add-error]')).toBeNull()
  })

  it('a restore that fails says so, opens nothing, and can be tried again', async () => {
    restoreSite.mockRejectedValueOnce(new Error('500'))
    render(<AddSitePage />)
    await lookUp('example.com', { add: 'pending_deletion', host: 'example.com', site_id: 's-binned' })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Restore it' }))
    })
    expect(text('[data-add-error]')).toBe('Pulse could not restore example.com just now. Try again in a moment.')
    expect(push).not.toHaveBeenCalled()
    expect(refreshSiteLists).not.toHaveBeenCalled()
    expect(field().disabled).toBe(false)
    const again = screen.getByRole('button', { name: 'Restore it' }) as HTMLButtonElement
    expect(again.disabled).toBe(false)
    await act(async () => {
      fireEvent.click(again)
    })
    expect(restoreSite).toHaveBeenCalledTimes(2)
    expect(push).toHaveBeenCalledWith('/sites/s-binned')
  })

  it('waiting in the bin, named, for a person who may not edit sites: the way to the sites', async () => {
    canEditSites = false
    render(<AddSitePage />)
    await lookUp('example.com', { add: 'pending_deletion', host: 'example.com', site_id: 's-binned' })
    expect(text('[data-add-note]')).toContain('You deleted it recently. You can restore it from your sites, or add another address.')
    expect(screen.getByRole('link', { name: 'Open your sites' }).getAttribute('href')).toBe('/')
    expect(screen.queryByRole('button', { name: 'Restore it' })).toBeNull()
  })

  it('another team\'s', async () => {
    render(<AddSitePage />)
    await lookUp('example.com', { add: 'taken', host: 'example.com' })
    expect(text('[data-add-note]')).toContain('example.com is already on Pulse in another team.')
    expect(screen.queryByRole('link')).toBeNull()
    expect(addButton().disabled).toBe(true)
  })

  it('the plan\'s limit: Business named, the plans for who may see billing and the prices for who may not', async () => {
    const { unmount } = render(<AddSitePage />)
    await lookUp('example.com', { add: 'limit', host: 'example.com', limit: { sites: 5, agreed: false } })
    expect(text('[data-add-note]')).toContain('Your plan covers 5 sites, and they are all in use.')
    expect(text('[data-add-note]')).toContain('Business covers 25 sites.')
    expect(screen.getByRole('link', { name: 'See the plans' }).getAttribute('href')).toBe('/settings/organization/billing')
    expect(addButton().disabled).toBe(true)
    unmount()
    canBilling = false
    render(<AddSitePage />)
    await lookUp('example.com', { add: 'limit', host: 'example.com', limit: { sites: 5, agreed: false } })
    expect(screen.getByRole('link', { name: 'See the plans' }).getAttribute('href')).toBe('/pricing')
  })

  it('an agreed offer\'s limit gets its own words, and no plans', async () => {
    render(<AddSitePage />)
    await lookUp('example.com', { add: 'limit', host: 'example.com', limit: { sites: 12, agreed: true } })
    expect(text('[data-add-note]')).toContain(AGREED_LIMIT_NOTICE)
    expect(screen.queryByRole('link', { name: 'See the plans' })).toBeNull()
  })
})

describe('the field', () => {
  it('an answer for an address typed over is dropped', async () => {
    const look = deferred<SiteLookup>()
    lookupSite.mockReturnValueOnce(look.promise)
    render(<AddSitePage />)
    fireEvent.change(field(), { target: { value: 'example.com' } })
    fireEvent.submit(field().closest('form') as HTMLFormElement)
    fireEvent.change(field(), { target: { value: 'example.co' } })
    await act(async () => look.resolve(FOUND))
    expect(q('[data-add-card]')).toBeNull()
    expect(addButton().disabled).toBe(true)
  })

  it('typing after an answer clears it', async () => {
    render(<AddSitePage />)
    await lookUp('example.com', FOUND)
    fireEvent.change(field(), { target: { value: 'example.org' } })
    expect(q('[data-add-card]')).toBeNull()
    expect(addButton().disabled).toBe(true)
  })

  it('a pasted address is looked at at once', async () => {
    lookupSite.mockResolvedValueOnce(FOUND)
    render(<AddSitePage />)
    await act(async () => {
      fireEvent.paste(field(), { clipboardData: { getData: () => ' example.com ' } })
    })
    expect(lookupSite).toHaveBeenCalledWith('example.com', { picture: true })
    expect(field().value).toBe('example.com')
    expect(text('[data-add-card]')).toContain('Found')
  })

  it('"Change" goes back to the field, the address kept', async () => {
    render(<AddSitePage />)
    await lookUp('example.com', FOUND)
    fireEvent.click(screen.getByRole('button', { name: 'Change the address' }))
    expect(q('[data-add-card]')).toBeNull()
    expect(field().value).toBe('example.com')
    expect(document.activeElement).toBe(field())
  })
})

describe('adding', () => {
  it('creates the site with its name, its address and the timezone, then opens it (R42: the setup stands inside)', async () => {
    render(<AddSitePage />)
    await lookUp('example.com', FOUND)
    await act(async () => fireEvent.click(addButton()))
    expect(createSite).toHaveBeenCalledWith({ name: 'Example', domain: 'example.com', timezone: 'Europe/Brussels' })
    expect(addSite).toHaveBeenCalledWith({ id: 's-new', domain: 'example.com', name: 'Example' })
    expect(trackSiteCreatedFromDashboard).toHaveBeenCalledTimes(1)
    expect(push).toHaveBeenCalledWith('/sites/s-new')
  })

  it('a refusal says why, and the button is there again', async () => {
    createSite.mockRejectedValueOnce(new Error('network'))
    render(<AddSitePage />)
    await lookUp('example.com', FOUND)
    await act(async () => fireEvent.click(addButton()))
    expect(text('[data-add-error]')).toBeTruthy()
    expect(addButton().disabled).toBe(false)
    expect(push).not.toHaveBeenCalled()
  })

  it('a second press while it adds makes nothing twice', async () => {
    const made = deferred<unknown>()
    createSite.mockReturnValueOnce(made.promise)
    render(<AddSitePage />)
    await lookUp('example.com', FOUND)
    fireEvent.click(addButton())
    fireEvent.click(addButton())
    expect(createSite).toHaveBeenCalledTimes(1)
    expect(addButton().textContent).toContain('Adding')
    await act(async () => made.resolve({ id: 's-new' }))
  })

  it('the timezone can be changed before adding', async () => {
    render(<AddSitePage />)
    fireEvent.click(screen.getByRole('button', { name: 'Change the timezone' }))
    expect(screen.getByLabelText('Timezone')).toBeTruthy()
  })
})

describe('a sign-up whose site could not be added', () => {
  it('says which address and why, and asks for the person\'s site', () => {
    render(<AddSitePage handoff={{ domain: 'example.com', message: 'Another team already tracks this domain.' }} />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Add your site')
    expect(text('[data-from-signup]')).toBe(
      'example.com was not added when you signed up. Another team already tracks this domain. Your account is ready. Add the site you want to count here.',
    )
  })
})

describe("the site's picture (R80): its first screen over the icon and name", () => {
  const TICKET = 'Tk3QeGv1V6pZbYwq8dRbOA'
  const WITH_PICTURE: SiteLookup = {
    add: 'ok',
    host: 'example.com',
    look: { status: 'found', name: 'Example', platform: { id: 'nextjs', name: 'Next.js' }, final_host: null, picture: TICKET },
  }
  const READY: SitePicture = { state: 'ready', blob: new Blob(['webp'], { type: 'image/webp' }) }
  const created = vi.fn(() => 'blob:picture-1')
  const revoked = vi.fn()
  const keep = { create: URL.createObjectURL, revoke: URL.revokeObjectURL }

  beforeEach(() => {
    URL.createObjectURL = created as unknown as typeof URL.createObjectURL
    URL.revokeObjectURL = revoked as unknown as typeof URL.revokeObjectURL
  })
  afterEach(() => {
    URL.createObjectURL = keep.create
    URL.revokeObjectURL = keep.revoke
    vi.useRealTimers()
  })

  const picture = () => q('[data-add-site-picture]') as HTMLImageElement | null

  it('fades in over the icon and name once its ticket answers, the address on a chip', async () => {
    fetchSitePicture.mockResolvedValueOnce(READY)
    render(<AddSitePage />)
    await lookUp('example.com', WITH_PICTURE)
    expect(fetchSitePicture).toHaveBeenCalledWith(TICKET)
    expect(picture()?.getAttribute('src')).toBe('blob:picture-1')
    expect(picture()?.getAttribute('alt')).toBe('The home page of example.com')
    expect(picture()?.className).toContain('object-cover')
    expect(picture()?.className).toContain('object-top')
    expect(text('[data-add-site-chip]')).toBe('example.com')
    // The icon and name stay under it: the picture covers them, it does not replace them.
    expect(text('[data-add-site-shown]')).toContain('Example')
  })

  it('is asked for again each second while it is drawn', async () => {
    vi.useFakeTimers()
    fetchSitePicture.mockResolvedValueOnce({ state: 'drawing' }).mockResolvedValueOnce({ state: 'drawing' }).mockResolvedValueOnce(READY)
    render(<AddSitePage />)
    await lookUp('example.com', WITH_PICTURE)
    expect(fetchSitePicture).toHaveBeenCalledTimes(1)
    expect(picture()).toBeNull()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000)
    })
    expect(fetchSitePicture).toHaveBeenCalledTimes(2)
    expect(picture()).toBeNull()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000)
    })
    expect(fetchSitePicture).toHaveBeenCalledTimes(3)
    expect(picture()?.getAttribute('src')).toBe('blob:picture-1')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000)
    })
    expect(fetchSitePicture).toHaveBeenCalledTimes(3)
  })

  it('none, or a failed ask: the icon and name stay, and nothing more is asked', async () => {
    for (const answer of [{ state: 'none' } as SitePicture, new Error('offline')]) {
      vi.useFakeTimers()
      if (answer instanceof Error) fetchSitePicture.mockRejectedValueOnce(answer)
      else fetchSitePicture.mockResolvedValueOnce(answer)
      const { unmount } = render(<AddSitePage />)
      await lookUp('example.com', WITH_PICTURE)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5_000)
      })
      expect(fetchSitePicture).toHaveBeenCalledTimes(1)
      expect(picture()).toBeNull()
      expect(text('[data-add-site-shown]')).toContain('Example')
      unmount()
      fetchSitePicture.mockReset()
      vi.useRealTimers()
    }
  })

  it('gives up after 45 seconds of drawing', async () => {
    vi.useFakeTimers()
    fetchSitePicture.mockResolvedValue({ state: 'drawing' })
    render(<AddSitePage />)
    await lookUp('example.com', WITH_PICTURE)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(46_000)
    })
    const asked = fetchSitePicture.mock.calls.length
    expect(asked).toBeGreaterThanOrEqual(44)
    expect(asked).toBeLessThanOrEqual(47)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000)
    })
    expect(fetchSitePicture.mock.calls.length).toBe(asked)
    expect(picture()).toBeNull()
  })

  it('"Change" lets the picture go', async () => {
    fetchSitePicture.mockResolvedValueOnce(READY)
    render(<AddSitePage />)
    await lookUp('example.com', WITH_PICTURE)
    expect(picture()).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Change the address' }))
    expect(picture()).toBeNull()
    expect(revoked).toHaveBeenCalledWith('blob:picture-1')
  })

  it("a new look never shows the last look's picture", async () => {
    fetchSitePicture.mockResolvedValueOnce(READY)
    render(<AddSitePage />)
    await lookUp('example.com', WITH_PICTURE)
    expect(picture()).not.toBeNull()
    // The next look's own picture is still being drawn: the block shows its icon and name, not the last picture.
    fetchSitePicture.mockReturnValueOnce(new Promise<SitePicture>(() => {}))
    await lookUp('other.org', { ...WITH_PICTURE, host: 'other.org', look: { ...WITH_PICTURE.look, picture: 'Zz9QeGv1V6pZbYwq8dRbOA' } } as SiteLookup)
    expect(fetchSitePicture).toHaveBeenLastCalledWith('Zz9QeGv1V6pZbYwq8dRbOA')
    expect(picture()).toBeNull()
    expect(text('[data-add-site-shown]')).toContain('other.org')
  })

  it("an earlier look's picture that comes after the person typed over it is dropped", async () => {
    const late = deferred<SitePicture>()
    fetchSitePicture.mockReturnValueOnce(late.promise)
    render(<AddSitePage />)
    await lookUp('example.com', WITH_PICTURE)
    fireEvent.change(field(), { target: { value: 'other.org' } })
    await act(async () => late.resolve(READY))
    expect(created).not.toHaveBeenCalled()
    expect(picture()).toBeNull()
  })
})

// The new team's "Add a site" (R83, R85): the line above the title when the team was just made.
describe('AddSitePage after Create a team', () => {
  it("says the team is ready, with the team's square, above the title", () => {
    render(<AddSitePage teamReady="Acme" />)
    const line = document.querySelector('[data-team-ready]') as HTMLElement
    expect(line.textContent).toBe('AAcme is ready. Now add its first site.')
    expect(line.querySelector('[data-team-mark]')?.textContent).toBe('A')
    expect(line.compareDocumentPosition(screen.getByRole('heading', { level: 1 })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Add a site')
  })
  it('says nothing of a team otherwise', () => {
    render(<AddSitePage />)
    expect(document.querySelector('[data-team-ready]')).toBeNull()
  })
})

