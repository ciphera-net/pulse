import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react'

// The drop-off pane's "View journeys from here" link (PUL-34): it goes to the Journeys page
// of the scope the funnel is drawn in, and only when that scope shares Journeys. A link to a
// page the site's owner did not share would end on "not available".
//
// The breakdown pane's rows (30-11-2026): named as the dashboard names each value, and a press
// filters the page by a row's stored values, as the dashboard's blocks do.

// jsdom has no ResizeObserver (the panes' height morph measures with one).
vi.stubGlobal('ResizeObserver', class {
  observe() {}
  unobserve() {}
  disconnect() {}
})

const h = vi.hoisted(() => ({ entries: [] as { value: string; visitors: number | null; entrants: number; conversion: number | null }[] }))
vi.mock('@/lib/swr/dashboard', () => ({
  useFunnelBreakdown: () => ({ data: { entries: h.entries }, error: undefined, isLoading: false, mutate: vi.fn() }),
}))
vi.mock('@/lib/utils/icons', async (importOriginal) => ({ ...(await importOriginal<object>()), getFilterValueIcon: () => null }))
vi.mock('@/components/ui/compact-number', () => ({ CompactNumber: ({ value }: { value: number | null }) => <span>{value}</span> }))
vi.mock('@/components/ui/select', () => ({
  default: ({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) => (
    <select data-testid="select" value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  ),
}))
vi.mock('@/components/dashboard/MetricInfoTip', () => ({ TermInfoTip: () => null }))
vi.mock('@/components/funnels/FunnelColumns', () => ({ formatFunnelPct: (v: number) => `${v}%` }))
vi.mock('framer-motion', () => ({
  motion: { div: ({ children, className }: { children?: React.ReactNode; className?: string }) => <div className={className}>{children}</div> },
}))

import { FunnelStepStrip, breakdownRows } from '../FunnelStepStrip'
import { SITE_PAGES, SiteScopeProvider, memberScope, type SiteScope } from '@/lib/scope/SiteScope'
import type { FunnelStepStats } from '@/lib/api/funnels'

afterEach(() => {
  cleanup()
  h.entries = []
})

const member = memberScope('site-1')
const demo: SiteScope = {
  siteId: 'demo-site', mode: 'public', basePath: '/demo', pages: SITE_PAGES, demo: true, fidelity: 'full',
}
const demoWithoutJourneys: SiteScope = { ...demo, pages: ['dashboard', 'funnels'] }

const step = (over: Partial<FunnelStepStats['step']> & { visitors?: number } = {}): FunnelStepStats => ({
  step: { order: 0, name: 'Pricing', value: '/pricing', type: 'exact', category: 'page', ...over },
  visitors: over.visitors ?? 100,
  dropoff: null,
  conversion: 100,
  exit_pages: [{ path: '/blog', visitors: 30 }],
})

const renderStrip = (scope: SiteScope, steps: FunnelStepStats[]) =>
  render(
    <SiteScopeProvider scope={scope}>
      <FunnelStepStrip
        siteId={scope.siteId}
        funnelId="f1"
        steps={steps}
        selectedStep={1}
        dateRange={{ start: '2026-07-27', end: '2026-08-26' }}
      />
    </SiteScopeProvider>,
  )

const TWO_STEPS = [step(), step({ order: 1, name: 'Signup', value: '/signup', visitors: 40 })]

describe('FunnelStepStrip: View journeys from here', () => {
  it('links into the member\'s Journeys page, entering at the step\'s page', () => {
    renderStrip(member, TWO_STEPS)
    expect(screen.getByRole('link', { name: /View journeys from here/ })).toHaveAttribute(
      'href',
      '/sites/site-1/journeys?entry=%2Fpricing',
    )
  })

  it('links into the demo\'s own Journeys page', () => {
    renderStrip(demo, TWO_STEPS)
    expect(screen.getByRole('link', { name: /View journeys from here/ })).toHaveAttribute(
      'href',
      '/demo/journeys?entry=%2Fpricing',
    )
  })

  it('offers no link into a Journeys page the scope does not share', () => {
    renderStrip(demoWithoutJourneys, TWO_STEPS)
    expect(screen.queryByRole('link')).toBeNull()
    // The rest of the pane is unaffected.
    expect(screen.getByText('/blog')).toBeInTheDocument()
  })

  it.each([
    ['an event step', step({ category: 'event', value: 'signup' })],
    ['a step matched by substring', step({ type: 'contains' })],
    ['a step matched by regex', step({ type: 'regex' })],
  ])('offers no link for %s, in any scope', (_name, first) => {
    renderStrip(demo, [first, step({ order: 1, value: '/signup', visitors: 40 })])
    expect(screen.queryByRole('link')).toBeNull()
  })
})

describe('FunnelStepStrip: the breakdown\'s rows', () => {
  const entry = (value: string, visitors: number, entrants: number) => ({ value, visitors, entrants, conversion: (visitors / entrants) * 100 })
  /** The breakdown pane: its header's label, the header, the pane. */
  const breakdown = () => screen.getByText('Breakdown · funnel conversion').parentElement?.parentElement as HTMLElement
  const showBreakdown = (onFilter?: (f: unknown) => void, dimension?: string) => {
    render(
      <SiteScopeProvider scope={member}>
        <FunnelStepStrip siteId="site-1" funnelId="f1" steps={TWO_STEPS} selectedStep={1} dateRange={{ start: '2026-11-01', end: '2026-11-30' }} onFilter={onFilter} />
      </SiteScopeProvider>,
    )
    if (dimension) fireEvent.change(within(breakdown()).getByTestId('select'), { target: { value: dimension } })
  }

  it('names each value as the dashboard does, and a press filters the page by the stored value', () => {
    h.entries = [entry('desktop', 10, 100), entry('mobile', 3, 60)]
    const onFilter = vi.fn()
    showBreakdown(onFilter)
    const desktop = within(breakdown()).getByRole('button', { name: /Desktop/ })
    expect(desktop.getAttribute('type')).toBe('button')
    expect(desktop.className).toContain('interactive-row')
    expect(within(breakdown()).getByRole('button', { name: /Mobile/ })).toBeInTheDocument()
    expect(within(breakdown()).queryByText('desktop')).toBeNull()
    fireEvent.click(desktop)
    expect(onFilter).toHaveBeenCalledWith({ dimension: 'device', operator: 'is', values: ['desktop'] })
  })

  it('names a country and filters by its code', () => {
    h.entries = [entry('BE', 4, 20)]
    const onFilter = vi.fn()
    showBreakdown(onFilter, 'country')
    fireEvent.click(within(breakdown()).getByRole('button', { name: /Belgium/ }))
    expect(onFilter).toHaveBeenCalledWith({ dimension: 'country', operator: 'is', values: ['BE'] })
  })

  it('draws stored values that read the same as one row, which filters by all of them', () => {
    h.entries = [entry('mobile', 3, 60), entry('desktop', 2, 10), entry('Mobile', 1, 20)]
    const onFilter = vi.fn()
    showBreakdown(onFilter)
    const rows = within(breakdown()).getAllByRole('button')
    expect(rows.map((r) => r.querySelector('[title]')?.textContent)).toEqual(['Mobile', 'Desktop'])
    // 4 of 80 entrants: the merged row's own conversion.
    expect(rows[0].textContent).toContain('5% conv')
    fireEvent.click(rows[0])
    expect(onFilter).toHaveBeenCalledWith({ dimension: 'device', operator: 'is', values: ['mobile', 'Mobile'] })
  })

  it('filters by an entry event as the Events block does, and never by a pageview, which the server refuses', () => {
    h.entries = [entry('pageview', 5, 50), entry('add_to_cart', 2, 8)]
    const onFilter = vi.fn()
    showBreakdown(onFilter, 'event_name')
    expect(within(breakdown()).queryByRole('button', { name: /Pageview/ })).toBeNull()
    expect(within(breakdown()).getByText('Pageview')).toBeInTheDocument()
    fireEvent.click(within(breakdown()).getByRole('button', { name: /Add to cart/ }))
    expect(onFilter).toHaveBeenCalledWith({ dimension: 'event', operator: 'is', values: ['add_to_cart'] })
  })

  it('keeps plain the rows a filter would not count: a referrer, a visit with no value', () => {
    h.entries = [entry('google.com', 4, 20), entry('(unknown)', 1, 9)]
    showBreakdown(vi.fn(), 'referrer')
    expect(within(breakdown()).queryAllByRole('button')).toEqual([])
    expect(within(breakdown()).getByText('Google')).toBeInTheDocument()
    cleanup()
    h.entries = [entry('desktop', 4, 20), entry('(unknown)', 1, 9)]
    showBreakdown(vi.fn())
    expect(within(breakdown()).getAllByRole('button').map((r) => r.querySelector('[title]')?.textContent)).toEqual(['Desktop'])
  })

  it('draws no button where the page cannot filter', () => {
    h.entries = [entry('desktop', 10, 100)]
    showBreakdown(undefined)
    expect(within(breakdown()).queryAllByRole('button')).toEqual([])
    expect(within(breakdown()).getByText('Desktop')).toBeInTheDocument()
  })
})

describe('breakdownRows', () => {
  it('keeps the server\'s rows and order when nothing reads the same', () => {
    const entries = [{ value: 'mobile', visitors: 3, entrants: 60, conversion: 5 }, { value: 'desktop', visitors: 2, entrants: 10, conversion: 20 }]
    expect(breakdownRows('device', entries)).toEqual([
      { name: 'Mobile', value: 'mobile', values: ['mobile'], visitors: 3, entrants: 60, conversion: 5 },
      { name: 'Desktop', value: 'desktop', values: ['desktop'], visitors: 2, entrants: 10, conversion: 20 },
    ])
  })

  it('adds up the parts of a merged row and ranks it again by its visitors', () => {
    const rows = breakdownRows('device', [
      { value: 'desktop', visitors: 3, entrants: 10, conversion: 30 },
      { value: 'mobile', visitors: 2, entrants: 40, conversion: 5 },
      { value: 'Mobile', visitors: 2, entrants: 10, conversion: 20 },
    ])
    expect(rows.map((r) => [r.name, r.visitors, r.entrants, r.conversion, r.values])).toEqual([
      ['Mobile', 4, 50, 8, ['mobile', 'Mobile']],
      ['Desktop', 3, 10, 30, ['desktop']],
    ])
  })
})
