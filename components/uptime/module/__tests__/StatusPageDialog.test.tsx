import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { UptimeStatusPageView } from '@/lib/api/statusPage'
import type { CheckInfo } from '../model'

const save = vi.fn()
vi.mock('@/lib/api/statusPage', async (orig) => ({ ...(await orig<typeof import('@/lib/api/statusPage')>()), saveUptimeStatusPage: (...a: unknown[]) => save(...a) }))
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
const onClose = vi.fn()
function open(v: UptimeStatusPageView | undefined, failed = false) {
  return render(
    <StatusPageDialog
      open onClose={onClose} siteId="s" site={{ name: 'Halden Cycles', domain: 'haldencycles.example' }} tz="Europe/Brussels"
      now={Date.parse('2026-12-09T10:00:00Z')} today="2026-12-09" view={v} failed={failed}
      checks={[check('a', 'Home page'), check('b', 'Checkout')]} monitors={[]} incidents={[]} windows={[]} onSaved={onSaved}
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
    expect(save).toHaveBeenCalledWith('s', { published: true, monitor_ids: ['b'], show_maintenance: true, show_history: false, badge_look: 'days' })
    expect(onClose).toHaveBeenCalled()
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
