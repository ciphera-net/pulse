import { StrictMode } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'

// PULSE-121, design §3.10c M13-h: pulse-backend's ImportTabURL sends
// `/sites/:id/settings?tab=import` in both the mail body and this page's own
// `link_url`. Before TAB_MAP grew an `import` entry, the `?? 'general'`
// fallback below silently sent every one of those links to General.
const h = vi.hoisted(() => ({
  siteId: 'site-1',
  params: new URLSearchParams(),
  replace: vi.fn(),
  finish: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: h.siteId }),
  useSearchParams: () => h.params,
  useRouter: () => ({ replace: h.replace }),
}))

vi.mock('@/lib/api/google-connect', async (original) => ({
  ...(await original<typeof import('@/lib/api/google-connect')>()),
  finishGoogleConnection: h.finish,
}))

import SiteSettingsRedirect from '../page'

beforeEach(() => {
  h.siteId = 'site-1'
  h.params = new URLSearchParams()
  h.replace.mockClear()
  h.finish.mockReset()
  window.history.replaceState(null, '', '/')
  sessionStorage.clear()
})

describe('the site-settings tab redirect (?tab=)', () => {
  it('routes ?tab=import to Data, which holds the import since the settings overhaul', () => {
    h.params = new URLSearchParams({ tab: 'import' })
    render(<SiteSettingsRedirect />)
    expect(h.replace).toHaveBeenCalledWith('/settings/site/integrations')
  })

  it('an unknown tab still falls back to General', () => {
    h.params = new URLSearchParams({ tab: 'not-a-real-tab' })
    render(<SiteSettingsRedirect />)
    expect(h.replace).toHaveBeenCalledWith('/settings/site/general')
  })

  it('no ?tab= at all goes to General', () => {
    render(<SiteSettingsRedirect />)
    expect(h.replace).toHaveBeenCalledWith('/settings/site/general')
  })

  // Mutation check on the map itself, not just the new entry: every existing
  // query key must keep resolving to its own destination.
  it.each(Object.entries({
    general: 'general',
    visibility: 'visibility',
    data: 'privacy',
    privacy: 'privacy',
    bot: 'general',
    // The page is Events since 17-11-2026; the first-conversion emails already sent say ?tab=goals.
    goals: 'events',
    events: 'events',
    integrations: 'integrations',
    import: 'integrations',
  }))('?tab=%s resolves to /settings/site/%s', (query, dest) => {
    h.params = new URLSearchParams({ tab: query })
    render(<SiteSettingsRedirect />)
    expect(h.replace).toHaveBeenCalledWith(`/settings/site/${dest}`)
  })

  it('remembers the active site id for the destination tab to read', () => {
    h.siteId = 'site-42'
    h.params = new URLSearchParams({ tab: 'import' })
    render(<SiteSettingsRedirect />)
    expect(sessionStorage.getItem('pulse_active_site')).toBe('site-42')
  })

  it('a ?gsc= callback still takes priority over ?tab=', () => {
    h.params = new URLSearchParams({ tab: 'import', gsc: 'connected' })
    render(<SiteSettingsRedirect />)
    expect(h.replace).toHaveBeenCalledWith('/settings/site/integrations?gsc=connected')
  })

  // M5 (PULSE-140), design §3.12m5a constraint 1: GA4's callback lands the popup
  // on `/sites/{id}/settings?tab=import&ga4=<code>`, and the code must reach the
  // Import tab, which says it. Dropping it leaves the customer with no word at all.
  it('forwards a ?ga4= callback code to Data', () => {
    h.params = new URLSearchParams({ tab: 'import', ga4: 'denied' })
    render(<SiteSettingsRedirect />)
    expect(h.replace).toHaveBeenCalledWith('/settings/site/integrations?ga4=denied')
  })

  it('forwards ?ga4= even without ?tab=, and encodes it', () => {
    h.params = new URLSearchParams({ ga4: 'a&b=c' })
    render(<SiteSettingsRedirect />)
    expect(h.replace).toHaveBeenCalledWith('/settings/site/integrations?ga4=a%26b%3Dc')
  })
})

// Google sends the browser to a host that has no session, so the connection is finished here (google_door.go).
describe('back from Google with a connection to finish', () => {
  const land = (query: Record<string, string>, hash: string) => {
    h.params = new URLSearchParams(query)
    window.history.replaceState(null, '', `/sites/site-1/settings?${h.params}${hash}`)
  }

  it.each([
    ['gsc', { gsc: 'connecting' }],
    ['ga4', { tab: 'import', ga4: 'connecting' }],
  ])('finishes %s with the ticket and hands its code to Data', async (service, query) => {
    let done: (code: string) => void = () => {}
    h.finish.mockReturnValue(new Promise<string>((resolve) => { done = resolve }))
    land(query as unknown as Record<string, string>, '#google=the-ticket')
    render(<SiteSettingsRedirect />)
    expect(h.finish).toHaveBeenCalledWith('site-1', service, 'the-ticket')
    // Out of the address before anything is answered, and the page says that it is busy.
    expect(window.location.hash).toBe('')
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true')
    expect(h.replace).not.toHaveBeenCalled()
    done('connected')
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith(`/settings/site/integrations?${service}=connected`))
    expect(h.replace).toHaveBeenCalledTimes(1)
  })

  it('brings a ticket once, also when React runs the effect twice', async () => {
    h.finish.mockResolvedValue('no_property')
    land({ gsc: 'connecting' }, '#google=the-ticket')
    render(<StrictMode><SiteSettingsRedirect /></StrictMode>)
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith('/settings/site/integrations?gsc=no_property'))
    expect(h.finish).toHaveBeenCalledTimes(1)
  })

  it('says that nothing was connected when the ticket is missing', async () => {
    land({ ga4: 'connecting' }, '')
    render(<SiteSettingsRedirect />)
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith('/settings/site/integrations?ga4=error'))
    expect(h.finish).not.toHaveBeenCalled()
  })

  it('encodes a code it hands on', async () => {
    h.finish.mockResolvedValue('a&b=c')
    land({ gsc: 'connecting' }, '#google=t')
    render(<SiteSettingsRedirect />)
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith('/settings/site/integrations?gsc=a%26b%3Dc'))
  })
})
