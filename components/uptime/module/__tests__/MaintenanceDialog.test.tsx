import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { UptimeMaintenanceWindow } from '@/lib/api/uptime'
import type { CheckInfo } from '../model'

// Planning maintenance (beta uptime-module, phase 5; round 8, R19 to R21). What this pins:
//   - a new window starts as the next night's quiet hour covering every check, and sends the name, the day and the
//     times as the site reads them (the server resolves them in the site's zone), how it repeats, the checks it covers
//     and the notice off (R4: a new window shows none until the site asks for it);
//   - a time typed in the ways people write one is read as HH:MM, and anything else is said under its field;
//   - a window always covers at least one check, and nothing is sent without a name;
//   - the server's refusal shows under the field it names, or in the foot for the whole window;
//   - an edit holds the window and saves it whole; while its work goes on it offers "End the work now", otherwise
//     Delete; each says what it did to the page (planned, saved, ended, deleted) with the window's name;
//   - "On your site" (R4, R22, R39, R43): the notice's switch, what visitors read (at most 120 characters, said as
//     typed), where it shows with its line, the preview drawn by the notice's own drawing, and LAST the line the site
//     pastes, naming its domain; the notice sent as set, its link (round 8) only once the site's status page is
//     published.

vi.mock('@/components/ui/dialog', () => ({
  Dialog: ({ children, open }: { children: React.ReactNode; open: boolean }) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children }: { children: React.ReactNode }) => <div data-testid="dialog-content">{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
}))
vi.mock('@/components/sites/SiteFavicon', () => ({ SiteFavicon: () => <span /> }))

const created = vi.fn()
const updated = vi.fn()
const deleted = vi.fn()
const ended = vi.fn()
vi.mock('@/lib/api/uptime', async (orig) => ({
  ...(await orig<typeof import('@/lib/api/uptime')>()),
  createUptimeMaintenance: (...args: unknown[]) => created(...args),
  updateUptimeMaintenance: (...args: unknown[]) => updated(...args),
  deleteUptimeMaintenance: (...args: unknown[]) => deleted(...args),
  endUptimeMaintenance: (...args: unknown[]) => ended(...args),
}))

import { ApiError } from '@/lib/api/client'
import { MaintenanceDialog } from '../MaintenanceDialog'

const TZ = 'Europe/Brussels'
const NOW = Date.parse('2026-12-08T12:00:00Z')
const CHECKS = [
  { id: 'm1', name: 'Home page', kind: 'page', target: 'https://example.com/' },
  { id: 'm2', name: 'Checkout', kind: 'page', target: 'https://example.com/checkout' },
] as CheckInfo[]
function win(over: Partial<UptimeMaintenanceWindow>): UptimeMaintenanceWindow {
  return {
    id: 'w1', site_id: 'site-1', name: 'Database upgrade', starts_at: '2026-12-10T01:00:00Z', ends_at: '2026-12-10T02:00:00Z',
    repeats: 'weekly', monitor_ids: ['m2'], notice_on: false, notice_look: 'top', notice_text: '', notice_link: false,
    ended_occurrence: null, ended_early_at: null, created_at: '', updated_at: '',
    now: null, next: { start: '2026-12-10T01:00:00Z', end: '2026-12-10T02:00:00Z' }, last: null, occurrences: [], ...over,
  }
}

function open(editing: UptimeMaintenanceWindow | null = null, statusPublished?: boolean) {
  const onChanged = vi.fn()
  const onClose = vi.fn()
  render(<MaintenanceDialog open onClose={onClose} siteId="site-1" tz={TZ} domain="example.com" now={NOW} checks={CHECKS} editing={editing} onChanged={onChanged} statusPublished={statusPublished} />)
  return { onChanged, onClose }
}
const submit = () => screen.getByRole('button', { name: /Plan maintenance|Save/ })

beforeEach(() => {
  for (const f of [created, updated, deleted, ended]) f.mockReset()
  created.mockResolvedValue({})
  updated.mockResolvedValue({})
  deleted.mockResolvedValue(undefined)
  ended.mockResolvedValue({})
})

describe('planning maintenance', () => {
  it('sends the name, the day and times as typed, how it repeats, the checks it covers and the notice off', async () => {
    const { onChanged, onClose } = open()
    expect(screen.getByRole('heading', { name: 'Plan maintenance' })).toBeTruthy()
    // The next night's quiet hour, every check covered.
    expect(document.querySelector('#maint-day')?.getAttribute('data-day')).toBe('2026-12-09')
    expect((screen.getByLabelText('From') as HTMLInputElement).value).toBe('02:00')
    expect((screen.getByLabelText('To') as HTMLInputElement).value).toBe('03:00')
    expect([...document.querySelectorAll('[data-maint-check][aria-pressed="true"]')].map((b) => b.getAttribute('data-maint-check'))).toEqual(['m1', 'm2'])
    expect((submit() as HTMLButtonElement).disabled).toBe(true)

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '  Database upgrade ' } })
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '1.30' } })
    fireEvent.blur(screen.getByLabelText('From'))
    expect((screen.getByLabelText('From') as HTMLInputElement).value).toBe('01:30')
    fireEvent.click(screen.getByRole('radio', { name: 'Every week' }))
    fireEvent.click(document.querySelector('[data-maint-check="m2"]')!)
    fireEvent.click(submit())

    await waitFor(() => expect(created).toHaveBeenCalledTimes(1))
    expect(created).toHaveBeenCalledWith('site-1', {
      name: 'Database upgrade', day: '2026-12-09', from: '01:30', to: '03:00', repeats: 'weekly', monitor_ids: ['m1'],
      notice: { on: false, look: 'top', text: '', link: false },
    })
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith('planned', 'Database upgrade'))
    expect(onClose).toHaveBeenCalled()
  })

  it('keeps the last check covered, and says a time it cannot read under its field', () => {
    open()
    fireEvent.click(document.querySelector('[data-maint-check="m1"]')!)
    fireEvent.click(document.querySelector('[data-maint-check="m2"]')!)
    expect(document.querySelector('[data-maint-check="m2"]')?.getAttribute('aria-pressed')).toBe('true')
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '25:00' } })
    fireEvent.blur(screen.getByLabelText('To'))
    expect(screen.getByText('Write a time like 02:00.')).toBeTruthy()
  })

  it('shows the server\'s refusal under the field it names, or in the foot for the whole window', async () => {
    open()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Database upgrade' } })
    created.mockRejectedValueOnce(new ApiError('refused', 422, { error: 'End the work within 24 hours of its start.', field: 'to' }))
    fireEvent.click(submit())
    expect(await screen.findByText('End the work within 24 hours of its start.')).toBeTruthy()
    expect(screen.getByLabelText('To').getAttribute('aria-invalid')).toBe('true')
    created.mockRejectedValueOnce(new Error('offline'))
    fireEvent.click(submit())
    expect(await screen.findByText("Couldn't plan the maintenance. Try again in a moment.")).toBeTruthy()
  })
})

describe('a planned window', () => {
  it('holds the window, saves it whole, and offers Delete while its work has not begun', async () => {
    const { onChanged } = open(win({}))
    expect(screen.getByRole('heading', { name: 'Edit maintenance' })).toBeTruthy()
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Database upgrade')
    expect(document.querySelector('#maint-day')?.getAttribute('data-day')).toBe('2026-12-10')
    expect((screen.getByLabelText('From') as HTMLInputElement).value).toBe('02:00')
    expect(screen.queryByRole('button', { name: 'End the work now' })).toBeNull()
    fireEvent.click(submit())
    await waitFor(() => expect(updated).toHaveBeenCalledWith('site-1', 'w1', {
      name: 'Database upgrade', day: '2026-12-10', from: '02:00', to: '03:00', repeats: 'weekly', monitor_ids: ['m2'],
      notice: { on: false, look: 'top', text: '', link: false },
    }))
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith('saved', 'Database upgrade'))
  })

  it('deletes a window whose work has not begun', async () => {
    const { onChanged } = open(win({}))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(deleted).toHaveBeenCalledWith('site-1', 'w1'))
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith('deleted', 'Database upgrade'))
  })

  it('offers "End the work now" in place of Delete while its work goes on', async () => {
    const { onChanged } = open(win({ now: { start: '2026-12-08T11:00:00Z', end: '2026-12-08T13:00:00Z' } }))
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'End the work now' }))
    await waitFor(() => expect(ended).toHaveBeenCalledWith('site-1', 'w1'))
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith('ended', 'Database upgrade'))
  })
})

describe("the notice on the site (R43)", () => {
  // MUST FAIL ON: the card's parts in another order than round 15's B (the line last); the line not naming the site's
  // domain or not the notice's address; the notice sent other than as set, or with a link the site has no page for; a notice switched on with no
  // text sent at all; the preview not drawn by the notice's own drawing; an edit losing the window's notice.
  it('reads what visitors read, where it shows, the preview, then the line to paste', async () => {
    open()
    expect(document.querySelector('[data-maint-card="site"] [data-maint-install]')).toBeNull()
    fireEvent.click(screen.getByRole('switch', { name: 'Show a notice on your site' }))
    const card = document.querySelector('[data-maint-card="site"]') as HTMLElement
    const order = [...card.querySelectorAll('label, p')].map((n) => n.textContent).filter((t) => ['What visitors read', 'Where it shows', 'Preview', 'Add it to your site'].includes(t ?? ''))
    expect(order).toEqual(['What visitors read', 'Where it shows', 'Preview', 'Add it to your site'])
    expect(screen.getByText('<script defer data-domain="example.com" src="https://js.ciphera.net/notice.js"></script>')).toBeTruthy()
    expect(screen.getByText('Paste this line beside the Pulse script on your site, once. It shows nothing until work is planned.')).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Server move' } })
    expect((submit() as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('What visitors read'), { target: { value: 'Checkout may be slow.' } })
    expect(screen.getByText('21 of 120 characters, plain text.')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'Corner card' }))
    expect(screen.getByText('A small card at the bottom right. The page under it never moves.')).toBeTruthy()

    const preview = document.querySelector('[data-maint-preview]') as HTMLElement
    expect(preview.getAttribute('data-maint-preview')).toBe('corner')
    const drawn = preview.shadowRoot?.querySelector('[data-pulse-notice]')
    expect(drawn?.getAttribute('data-pulse-notice')).toBe('corner')
    expect(drawn?.textContent).toContain('Planned maintenance')
    expect(drawn?.textContent).toContain('Checkout may be slow.')

    fireEvent.click(submit())
    await waitFor(() => expect(created).toHaveBeenCalled())
    expect(created.mock.calls[0][1].notice).toEqual({ on: true, look: 'corner', text: 'Checkout may be slow.', link: false })
  })

  it("keeps an edited window's notice, and shows the server's refusal at its field", async () => {
    updated.mockRejectedValueOnce(new ApiError('refused', 422, { error: 'Use at most 120 characters.', field: 'notice_text' }))
    open(win({ notice_on: true, notice_look: 'bottom', notice_text: 'Back soon.' }))
    expect((screen.getByLabelText('What visitors read') as HTMLInputElement).value).toBe('Back soon.')
    expect(screen.getByRole('radio', { name: 'Bottom bar' }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(submit())
    await waitFor(() => expect(screen.getByText('Use at most 120 characters.')).toBeTruthy())
    expect(updated.mock.calls[0][2].notice).toEqual({ on: true, look: 'bottom', text: 'Back soon.', link: false })
  })
})

// The notice's one link (round 8's "Link to your status page", R4), once the site's status page is published. MUST FAIL
// ON: the link offered without a published page, or kept off by default once there is one; the switch's words not
// round 8's; the link sent with the notice off, or not sent as set; the preview without it; the server's refusal not at
// the switch.
describe("the notice's link to the status page", () => {
  const plan = () => {
    fireEvent.click(screen.getByRole('switch', { name: 'Show a notice on your site' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Server move' } })
    fireEvent.change(screen.getByLabelText('What visitors read'), { target: { value: 'Checkout may be slow.' } })
  }

  it('is on by default once the page is published, shown in the preview and sent', async () => {
    open(null, true)
    plan()
    const toggle = screen.getByRole('switch', { name: 'Link to your status page' }) as HTMLButtonElement
    expect(toggle.getAttribute('aria-checked')).toBe('true')
    expect(screen.getByText('It is the only link a notice can carry.')).toBeTruthy()
    const link = (document.querySelector('[data-maint-preview]') as HTMLElement).shadowRoot?.querySelector('a.l')
    expect(link?.textContent).toBe('Status page')
    fireEvent.click(submit())
    await waitFor(() => expect(created).toHaveBeenCalled())
    expect(created.mock.calls[0][1].notice).toEqual({ on: true, look: 'top', text: 'Checkout may be slow.', link: true })
  })

  it('is off and closed without a published page, and never sent with the notice off', async () => {
    open(null, false)
    plan()
    const toggle = screen.getByRole('switch', { name: 'Link to your status page' }) as HTMLButtonElement
    expect(toggle.disabled).toBe(true)
    expect(toggle.getAttribute('aria-checked')).toBe('false')
    expect(screen.getByText('A notice can link to the status page once the site has one.')).toBeTruthy()
    expect((document.querySelector('[data-maint-preview]') as HTMLElement).shadowRoot?.querySelector('a.l')).toBeNull()
    fireEvent.click(screen.getByRole('switch', { name: 'Show a notice on your site' }))
    fireEvent.click(submit())
    await waitFor(() => expect(created).toHaveBeenCalled())
    expect(created.mock.calls[0][1].notice.link).toBe(false)
  })

  // The page reads the status page only once a popup opens, so the answer often arrives after the popup did (measured
  // on production 12-12-2026: every new window saved with its link off). The default follows the answer; the owner's
  // own flip is kept.
  it("follows the page's state when it arrives after the popup opened, until the owner flips it", async () => {
    const dialog = (published?: boolean) => (
      <MaintenanceDialog open onClose={vi.fn()} siteId="site-1" tz={TZ} domain="example.com" now={NOW} checks={CHECKS} editing={null} onChanged={vi.fn()} statusPublished={published} />
    )
    const { rerender } = render(dialog(undefined))
    plan()
    const toggle = () => screen.getByRole('switch', { name: 'Link to your status page' }) as HTMLButtonElement
    expect(toggle().getAttribute('aria-checked')).toBe('false')
    rerender(dialog(true))
    expect(toggle().getAttribute('aria-checked')).toBe('true')
    fireEvent.click(toggle())
    expect(toggle().getAttribute('aria-checked')).toBe('false')
    rerender(dialog(true))
    expect(toggle().getAttribute('aria-checked')).toBe('false')
    fireEvent.click(submit())
    await waitFor(() => expect(created).toHaveBeenCalled())
    expect(created.mock.calls[0][1].notice.link).toBe(false)
  })

  it("keeps an edited window's link, and shows the server's refusal at the switch", async () => {
    updated.mockRejectedValueOnce(new ApiError('refused', 422, { error: 'A notice can link to the status page once the site has one.', field: 'notice_link' }))
    open(win({ notice_on: true, notice_text: 'Back soon.', notice_link: true }))
    expect(screen.getByRole('switch', { name: 'Link to your status page' }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(submit())
    await waitFor(() => expect(document.querySelector('[data-maint-link] p')?.textContent).toBe('A notice can link to the status page once the site has one.'))
    expect(updated.mock.calls[0][2].notice.link).toBe(true)
  })
})
