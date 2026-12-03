import React from 'react'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import Sources from '@/components/dashboard/Sources'
import Audience from '@/components/dashboard/Locations'
import TechSpecs from '@/components/dashboard/TechSpecs'
import { DashboardFrameProvider } from '@/lib/dashboard/frame'
import { CAMPAIGN_VIEW_KEY } from '@/lib/dashboard/campaignView'
import { layout, installFakeTabLayout } from './fakeTabLayout'

// ---------------------------------------------------------------------------
// The blocks' tabs on a 390 px phone (R163, 03-12-2026): every block with tabs draws them with BlockTabs, so a strip
// that does not fit is ONE menu tab named after the open view, its list holding every view; the Sources block's list
// puts its five campaign views under a "Campaigns" heading (R164). BlockTabs.test.tsx pins the control itself.
// jsdom lays nothing out: ./fakeTabLayout is a phone's widths (the Locations strip needs 427 px and has 246).
// ---------------------------------------------------------------------------

const h = vi.hoisted(() => ({
  useFullDimensionList: vi.fn(),
  useCampaignsList: vi.fn(),
}))

vi.mock('framer-motion', () => import('@/components/settings/__tests__/framer-mock'))
vi.mock('@/lib/swr/dashboard', () => ({
  useFullDimensionList: (...a: unknown[]) => h.useFullDimensionList(...a),
  useCampaignsList: (...a: unknown[]) => h.useCampaignsList(...a),
}))
vi.mock('@/components/dashboard/Cascade', () => ({
  CascadeGroup: ({ className, children }: { className?: string; children: React.ReactNode }) => <div className={className}>{children}</div>,
  CascadeRow: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  RowBar: () => <div data-testid="row-bar" />,
}))
vi.mock('@/components/dashboard/MapView', () => ({ default: () => <div data-testid="map-view" /> }))
vi.stubGlobal('IntersectionObserver', class {
  constructor(private readonly callback: (entries: Array<{ isIntersecting: boolean }>) => void) {}
  observe() { this.callback([{ isIntersecting: true }]) }
  unobserve() {}
  disconnect() {}
})

installFakeTabLayout()

const idle = { data: undefined, error: undefined, isLoading: false, mutate: vi.fn() }
const totals = { pageviews: 453, visitors: 314 }
const dateRange = { start: '2026-11-08', end: '2026-11-14' }
const referrers = ['google.com', 'linkedin.com'].map((referrer, i) => ({ referrer, pageviews: 100 - i * 10, visitors: 90 - i * 10 }))
const countries = [{ country: 'BE', pageviews: 40, visitors: 30 }, { country: 'NO', pageviews: 20, visitors: 12 }]
const browsers = [{ browser: 'Firefox', pageviews: 40, visitors: 30 }]
const campaignRows = [
  { source: 'google', medium: 'cpc', campaign: 'launch', term: '', content: '', visitors: 157, pageviews: 200, bounce_rate: null, avg_duration: null },
  { source: 'linkedin', medium: 'social', campaign: 'launch', term: '', content: '', visitors: 31, pageviews: 40, bounce_rate: null, avg_duration: null },
]

/** A block inside the frame, its header row marked as the layout's row. */
const onPhone = (ui: React.ReactElement) => {
  const out = render(<DashboardFrameProvider>{ui}</DashboardFrameProvider>)
  const wrap = document.querySelector('[data-block-tabs]') as HTMLElement
  wrap.parentElement?.setAttribute('data-row', '')
  return out
}
const wrapper = () => document.querySelector('[data-block-tabs]') as HTMLElement
const oneTab = () => {
  const radios = screen.getAllByRole('radio')
  expect(radios).toHaveLength(1)
  return radios[0]
}
const tabReads = () => {
  const seen = oneTab().cloneNode(true) as HTMLElement
  seen.querySelectorAll('.sr-only').forEach((n) => n.remove())
  return seen.textContent
}
const openList = () => fireEvent.click(oneTab().querySelector('[data-tab-menu-name]') as HTMLElement)
const listed = () => within(screen.getByRole('menu')).getAllByRole('menuitemradio').map((i) => i.textContent)
const pick = (label: string) => fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitemradio', { name: label }))
const rowNames = () =>
  [...(document.querySelector('[data-tour="dimension-card"]') as HTMLElement).children[1].querySelectorAll('.interactive-row')]
    .map((r) => r.textContent?.replace(/[\d%]+$/, '').trim())

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
  h.useFullDimensionList.mockReset().mockReturnValue(idle)
  h.useCampaignsList.mockReset().mockReturnValue({ data: campaignRows, error: undefined, isLoading: false, mutate: vi.fn() })
})

describe('every block with tabs draws them with BlockTabs, and no block scrolls its own strip any more', () => {
  const BLOCKS = [
    'components/dashboard/Sources.tsx',
    'components/dashboard/Locations.tsx',
    'components/dashboard/ContentStats.tsx',
    'components/dashboard/TechSpecs.tsx',
    'components/dashboard/ContentSignals.tsx',
    'components/dashboard/events/EventsBlock.tsx',
    'components/dashboard/events/EventProperties.tsx',
    'components/dashboard/bottom/ConversionBlock.tsx',
    'components/dashboard/bottom/WeekHeat.tsx',
  ]
  it.each(BLOCKS)('%s', (file) => {
    const src = readFileSync(join(process.cwd(), file), 'utf8')
    expect(src).toContain("import { BlockTabs } from '@/components/dashboard/BlockTabs'")
    expect(src).toMatch(/<BlockTabs\b/)
    expect(src).not.toMatch(/<Switcher\b/)
    expect(src).not.toContain('overflow-x-auto scrollbar-hide')
  })

  it('no other dashboard file keeps a strip of tabs that scrolls on its own', () => {
    const files: string[] = []
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name)
        if (statSync(path).isDirectory()) {
          if (name !== '__tests__') walk(path)
        } else if (name.endsWith('.tsx') && name !== 'BlockTabs.tsx') files.push(path)
      }
    }
    walk(join(process.cwd(), 'components/dashboard'))
    const scrolling = files.filter((f) => {
      const src = readFileSync(f, 'utf8')
      return src.includes('overflow-x-auto scrollbar-hide') && /<Switcher\b/.test(src)
    })
    expect(scrolling).toEqual([])
  })
})

describe('Locations on a phone: one menu tab, every view in its list', () => {
  const block = () => <Audience countries={countries} cities={[]} regions={[]} languages={[]} timezones={[]} siteId="site-1" dateRange={dateRange} totals={totals} />

  it('is one tab reading the open view, with no strip left to scroll', () => {
    onPhone(block())
    expect(wrapper().getAttribute('data-block-tabs')).toBe('menu')
    expect(tabReads()).toBe('Countries')
    expect(screen.getByRole('radiogroup').getAttribute('aria-label')).toBe('Audience view')
  })

  it('lists all six views, the open one ticked, and a pick opens that view', () => {
    onPhone(block())
    openList()
    expect(listed()).toEqual(['Map', 'Countries', 'Regions', 'Cities', 'Languages', 'Timezones'])
    expect(within(screen.getByRole('menu')).getByRole('menuitemradio', { name: 'Countries' }).getAttribute('aria-checked')).toBe('true')
    pick('Timezones')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(tabReads()).toBe('Timezones')
  })

  it('keeps its strip where the strip fits (a laptop)', () => {
    layout.strip = 427
    layout.slot = 600
    onPhone(block())
    expect(wrapper().getAttribute('data-block-tabs')).toBe('strip')
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['Map', 'Countries', 'Regions', 'Cities', 'Languages', 'Timezones'])
  })
})

describe('Technology on a phone: its last tab is in the list', () => {
  it('lists Screens beside the other three', () => {
    layout.strip = 276
    onPhone(<TechSpecs browsers={browsers} os={[]} devices={[]} screenResolutions={[]} siteId="site-1" dateRange={dateRange} totals={totals} />)
    expect(tabReads()).toBe('Browsers')
    openList()
    expect(listed()).toEqual(['Browsers', 'OS', 'Devices', 'Screens'])
  })
})

describe('Sources on a phone: Referrers, Channels, then the campaign views under a heading (R164)', () => {
  const block = () => <Sources referrers={referrers} siteId="site-1" dateRange={dateRange} totals={totals} />

  it('is one tab reading the open view', () => {
    layout.strip = 277
    onPhone(block())
    expect(tabReads()).toBe('Referrers')
    expect(screen.getByRole('radiogroup').getAttribute('aria-label')).toBe('Sources view')
  })

  it('lists Referrers and Channels, then "Campaigns" over its five views; the heading is no view', () => {
    layout.strip = 277
    onPhone(block())
    openList()
    expect(listed()).toEqual(['Referrers', 'Channels', 'Source', 'Medium', 'Campaign', 'Term', 'Content'])
    const group = within(screen.getByRole('menu')).getByRole('group', { name: 'Campaigns' })
    expect(within(group).getAllByRole('menuitemradio').map((i) => i.textContent)).toEqual(['Source', 'Medium', 'Campaign', 'Term', 'Content'])
    expect((group.querySelector('[data-tab-menu-heading]') as HTMLElement).textContent).toBe('Campaigns')
  })

  it('a campaign view picked from the list opens the Campaigns view on it, names it on the tab and is remembered', () => {
    layout.strip = 277
    onPhone(block())
    openList()
    pick('Medium')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(tabReads()).toBe('Medium')
    expect(rowNames()).toEqual(['cpc', 'social'])
    expect(window.localStorage.getItem(CAMPAIGN_VIEW_KEY)).toBe('medium')
    // The list ticks it, under its heading.
    openList()
    const group = within(screen.getByRole('menu')).getByRole('group', { name: 'Campaigns' })
    expect(within(group).getByRole('menuitemradio', { name: 'Medium' }).getAttribute('aria-checked')).toBe('true')
  })

  it('Referrers picked from the list after a campaign view opens the referrers again', () => {
    layout.strip = 277
    onPhone(block())
    openList()
    pick('Medium')
    openList()
    pick('Referrers')
    expect(tabReads()).toBe('Referrers')
    expect(rowNames()).toEqual(['Google', 'LinkedIn'])
  })

  it('where the strip fits it is the three tabs, its Campaigns tab still the menu of its five views', () => {
    layout.strip = 277
    layout.slot = 600
    onPhone(block())
    expect(wrapper().getAttribute('data-block-tabs')).toBe('strip')
    expect(screen.getAllByRole('radio')).toHaveLength(3)
    expect(screen.getAllByRole('radio')[2].querySelector('[data-tab-menu-caret]')).not.toBeNull()
  })
})
