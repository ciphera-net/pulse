import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { UptimeStatusPageView } from '@/lib/api/statusPage'
import type { CheckInfo } from '../model'

const save = vi.fn()
const checkDomain = vi.fn()
vi.mock('@/lib/api/statusPage', async (orig) => ({
  ...(await orig<typeof import('@/lib/api/statusPage')>()),
  saveUptimeStatusPage: (...a: unknown[]) => save(...a),
  checkUptimeStatusDomain: (...a: unknown[]) => checkDomain(...a),
}))
vi.mock('@/components/sites/SiteFavicon', () => ({ SiteFavicon: () => <span /> }))

import { ApiError } from '@/lib/api/client'
import { StatusPageDialog } from '../StatusPageDialog'

const ADDRESS = 'https://pulse.ciphera.net/status/haldencycles.example'
const check = (id: string, name: string): CheckInfo => ({ id, name, kind: 'page', target: `https://haldencycles.example/${id}`, every: 'every minute', places: ['gva'] })
const view = (over: Partial<UptimeStatusPageView['page']> = {}, canPublish = true): UptimeStatusPageView => ({
  page: { site_id: 's', published: false, monitor_ids: ['a', 'b'], show_maintenance: true, show_history: true, badge_look: 'figure', updated_at: null, ...over },
  address: ADDRESS,
  can_publish: canPublish,
})
const onSaved = vi.fn()
const onChanged = vi.fn()
const onClose = vi.fn()
function open(v: UptimeStatusPageView | undefined, failed = false) {
  return render(
    <StatusPageDialog
      open onClose={onClose} siteId="s" site={{ name: 'Halden Cycles', domain: 'haldencycles.example' }} tz="Europe/Brussels"
      now={Date.parse('2026-12-09T10:00:00Z')} today="2026-12-09" view={v} failed={failed}
      checks={[check('a', 'Home page'), check('b', 'Checkout')]} monitors={[]} incidents={[]} windows={[]} onSaved={onSaved} onChanged={onChanged}
    />,
  )
}

// The status page's popup (phase 6, round 10). MUST FAIL ON: publishing offered before the site sent a pageview; the
// address, the checks or the badge shown while the page is off; Open offered before the page is saved published; the
// settings sent as anything but what the popup shows; the server's refusal not shown at its field; the badge's code not
// naming the look picked; no preview of the badge.
describe("the status page's popup", () => {
  beforeEach(() => {
    save.mockReset()
    onSaved.mockReset()
    onClose.mockReset()
  })

  it('waits for the settings, and says when they could not be read', () => {
    const { unmount } = open(undefined)
    expect(document.querySelector('[data-status-loading]')).toBeTruthy()
    unmount()
    open(undefined, true)
    expect(document.querySelector('[data-status-failed]')).toBeTruthy()
  })

  it('offers publishing only once the site sent a pageview', () => {
    open(view({}, false))
    expect(screen.getByText('Pulse can publish the page once your site has sent its first pageview.')).toBeTruthy()
    expect((screen.getByRole('switch', { name: 'Publish a status page' }) as HTMLButtonElement).disabled).toBe(true)
    expect(document.querySelector('[data-status-part="address"]')).toBeNull()
  })

  it('shows the address, the checks and the badge once on, and saves what it shows', async () => {
    save.mockResolvedValue(view({ published: true, monitor_ids: ['b'], badge_look: 'days', show_history: false }))
    open(view())
    fireEvent.click(screen.getByRole('switch', { name: 'Publish a status page' }))
    expect(screen.getByText(ADDRESS)).toBeTruthy()
    expect(document.querySelector('[data-status-open]')).toBeNull()
    fireEvent.click(document.querySelector('[data-status-check="a"]') as HTMLElement)
    fireEvent.click(screen.getByRole('switch', { name: 'Past incidents' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Days' }))
    expect(screen.getByText(`<a href="${ADDRESS}"><img src="${ADDRESS}/badge.svg?look=days" alt="Uptime" height="24"></a>`)).toBeTruthy()
    expect(document.querySelector('[data-status-badge="days"] img')?.getAttribute('src')).toMatch(/^data:image\/svg\+xml;charset=utf-8,/)
    fireEvent.click(document.querySelector('[data-status-save]') as HTMLElement)
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(save).toHaveBeenCalledWith('s', { published: true, monitor_ids: ['b'], show_maintenance: true, show_history: false, badge_look: 'days', badge_theme: 'dark' })
    expect(onClose).toHaveBeenCalled()
  })

  // R63, R65, R69. MUST FAIL ON: the badge's lines saying 30 days; no Colours tabs under Look; Light not turning the
  // preview light and the code's address not naming it; a dark badge's code changed; the colours not saved, or a saved
  // light badge opening as dark; a refusal of the colours not shown at their tabs.
  it('picks the badge\'s colours under its look, and saves them', async () => {
    save.mockResolvedValue(view({ published: true, badge_theme: 'light' }))
    open(view({ published: true }))
    expect(screen.getByText('Uptime and the last 90 days as one figure.')).toBeTruthy()
    expect(screen.getByText('The badge links to your status page and shows the last 90 days. Pulse updates it every few minutes.')).toBeTruthy()
    expect(screen.getByText('Light sits on a white website. Dark sits on a dark one.')).toBeTruthy()
    const preview = () => decodeURIComponent((document.querySelector('[data-status-badge] img')?.getAttribute('src') ?? '').replace(/^data:image\/svg\+xml;charset=utf-8,/, ''))
    expect(preview()).toContain('fill="#171717"')
    expect(screen.getByText(`<a href="${ADDRESS}"><img src="${ADDRESS}/badge.svg?look=figure" alt="Uptime" height="24"></a>`)).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'Light' }))
    expect(document.querySelector('[data-status-badge-theme="light"]')).toBeTruthy()
    expect(preview()).toContain('fill="#ffffff"')
    expect(screen.getByText(`<a href="${ADDRESS}"><img src="${ADDRESS}/badge.svg?look=figure&theme=light" alt="Uptime" height="24"></a>`)).toBeTruthy()
    fireEvent.click(document.querySelector('[data-status-save]') as HTMLElement)
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(save).toHaveBeenCalledWith('s', expect.objectContaining({ badge_look: 'figure', badge_theme: 'light' }))
  })

  it('opens a saved light badge as Light, and shows a refusal of the colours at their tabs', async () => {
    save.mockRejectedValue(new ApiError('refused', 422, { error: 'Choose Dark or Light for the badge.', field: 'badge_theme' }))
    open(view({ published: true, badge_theme: 'light' }))
    expect(screen.getByRole('radio', { name: 'Light' }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(document.querySelector('[data-status-save]') as HTMLElement)
    await waitFor(() => expect(document.querySelector('[data-status-badge-colours]')?.textContent).toContain('Choose Dark or Light for the badge.'))
    expect(onClose).not.toHaveBeenCalled()
  })

  it('offers Open once the page is saved published, and keeps at least one check', () => {
    open(view({ published: true, monitor_ids: ['a'] }))
    expect(document.querySelector('[data-status-open]')?.getAttribute('href')).toBe(ADDRESS)
    fireEvent.click(document.querySelector('[data-status-check="a"]') as HTMLElement)
    expect(document.querySelector('[data-status-check="a"]')?.getAttribute('aria-pressed')).toBe('true')
  })

  it("shows the server's refusal at its field", async () => {
    save.mockRejectedValue(new ApiError('refused', 422, { error: "Choose from this site's checks.", field: 'monitor_ids' }))
    open(view({ published: true }))
    fireEvent.click(document.querySelector('[data-status-save]') as HTMLElement)
    await waitFor(() => expect(screen.getByText("Choose from this site's checks.")).toBeTruthy())
    expect(onClose).not.toHaveBeenCalled()
  })
})

// The page on the site's own domain (R25, release step 3), the popup's "Your own domain" part. MUST FAIL ON: Connect
// offered for an empty field or a root; Connect or Remove not saving the page as the form stands with the domain (or
// '' to remove it), or closing the popup; a refusal of the domain not shown at the field; the record not naming the
// server's record name and Pulse's target; the state's words wrong for waiting, live or failed; Check now's three
// answers not said; the badge's code not on the own domain once it is live.
describe("the status page's own domain", () => {
  const HOST = 'status.haldencycles.example'
  const withDomain = (state: 'waiting' | 'live' | 'failed', over: Partial<UptimeStatusPageView> = {}): UptimeStatusPageView => ({
    ...view({ published: true, domain: HOST, domain_state: state, domain_checked_at: null }),
    domain_target: 'domains.pulse.ciphera.net',
    domain_record_name: 'status',
    domain_address: state === 'live' ? `https://${HOST}` : '',
    ...over,
  })
  const field = () => document.querySelector('#status-domain') as HTMLInputElement
  const connect = () => document.querySelector('[data-status-connect]') as HTMLButtonElement
  beforeEach(() => {
    save.mockReset()
    checkDomain.mockReset()
    onChanged.mockReset()
    onSaved.mockReset()
    onClose.mockReset()
  })

  it('connects a subdomain at once and keeps the popup open', async () => {
    save.mockResolvedValue(withDomain('waiting'))
    open(view({ published: true }))
    expect(connect().disabled).toBe(true)
    fireEvent.change(field(), { target: { value: 'haldencycles.example' } })
    expect(screen.getByText('Use a subdomain, such as status.haldencycles.example.')).toBeTruthy()
    expect(connect().disabled).toBe(true)
    fireEvent.change(field(), { target: { value: ' https://Status.HaldenCycles.example/ ' } })
    expect(connect().disabled).toBe(false)
    fireEvent.click(connect())
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(withDomain('waiting')))
    expect(save).toHaveBeenCalledWith('s', { published: true, monitor_ids: ['a', 'b'], show_maintenance: true, show_history: true, badge_look: 'figure', badge_theme: 'dark', domain: HOST })
    expect(onClose).not.toHaveBeenCalled()
    expect(onSaved).not.toHaveBeenCalled()
  })

  it("shows the server's refusal at the field", async () => {
    save.mockRejectedValue(new ApiError('refused', 422, { error: 'Use a subdomain of haldencycles.example, such as status.haldencycles.example.', field: 'domain' }))
    open(view({ published: true }))
    fireEvent.change(field(), { target: { value: 'status.other.example' } })
    fireEvent.click(connect())
    await waitFor(() => expect(document.querySelector('[data-status-domain-error]')?.textContent).toBe('Use a subdomain of haldencycles.example, such as status.haldencycles.example.'))
    expect(onChanged).not.toHaveBeenCalled()
  })

  it('shows the record and the waiting words, and says what Check now found', async () => {
    open(withDomain('waiting'))
    expect(field().value).toBe(HOST)
    expect(field().readOnly).toBe(true)
    expect(document.querySelector('[data-status-record-name]')?.textContent).toBe('status')
    expect(document.querySelector('[data-status-record-value]')?.textContent).toBe('domains.pulse.ciphera.net')
    expect(screen.getByText('Waiting for the record. Pulse looks for it every few minutes.')).toBeTruthy()
    const lines: Record<string, string> = {
      missing: "Pulse can't find the record yet. A new record can take a while to show up.",
      found: 'Pulse found the record. Your domain connects in a few minutes.',
      failed: "Couldn't check the record. Try again in a moment.",
    }
    for (const [answer, words] of Object.entries(lines)) {
      checkDomain.mockReset()
      if (answer === 'failed') checkDomain.mockRejectedValue(new Error('offline'))
      else checkDomain.mockResolvedValue({ found: answer === 'found', view: withDomain('waiting') })
      fireEvent.click(document.querySelector('[data-status-check-dns]') as HTMLElement)
      await waitFor(() => expect(document.querySelector('[data-status-check-result]')?.textContent).toBe(words))
    }
    expect(onChanged).toHaveBeenCalledWith(withDomain('waiting'))
  })

  it('says connected once live, with no Check now, and puts the badge on the own domain', () => {
    open(withDomain('live'))
    expect(document.querySelector('[data-status-domain-state="live"]')?.textContent).toBe(`Connected. Your page is at https://${HOST}, with its own certificate.`)
    expect(document.querySelector('[data-status-check-dns]')).toBeNull()
    expect(screen.getByText(`<a href="https://${HOST}"><img src="https://${HOST}/badge.svg?look=figure" alt="Uptime" height="24"></a>`)).toBeTruthy()
  })

  it('says when Bunny refused the certificate, with no Check now, and removes the domain at once', async () => {
    save.mockResolvedValue(view({ published: true }))
    open(withDomain('failed'))
    expect(document.querySelector('[data-status-domain-state="failed"]')?.textContent).toBe("Pulse found the record but couldn't get a certificate for this domain. It tries again every 30 minutes.")
    // Pulse found the record already: Check now's "Your domain connects in a few minutes." would contradict the line
    // above (measured on production 11-12-2026), so it is offered only while the domain waits.
    expect(document.querySelector('[data-status-check-dns]')).toBeNull()
    fireEvent.click(document.querySelector('[data-status-domain-remove]') as HTMLElement)
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(save).toHaveBeenCalledWith('s', expect.objectContaining({ domain: '' }))
    expect(onClose).not.toHaveBeenCalled()
  })
})
