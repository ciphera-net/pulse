import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'

// The popup's Visits card (R177, 03-12-2026: a funnel can count only some visits, such as the ones from Google Ads).
// What this pins:
//   - a new funnel counts every visit and sends visits: []; "Only some visits" opens one condition, and a save with a
//     condition left empty says so in the card and sends nothing (never a condition dropped in silence);
//   - a filled condition is sent with the save and measured by the preview (previewFunnel's visits);
//   - editing a funnel with visits shows its conditions, sends them back, and All visits sends [];
//   - Start from offers only the saved filters a funnel can keep as they are (every field a visit's, all to hold, one
//     value each), and a press fills the rows;
//   - every list of the popup carries its icons (R177): the Visits list, a condition's field and operator, a step's
//     type and operator.

// jsdom has no scrollIntoView; the Select keeps its highlighted option in view with it.
Element.prototype.scrollIntoView = vi.fn()

vi.mock('@/components/ui/dialog', () => ({
  Dialog: ({ children, open }: { children: React.ReactNode; open: boolean }) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children }: { children: React.ReactNode }) => <div data-testid="dialog-content">{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
}))
vi.mock('@/components/dashboard/MetricInfoTip', () => ({ TermInfoTip: () => null }))
vi.mock('@/lib/api/stats', () => ({
  getTopPages: vi.fn(async () => [{ path: '/', pageviews: 100 }, { path: '/pricing', pageviews: 40 }]),
  getGoalStats: vi.fn(async () => [{ event_name: 'signup', count: 12 }]),
  getEventPropertyValues: vi.fn(async () => []),
}))
vi.mock('@/lib/api/journeys', () => ({ getJourneyFlow: vi.fn(async () => null) }))
const previews: unknown[][] = []
vi.mock('@/lib/api/funnels', () => ({
  previewFunnel: vi.fn(async (...args: unknown[]) => {
    previews.push(args)
    const steps = args[1] as unknown[]
    return { funnel_id: 'preview', steps: steps.map((_, i) => ({ step: {}, visitors: i === 0 ? 120 : 30, dropoff: null, conversion: null, exit_pages: [] })) }
  }),
}))
// The field's values, as the filter box reads them.
vi.mock('@/lib/hooks/useFilterSuggestions', () => ({
  useFilterSuggestions: () => async () => [{ value: 'google', label: 'google', count: 90 }, { value: 'newsletter', label: 'newsletter', count: 20 }],
}))
// The site's saved filters: one a funnel can keep, one with a page (a step's business), one "match any".
vi.mock('@/lib/swr/savedFilters', () => ({
  useSavedFilters: () => ({
    on: true,
    canEdit: true,
    sets: [
      { id: 's1', name: 'Google Ads', mode: 'all', filters: [{ dimension: 'utm_source', operator: 'is', values: ['google'] }, { dimension: 'utm_medium', operator: 'is', values: ['cpc'] }] },
      { id: 's2', name: 'Pricing readers', mode: 'all', filters: [{ dimension: 'page', operator: 'is', values: ['/pricing'] }] },
      { id: 's3', name: 'Ads anywhere', mode: 'any', filters: [{ dimension: 'utm_source', operator: 'is', values: ['google'] }, { dimension: 'utm_source', operator: 'is', values: ['bing'] }] },
    ],
    save: vi.fn(),
    remove: vi.fn(),
  }),
}))

import FunnelEditor from '../FunnelEditor'

const RANGE = { start: '2026-11-03', end: '2026-12-02' }
const STEPS = [
  { order: 0, name: 'Home', category: 'page' as const, type: 'exact', value: '/' },
  { order: 1, name: 'Pricing', category: 'page' as const, type: 'exact', value: '/pricing' },
]
const ADS = [
  { dimension: 'utm_source', operator: 'is' as const, values: ['google'] },
  { dimension: 'utm_medium', operator: 'is' as const, values: ['cpc'] },
]

function renderEditor(props: Partial<React.ComponentProps<typeof FunnelEditor>> = {}) {
  const onSubmit = vi.fn(async () => {})
  const onClose = vi.fn()
  render(<FunnelEditor isOpen onClose={onClose} onSubmit={onSubmit} siteId="site-1" dateRange={RANGE} {...props} />)
  return { onSubmit, onClose }
}

/** Opens a list (a Select's trigger) and presses one of its options. */
function pick(trigger: HTMLElement, option: string) {
  fireEvent.click(trigger)
  fireEvent.click(screen.getByRole('option', { name: option }))
}
const card = () => screen.getByText('Visits').closest('[data-editor-visits]') as HTMLElement
const visitsList = () => within(card()).getAllByRole('button').find((b) => b.getAttribute('aria-haspopup') === 'listbox')!

beforeEach(() => { previews.length = 0 })

describe('FunnelEditor: the Visits card', () => {
  it('a new funnel counts every visit, and a condition left empty is said, never sent', async () => {
    const { onSubmit } = renderEditor({ prefill: { name: 'Home to pricing', steps: STEPS } })
    expect(within(card()).getByText('The funnel counts every visit.')).toBeTruthy()
    pick(visitsList(), 'Only some visits')
    expect(card().querySelectorAll('[data-editor-visit-condition]').length).toBe(1)
    fireEvent.click(screen.getByRole('button', { name: 'Create funnel' }))
    await waitFor(() => expect(within(card()).getByText('Every condition needs a value, or choose All visits.')).toBeTruthy())
    expect(onSubmit).not.toHaveBeenCalled()
    pick(visitsList(), 'All visits')
    fireEvent.click(screen.getByRole('button', { name: 'Create funnel' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect((onSubmit.mock.calls[0] as unknown[])[0]).toMatchObject({ name: 'Home to pricing', visits: [] })
  })

  it('a filled condition is saved and measured', async () => {
    const { onSubmit } = renderEditor({ prefill: { name: 'Home to pricing', steps: STEPS } })
    pick(visitsList(), 'Only some visits')
    fireEvent.change(screen.getByLabelText('Value', { selector: '#funnel-editor-visit-0' }), { target: { value: ' google ' } })
    await waitFor(() => expect(previews.some((p) => JSON.stringify(p[6]) === JSON.stringify([{ dimension: 'utm_source', operator: 'is', values: ['google'] }]))).toBe(true), { timeout: 3000 })
    fireEvent.click(screen.getByRole('button', { name: 'Create funnel' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect((onSubmit.mock.calls[0] as unknown[])[0]).toMatchObject({ visits: [{ dimension: 'utm_source', operator: 'is', values: ['google'] }] })
  })

  it('editing shows the funnel\'s conditions, sends them back, and All visits sends none', async () => {
    const funnel = { id: 'f1', site_id: 'site-1', name: 'Google Ads: pricing', description: '', created_at: '', updated_at: '', steps: STEPS, visits: ADS }
    const first = renderEditor({ initialData: funnel })
    expect(card().querySelectorAll('[data-editor-visit-condition]').length).toBe(2)
    expect((screen.getByLabelText('Value', { selector: '#funnel-editor-visit-1' }) as HTMLInputElement).value).toBe('cpc')
    // A funnel that has conditions is not offered a saved filter to start from.
    expect(card().querySelector('[data-editor-visits-start]')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(first.onSubmit).toHaveBeenCalledTimes(1))
    expect((first.onSubmit.mock.calls[0] as unknown[])[0]).toMatchObject({ visits: ADS })
    pick(visitsList(), 'All visits')
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(first.onSubmit).toHaveBeenCalledTimes(2))
    expect((first.onSubmit.mock.calls[1] as unknown[])[0]).toMatchObject({ visits: [] })
  })

  it('Start from offers only the saved filters a funnel can keep as they are, and fills the rows', () => {
    renderEditor({ prefill: { name: 'Home to pricing', steps: STEPS } })
    pick(visitsList(), 'Only some visits')
    const start = card().querySelector('[data-editor-visits-start]') as HTMLElement
    expect([...start.querySelectorAll('[data-editor-visits-saved]')].map((b) => b.getAttribute('data-editor-visits-saved'))).toEqual(['Google Ads'])
    fireEvent.click(within(start).getByRole('button', { name: 'Google Ads' }))
    expect(card().querySelectorAll('[data-editor-visit-condition]').length).toBe(2)
    expect((screen.getByLabelText('Value', { selector: '#funnel-editor-visit-0' }) as HTMLInputElement).value).toBe('google')
  })

  it('every list of the popup carries its icons (R177)', () => {
    renderEditor({ initialData: { id: 'f1', site_id: 'site-1', name: 'Google Ads: pricing', description: '', created_at: '', updated_at: '', steps: STEPS, visits: ADS } })
    const lists: [string, HTMLElement][] = [
      ['Visits', visitsList()],
      ['a condition\'s field', within(card().querySelector('[data-editor-visit-condition="0"]') as HTMLElement).getAllByRole('button').find((b) => b.getAttribute('aria-haspopup') === 'listbox')!],
      ['a step\'s type', within(document.querySelector('[data-editor-type="0"]') as HTMLElement).getByRole('button')],
      ['a step\'s operator', within(document.querySelector('[data-editor-operator="0"]') as HTMLElement).getByRole('button')],
    ]
    for (const [name, trigger] of lists) {
      expect(trigger.querySelector('[aria-hidden="true"] svg'), `${name}: the closed list shows its option's icon`).not.toBeNull()
      fireEvent.click(trigger)
      const options = screen.getAllByRole('option')
      expect(options.length, name).toBeGreaterThan(1)
      for (const o of options) expect(o.querySelector('[aria-hidden="true"] svg'), `${name}: ${o.textContent}`).not.toBeNull()
      fireEvent.keyDown(trigger, { key: 'Escape' })
      fireEvent.click(trigger)
    }
  })
})
