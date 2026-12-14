import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import type { SiteConnection } from '@/lib/api/site-connections'

/**
 * Settings → General, "Connections" (R216, R217; option O2 of the look round, R225; the board
 * Pulse/docs/data/08-12-2026-connection-row-mocks/): one row per live plugin connection in a section of its own, shown
 * only while the site has one; Disconnect opens the hold dialog, the row leaves at once, and the revoke is sent when the
 * 6-second Undo runs out. The API module is a stand-in at its boundary and the hold is facet-hold's test stand-in (a
 * confirm is one click; the test decides when the Undo window ends): nothing here reaches a network.
 */

const h = vi.hoisted(() => ({
  list: vi.fn(),
  revoke: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock('@/lib/api/site-connections', () => ({
  listSiteConnections: (...a: unknown[]) => h.list(...a),
  revokeSiteConnection: (...a: unknown[]) => h.revoke(...a),
}))
// "Show times in: the site's timezone": the zone is the one the page passes.
vi.mock('@/lib/hooks/useDisplayZone', () => ({ useDisplayZone: (timezone?: string | null) => ({ zone: timezone ?? 'UTC' }) }))
vi.mock('@ciphera-net/facet-hold', async () => (await import('@/lib/hold/__tests__/facetHoldStandIn')).facetHoldStandIn())
vi.mock('@ciphera-net/facet', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@ciphera-net/facet')>()),
  toast: { success: vi.fn(), error: (...a: unknown[]) => h.toastError(...a) },
}))

import { CONNECTIONS_WAIT_MS, ConnectionsSection, useConnectionsSettled, useSiteConnections, type ConnectionList } from '../ConnectionsSection'
import { commitLast, deferred, resetDeferred, undoLast } from '@/lib/hold/__tests__/facetHoldStandIn'

const SITE = '0a000000-0000-4000-8000-000000000001'
const HOST = 'status.ciphera.net'

const connection = (over: Partial<SiteConnection>): SiteConnection => ({
  id: 'c-new',
  platform: 'wordpress',
  host: HOST,
  created_at: '2026-12-08T09:41:00Z',
  last_used_at: null,
  plugin_version: '1.5.0',
  ...over,
})
// The board's two: one site, two installs (a network's subsites share its address), newest first.
const NEWER = connection({ id: 'c-new', created_at: '2026-12-08T09:41:00Z' })
const OLDER = connection({ id: 'c-old', created_at: '2026-12-02T16:05:00Z' })

// The board's words, verbatim.
const LINE = "A connected plugin shows in your site's admin whether visits arrive."
const DIALOG_TEXT =
  "Pulse still counts visits to status.ciphera.net, because the plugin keeps the script on your pages. The plugin stops showing whether visits arrive until you connect it again from WordPress. After 6 seconds this can't be undone."

function Harness({ enabled = true, timezone = 'Europe/Brussels' }: { enabled?: boolean; timezone?: string }) {
  const read = useSiteConnections(SITE, enabled)
  return <ConnectionsSection siteId={SITE} timezone={timezone} read={read} />
}

const disconnectButton = (day: string) => screen.queryByRole('button', { name: `Disconnect the WordPress plugin connected on ${day}` })
const sectionIn = (container: HTMLElement) => container.querySelector<HTMLElement>('[data-kit-section="Connections"]')

/** Presses Disconnect on the row connected on `day`, then completes the hold in its dialog. */
async function confirmDisconnect(day: string) {
  fireEvent.click(await screen.findByRole('button', { name: `Disconnect the WordPress plugin connected on ${day}` }))
  const dialog = screen.getByRole('dialog', { name: 'Disconnect the WordPress plugin?' })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Hold to disconnect' }))
}

beforeEach(() => {
  resetDeferred()
  h.list.mockReset()
  h.revoke.mockReset()
  h.toastError.mockReset()
  // Today is 8 Dec 2026, so a date of this year carries no year.
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-08T20:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('Connections, drawn from the list', () => {
  it('draws nothing, and asks once, when the site has no live connection', async () => {
    h.list.mockResolvedValue([])
    const { container } = render(<Harness />)
    await waitFor(() => expect(h.list).toHaveBeenCalledTimes(1))
    await act(async () => {})
    expect(h.list).toHaveBeenCalledWith(SITE)
    expect(container.querySelector('[data-kit-section]')).toBeNull()
    expect(screen.queryByText('Connections')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('draws one connection in its own section: the heading, its icon and line, then the row', async () => {
    h.list.mockResolvedValue([NEWER])
    const { container } = render(<Harness />)
    const heading = await screen.findByRole('heading', { name: 'Connections' })
    const section = sectionIn(container)!
    expect(section.contains(heading)).toBe(true)
    expect(section.querySelector('[data-kit-icon="heading"] svg')).not.toBeNull()
    expect(within(section).getByText(LINE)).toBeTruthy()

    const rows = section.querySelectorAll<HTMLElement>('[data-kit-row]')
    expect(rows).toHaveLength(1)
    const row = rows[0]
    // The platform's own mark in the kit's logo box, the label, then the status leading the caption.
    expect(row.querySelector('[data-kit-icon="logo"] svg')).not.toBeNull()
    expect(within(row).getByText('WordPress plugin')).toBeTruthy()
    const caption = row.querySelector('p')!
    expect(caption.textContent).toBe(`Connected on 8 Dec · ${HOST}`)
    expect(caption.querySelector('[data-kit-status="live"]')?.textContent).toBe('Connected')

    const button = within(row).getByRole('button', { name: 'Disconnect the WordPress plugin connected on 8 Dec' })
    expect(button.textContent).toBe('Disconnect')
    expect(button.getAttribute('aria-haspopup')).toBe('dialog')
    // The destructive outline every Disconnect in settings opens its dialog with.
    expect(button.className).toContain('border-destructive/40')
    expect(button.className).toContain('text-destructive')
    // Drawing sends nothing.
    expect(h.revoke).not.toHaveBeenCalled()
  })

  it('draws two connections newest first, as the server lists them, in one section', async () => {
    h.list.mockResolvedValue([NEWER, OLDER])
    const { container } = render(<Harness />)
    await screen.findByRole('heading', { name: 'Connections' })
    expect(container.querySelectorAll('[data-kit-section="Connections"]')).toHaveLength(1)
    const captions = [...sectionIn(container)!.querySelectorAll('[data-kit-row] p')].map((p) => p.textContent)
    expect(captions).toEqual([`Connected on 8 Dec · ${HOST}`, `Connected on 2 Dec · ${HOST}`])
    expect(screen.getAllByRole('button', { name: /^Disconnect the WordPress plugin connected on/ }).map((b) => b.getAttribute('aria-label'))).toEqual([
      'Disconnect the WordPress plugin connected on 8 Dec',
      'Disconnect the WordPress plugin connected on 2 Dec',
    ])
  })

  it("gives a date from another year its year, on the day of the site's timezone", async () => {
    // 23:30 UTC on 3 Nov 2025 is already 4 Nov in Brussels.
    h.list.mockResolvedValue([connection({ created_at: '2025-11-03T23:30:00Z' })])
    const { container } = render(<Harness timezone="Europe/Brussels" />)
    await screen.findByRole('heading', { name: 'Connections' })
    expect(sectionIn(container)!.querySelector('[data-kit-row] p')!.textContent).toBe(`Connected on 4 Nov 2025 · ${HOST}`)
    expect(disconnectButton('4 Nov 2025')).not.toBeNull()
  })

  it('asks nothing and draws nothing for a person who may not manage integrations', async () => {
    h.list.mockResolvedValue([NEWER])
    const { container } = render(<Harness enabled={false} />)
    await act(async () => {})
    expect(h.list).not.toHaveBeenCalled()
    expect(container.querySelector('[data-kit-section]')).toBeNull()
  })
})

describe('Disconnect', () => {
  it('opens the hold dialog in its words and sends nothing; Cancel keeps the row', async () => {
    h.list.mockResolvedValue([NEWER])
    render(<Harness />)
    fireEvent.click((await screen.findByRole('button', { name: 'Disconnect the WordPress plugin connected on 8 Dec' })))
    const dialog = screen.getByRole('dialog', { name: 'Disconnect the WordPress plugin?' })
    expect(within(dialog).getByText(DIALOG_TEXT)).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: 'Hold to disconnect' })).toBeTruthy()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(disconnectButton('8 Dec')).not.toBeNull()
    expect(deferred).toHaveLength(0)
    expect(h.revoke).not.toHaveBeenCalled()
  })

  it('names the address of the connection it ends', async () => {
    h.list.mockResolvedValue([connection({ host: 'shop.example.com' })])
    render(<Harness />)
    fireEvent.click(await screen.findByRole('button', { name: 'Disconnect the WordPress plugin connected on 8 Dec' }))
    const dialog = screen.getByRole('dialog', { name: 'Disconnect the WordPress plugin?' })
    expect(within(dialog).getByText(/^Pulse still counts visits to shop\.example\.com, because/)).toBeTruthy()
  })

  it('takes the row away at once, and the section with its last row, behind the Undo bar; nothing is sent yet', async () => {
    h.list.mockResolvedValue([NEWER])
    const { container } = render(<Harness />)
    await confirmDisconnect('8 Dec')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(container.querySelector('[data-kit-section]')).toBeNull()
    expect(deferred).toHaveLength(1)
    expect(deferred[0]!.message).toBe('WordPress plugin disconnected')
    expect(h.revoke).not.toHaveBeenCalled()
  })

  it('keeps the section with the other row when one of two leaves', async () => {
    h.list.mockResolvedValue([NEWER, OLDER])
    const { container } = render(<Harness />)
    await confirmDisconnect('8 Dec')
    expect(sectionIn(container)!.querySelectorAll('[data-kit-row]')).toHaveLength(1)
    expect(disconnectButton('8 Dec')).toBeNull()
    expect(disconnectButton('2 Dec')).not.toBeNull()
  })

  it('puts the row back on Undo and never sends the revoke', async () => {
    h.list.mockResolvedValue([NEWER])
    render(<Harness />)
    await confirmDisconnect('8 Dec')
    expect(disconnectButton('8 Dec')).toBeNull()
    act(() => undoLast())
    expect(disconnectButton('8 Dec')).not.toBeNull()
    expect(screen.getByRole('heading', { name: 'Connections' })).toBeTruthy()
    expect(h.revoke).not.toHaveBeenCalled()
    expect(h.list).toHaveBeenCalledTimes(1)
  })

  it('sends the revoke when the Undo window runs out, keepalive passed through, then reads the list again', async () => {
    h.list.mockResolvedValueOnce([NEWER, OLDER]).mockResolvedValueOnce([OLDER])
    h.revoke.mockResolvedValue('ended')
    const { container } = render(<Harness />)
    await confirmDisconnect('8 Dec')
    await act(async () => {
      await commitLast({ keepalive: true })
    })
    expect(h.revoke).toHaveBeenCalledTimes(1)
    expect(h.revoke).toHaveBeenCalledWith(SITE, 'c-new', { keepalive: true })
    expect(h.list).toHaveBeenCalledTimes(2)
    expect(disconnectButton('8 Dec')).toBeNull()
    expect(sectionIn(container)!.querySelectorAll('[data-kit-row]')).toHaveLength(1)
    expect(h.toastError).not.toHaveBeenCalled()
  })

  it('says the failure in its words and puts the row back when the revoke fails', async () => {
    h.list.mockResolvedValue([NEWER])
    h.revoke.mockRejectedValueOnce(new Error('Server error'))
    render(<Harness />)
    await confirmDisconnect('8 Dec')
    await act(async () => {
      await commitLast()
    })
    expect(h.toastError).toHaveBeenCalledTimes(1)
    expect(h.toastError).toHaveBeenCalledWith("Couldn't disconnect the WordPress plugin. Try again.")
    expect(disconnectButton('8 Dec')).not.toBeNull()
  })

  it('takes a connection that had already ended as gone: no failure, and the list read again', async () => {
    h.list.mockResolvedValueOnce([NEWER]).mockResolvedValueOnce([])
    h.revoke.mockResolvedValue('already_ended')
    const { container } = render(<Harness />)
    await confirmDisconnect('8 Dec')
    await act(async () => {
      await commitLast()
    })
    expect(h.toastError).not.toHaveBeenCalled()
    expect(h.list).toHaveBeenCalledTimes(2)
    expect(container.querySelector('[data-kit-section]')).toBeNull()
  })
})

describe('A list that could not be read', () => {
  it('says so with Try again, instead of drawing it as empty, and draws the rows once a read succeeds', async () => {
    h.list.mockRejectedValueOnce(new Error('Server error')).mockResolvedValueOnce([NEWER])
    const { container } = render(<Harness />)
    await screen.findByRole('heading', { name: 'Connections' })
    const section = sectionIn(container)!
    expect(within(section).getByText(LINE)).toBeTruthy()
    expect(within(section).getByRole('alert').textContent).toContain("Couldn't load this site's connections.")
    expect(within(section).queryByRole('button', { name: /^Disconnect/ })).toBeNull()

    fireEvent.click(within(section).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('button', { name: 'Disconnect the WordPress plugin connected on 8 Dec' })).toBeTruthy()
    expect(h.list).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows the failure, never the rows it had, when the list cannot be read again after a disconnect', async () => {
    h.list.mockResolvedValueOnce([NEWER, OLDER]).mockRejectedValueOnce(new Error('Server error'))
    h.revoke.mockResolvedValue('ended')
    render(<Harness />)
    await confirmDisconnect('8 Dec')
    await act(async () => {
      await commitLast()
    })
    expect(screen.getByRole('alert').textContent).toContain("Couldn't load this site's connections.")
    expect(disconnectButton('2 Dec')).toBeNull()
    expect(disconnectButton('8 Dec')).toBeNull()
  })
})

describe('useConnectionsSettled: how long the page waits for the list', () => {
  const loading: ConnectionList = { status: 'loading' }

  it('holds the page until the first answer, then never lets it go back to waiting', () => {
    const { result, rerender } = renderHook<boolean, { list: ConnectionList }>(({ list }) => useConnectionsSettled(list, true), {
      initialProps: { list: loading },
    })
    expect(result.current).toBe(false)
    rerender({ list: { status: 'ready', connections: [] } })
    expect(result.current).toBe(true)
    rerender({ list: loading })
    expect(result.current).toBe(true)
  })

  it('does not hold the page for a list nobody asks for, or one that failed', () => {
    expect(renderHook(() => useConnectionsSettled({ status: 'off' }, false)).result.current).toBe(true)
    expect(renderHook(() => useConnectionsSettled({ status: 'failed' }, false)).result.current).toBe(true)
  })

  it('lets the page draw CONNECTIONS_WAIT_MS after the site is ready, and not before', () => {
    vi.useFakeTimers()
    const { result, rerender } = renderHook(({ ready }: { ready: boolean }) => useConnectionsSettled(loading, ready), {
      initialProps: { ready: false },
    })
    // The wait starts only once the site is there.
    act(() => vi.advanceTimersByTime(CONNECTIONS_WAIT_MS * 2))
    expect(result.current).toBe(false)
    rerender({ ready: true })
    act(() => vi.advanceTimersByTime(CONNECTIONS_WAIT_MS - 1))
    expect(result.current).toBe(false)
    act(() => vi.advanceTimersByTime(1))
    expect(result.current).toBe(true)
  })
})
