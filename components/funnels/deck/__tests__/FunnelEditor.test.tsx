import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'

// The beta Funnels page's popup (R154, R155: a card for each step). What this pins:
//   - creating opens two blank steps under the ready-made funnels from the site's own data, and a press on one fills
//     in the name and the steps (R141 (6)); the line goes once the funnel is no longer blank;
//   - a save sends the steps as the API stores them (names for the reader, a link step as outbound_link), then closes;
//   - a save with gaps says what is missing on the field itself, and an error stays on its card when another card is
//     removed (F12);
//   - the arrows swap two cards; Add filter shows on an event step only; an outbound step says where to turn outbound
//     links on when the site has them off (R141 (5));
//   - a measurement the editor no longer needs is cancelled (F13);
//   - editing: Save changes, and Delete funnel closes the popup and asks the page's own question.

vi.mock('@/components/ui/dialog', () => ({
  Dialog: ({ children, open }: { children: React.ReactNode; open: boolean }) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children }: { children: React.ReactNode }) => <div data-testid="dialog-content">{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
}))
vi.mock('@/components/dashboard/MetricInfoTip', () => ({ TermInfoTip: () => null }))
vi.mock('@/lib/api/stats', () => ({
  getTopPages: vi.fn(async () => [{ path: '/', pageviews: 100 }, { path: '/pricing', pageviews: 40 }]),
  getGoalStats: vi.fn(async () => [{ event_name: 'outbound_link', count: 50 }, { event_name: 'signup', display_name: 'Signed up', count: 12 }]),
  getEventPropertyValues: vi.fn(async () => [{ value: 'https://www.strava.com/x', count: 5 }, { value: 'https://strava.com/y', count: 3 }]),
}))
vi.mock('@/lib/api/journeys', () => ({
  getJourneyFlow: vi.fn(async () => ({
    depth: 3,
    total_sessions: 10,
    columns: [
      { total_sessions: 10, pages: 1, top: [['/', 10]], other_sessions: 0, other_pages: 0 },
      { total_sessions: 6, pages: 1, top: [['/pricing', 6]], other_sessions: 0, other_pages: 0 },
      { total_sessions: 0, pages: 0, top: [], other_sessions: 0, other_pages: 0 },
    ],
    links: [[0, 0, 0, 6]],
  })),
}))
const signals: AbortSignal[] = []
vi.mock('@/lib/api/funnels', () => ({
  previewFunnel: vi.fn(async (_site: string, steps: unknown[], _s: string, _e: string, _p: string | undefined, signal?: AbortSignal) => {
    if (signal) signals.push(signal)
    return { funnel_id: 'preview', steps: steps.map((_, i) => ({ step: {}, visitors: i === 0 ? 120 : 30, dropoff: null, conversion: null, exit_pages: [] })) }
  }),
}))

import FunnelEditor from '../FunnelEditor'

const RANGE = { start: '2026-11-03', end: '2026-12-02' }
const FUNNEL = {
  id: 'f1', site_id: 'site-1', name: 'Bike purchase', description: 'kept', created_at: '', updated_at: '',
  steps: [
    { order: 0, name: 'Browsed bikes', category: 'page' as const, type: 'contains', value: '/bikes/' },
    { order: 1, name: 'Added to cart', category: 'event' as const, type: 'exact', value: 'add_to_cart' },
    { order: 2, name: 'Went to strava.com', category: 'event' as const, type: 'exact', value: 'outbound_link', property_filters: [{ key: 'url', operator: 'contains' as const, value: 'strava.com' }] },
  ],
}

function renderEditor(props: Partial<React.ComponentProps<typeof FunnelEditor>> = {}) {
  const onSubmit = vi.fn(async () => {})
  const onClose = vi.fn()
  const onDelete = vi.fn()
  render(<FunnelEditor isOpen siteId="site-1" dateRange={RANGE} onClose={onClose} onSubmit={onSubmit} onDelete={onDelete} {...props} />)
  return { onSubmit, onClose, onDelete }
}
const cards = () => document.querySelectorAll('[data-editor-card]')
const cardAt = (i: number) => document.querySelector(`[data-editor-card="${i}"]`) as HTMLElement
const valueOf = (i: number) => within(cardAt(i)).getByLabelText('Value') as HTMLInputElement

beforeEach(() => {
  signals.length = 0
  // "From 3 Nov to 2 Dec" carries no year only while that year lasts, so the clock stands on the range's last day. Only
  // the clock: findBy needs real timers.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-02T10:00:00Z') })
})
afterEach(() => { vi.useRealTimers() })

// Rendering the dialog's controls is slow under the full suite's load: 20 s, as the old popup's test allows.
describe('FunnelEditor, creating', { timeout: 20_000 }, () => {
  it('opens two blank steps under the ready-made funnels, and a press on one fills the funnel in', async () => {
    renderEditor()
    expect(screen.getByRole('heading', { name: 'Create funnel' })).toBeTruthy()
    expect(cards()).toHaveLength(2)
    const line = await screen.findByText('Start from', {}, { timeout: 5000 })
    const offers = within(line.parentElement as HTMLElement).getAllByRole('button').map((b) => b.textContent)
    expect(offers).toEqual(['Home → Pricing', 'Home → Signed up'])
    fireEvent.click(screen.getByRole('button', { name: 'Home → Signed up' }))
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Home → Signed up')
    expect(cards()).toHaveLength(2)
    expect(valueOf(0).value).toBe('/')
    expect(valueOf(1).value).toBe('signup')
    expect(screen.queryByText('Start from')).toBeNull()
  })

  it('saves the steps as the API stores them, then closes', async () => {
    const { onSubmit, onClose } = renderEditor()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '  Pricing to signup ' } })
    fireEvent.change(valueOf(0), { target: { value: ' /pricing' } })
    // A link address typed into a Page step: the step says so at once, and the save stops on it.
    fireEvent.change(valueOf(1), { target: { value: 'https://www.strava.com/routes' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create funnel' }))
    expect(await within(cardAt(1)).findByText('A page address starts with a slash, as in /pricing.')).toBeTruthy()
    expect(onSubmit).not.toHaveBeenCalled()
    fireEvent.change(valueOf(1), { target: { value: '/signup' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create funnel' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit).toHaveBeenCalledWith({ name: 'Pricing to signup', description: '', steps: [
      { name: 'Pricing', category: 'page', type: 'exact', value: '/pricing' },
      { name: 'Signup', category: 'page', type: 'exact', value: '/signup' },
    ], visits: [] })
    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('says what is missing on the field itself, and an error stays on its card when another card goes (F12)', async () => {
    renderEditor()
    fireEvent.click(screen.getByRole('button', { name: 'Add step' }))
    expect(cards()).toHaveLength(3)
    fireEvent.change(valueOf(0), { target: { value: '/a' } })
    fireEvent.change(valueOf(2), { target: { value: '/c' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create funnel' }))
    expect(await screen.findByText('Give the funnel a name.')).toBeTruthy()
    expect(within(cardAt(1)).getByText('Enter a page address, such as /pricing.')).toBeTruthy()
    // Remove the FIRST card: the blank card moves up to the first place, and its error moves with it.
    fireEvent.click(within(cardAt(0)).getByRole('button', { name: 'Remove step 1' }))
    expect(cards()).toHaveLength(2)
    expect(valueOf(0).value).toBe('')
    expect(within(cardAt(0)).getByText('Enter a page address, such as /pricing.')).toBeTruthy()
    expect(within(cardAt(1)).queryByText('Enter a page address, such as /pricing.')).toBeNull()
    // Two cards left: the bin is off, a funnel needs two steps.
    expect((within(cardAt(0)).getByRole('button', { name: 'Remove step 1' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('cancels a measurement the editor no longer needs (F13)', async () => {
    renderEditor()
    fireEvent.change(valueOf(0), { target: { value: '/a' } })
    fireEvent.change(valueOf(1), { target: { value: '/b' } })
    await waitFor(() => expect(signals).toHaveLength(1), { timeout: 3000 })
    expect(await screen.findByText(/From 3 Nov to 2 Dec,/)).toBeTruthy()
    expect(signals[0].aborted).toBe(false)
    fireEvent.change(valueOf(1), { target: { value: '/c' } })
    expect(signals[0].aborted).toBe(true)
    await waitFor(() => expect(signals).toHaveLength(2), { timeout: 3000 })
  })
})

describe('FunnelEditor, editing', { timeout: 20_000 }, () => {
  it('shows the funnel as cards: an event step with Add filter, an outbound step, the note when links are off', async () => {
    renderEditor({ initialData: FUNNEL, outboundOn: false })
    expect(screen.getByRole('heading', { name: 'Edit funnel' })).toBeTruthy()
    expect(screen.queryByText('Start from')).toBeNull()
    expect(cards()).toHaveLength(3)
    expect(valueOf(0).value).toBe('/bikes/')
    expect(valueOf(2).value).toBe('strava.com')
    expect(within(cardAt(0)).queryByRole('button', { name: 'Add filter' })).toBeNull()
    expect(within(cardAt(1)).getByRole('button', { name: 'Add filter' })).toBeTruthy()
    expect(within(cardAt(2)).queryByRole('button', { name: 'Add filter' })).toBeNull()
    expect(within(cardAt(2)).getByText(/Outbound links are off for this site/)).toBeTruthy()
    fireEvent.click(within(cardAt(1)).getByRole('button', { name: 'Add filter' }))
    expect(within(cardAt(1)).getByLabelText('Property')).toBeTruthy()
  })

  it('swaps two cards with the arrows and saves the order, the description kept', async () => {
    const { onSubmit } = renderEditor({ initialData: FUNNEL })
    expect((within(cardAt(0)).getByRole('button', { name: 'Move step 1 up' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(within(cardAt(0)).getByRole('button', { name: 'Move step 1 down' }))
    expect(valueOf(0).value).toBe('add_to_cart')
    expect(valueOf(1).value).toBe('/bikes/')
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    const sent = (onSubmit.mock.calls[0] as unknown as [{ description: string; steps: { value: string; property_filters?: unknown }[] }])[0]
    expect(sent.description).toBe('kept')
    expect(sent.steps.map((s) => s.value)).toEqual(['add_to_cart', '/bikes/', 'outbound_link'])
    expect(sent.steps[2].property_filters).toEqual([{ key: 'url', operator: 'contains', value: 'strava.com' }])
  })

  it('Delete funnel closes the popup and asks the page', () => {
    const { onClose, onDelete } = renderEditor({ initialData: FUNNEL })
    fireEvent.click(screen.getByRole('button', { name: 'Delete funnel' }))
    expect(onClose).toHaveBeenCalled()
    expect(onDelete).toHaveBeenCalled()
  })
})
