import React, { useState } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { BlockTabs, roomOf, type BlockTabsMenu } from '@/components/dashboard/BlockTabs'
import { FakeResizeObserver, layout, resized, installFakeTabLayout } from './fakeTabLayout'

// ---------------------------------------------------------------------------
// A block's tabs on a phone (R163, 03-12-2026): the strip where it fits, ONE menu tab named after the open view
// where it does not, its list holding every view (and, for the Sources block, the campaign views under a heading:
// R164). The blocks' own wiring is pinned in block-tabs-blocks.test.tsx; this file pins the control by itself.
//
// jsdom lays nothing out, so the layout is a fake one (./fakeTabLayout): the full strip's width, the one tab's, the
// slot the strip has in its header, and the header's own width. ResizeObserver is a fake the tests fire by hand.
// ---------------------------------------------------------------------------

vi.mock('framer-motion', () => import('@/components/settings/__tests__/framer-mock'))

const VIEWS = ['Map', 'Countries', 'Regions', 'Cities', 'Languages', 'Timezones']
const TABS = VIEWS.map((label) => ({ value: label.toLowerCase(), label }))

installFakeTabLayout()

function Block({ onChange, menu, tabs = TABS, initial = 'countries' }: {
  onChange?: (v: string) => void
  menu?: BlockTabsMenu
  tabs?: { value: string; label: string }[]
  initial?: string
}) {
  const [value, setValue] = useState(initial)
  return (
    <div data-row="">
      <BlockTabs
        aria-label="Audience view"
        tabs={tabs}
        value={value}
        onChange={(v) => {
          onChange?.(v)
          setValue(v)
        }}
        menu={menu}
      />
    </div>
  )
}

const wrapper = () => document.querySelector('[data-block-tabs]') as HTMLElement
const row = () => document.querySelector('[data-row]') as HTMLElement
const radios = () => screen.getAllByRole('radio')
const oneTab = () => {
  expect(radios()).toHaveLength(1)
  return radios()[0]
}
const namePart = () => oneTab().querySelector('[data-tab-menu-name]') as HTMLElement
const caretPart = () => oneTab().querySelector('[data-tab-menu-caret]') as HTMLElement
/** What is on screen on the one tab: the words kept for a screen reader left out. */
const tabReads = () => {
  const seen = oneTab().cloneNode(true) as HTMLElement
  seen.querySelectorAll('.sr-only').forEach((n) => n.remove())
  return seen.textContent
}
const menu = () => screen.queryByRole('menu')
const listed = () => within(screen.getByRole('menu')).getAllByRole('menuitemradio').map((item) => item.textContent)

describe('BlockTabs: the strip where it fits, one menu tab where it does not (R163)', () => {
  it('draws the strip as it is when it fits its slot', () => {
    layout.strip = 200
    render(<Block />)
    expect(wrapper().getAttribute('data-block-tabs')).toBe('strip')
    expect(radios().map((r) => r.textContent)).toEqual(VIEWS)
    expect(screen.getByRole('radio', { name: 'Countries' }).getAttribute('aria-checked')).toBe('true')
    expect(document.querySelector('[data-tab-menu-label]')).toBeNull()
    expect(screen.getByRole('radiogroup').getAttribute('aria-label')).toBe('Audience view')
  })

  it('is one tab named after the open view when the strip does not fit, from its first drawing', () => {
    render(<Block />)
    expect(wrapper().getAttribute('data-block-tabs')).toBe('menu')
    expect(tabReads()).toBe('Countries')
    expect(oneTab().getAttribute('aria-checked')).toBe('true')
    expect(caretPart()).not.toBeNull()
    expect(screen.getByRole('radiogroup').getAttribute('aria-label')).toBe('Audience view')
    expect(menu()).toBeNull()
  })

  // 03-12-2026: on production at 390 px the Events block's header was 16 px short even for one tab, which was cut
  // through its caret. The one tab is at most its slot's width; its name gives way with "…", its caret never does.
  it('keeps the one tab within its slot: the name gives way, the caret never does', () => {
    render(<Block />)
    const group = screen.getByRole('radiogroup')
    expect(group.className).toContain('max-w-full')
    expect(group.className).toContain('[&_[role=radio]]:min-w-0')
    const choice = oneTab().querySelector('[data-tab-menu-choice]')
    expect(choice?.textContent).toBe('Countries')
    expect(choice?.className).toContain('truncate')
    expect(choice?.className).toContain('min-w-0')
    expect(oneTab().querySelector('[data-tab-menu-name]')?.className).toContain('min-w-0')
    expect(oneTab().querySelector('[data-tab-menu-label]')?.className).toContain('min-w-0')
    expect(caretPart()?.className).toContain('shrink-0')
  })

  it('tells a screen reader the open view and what a press does', () => {
    render(<Block />)
    expect(oneTab().textContent).toBe('Countries, press to choose another view')
  })

  it('keeps the fit rule exact: a strip 1 px wider than its slot still fits (subpixel widths), 2 px does not', () => {
    layout.strip = 247
    const first = render(<Block />)
    expect(wrapper().getAttribute('data-block-tabs')).toBe('strip')
    first.unmount()
    layout.strip = 248
    render(<Block />)
    expect(wrapper().getAttribute('data-block-tabs')).toBe('menu')
  })

  it('a strip that fits stays the strip while the thumb sticks out of it (a laptop, after a tab\'s name narrows)', () => {
    // 03-12-2026, on a laptop: picking Term in the Sources block narrowed its Campaigns tab, the Switcher's thumb still
    // had the old width for a moment and stuck out of the strip, and the strip became one tab for good. The thumb is
    // drawn over the strip; the strip itself fits with room to spare.
    layout.strip = 300
    layout.slot = 600
    layout.overhang = 40
    render(<Block />)
    expect(wrapper().getAttribute('data-block-tabs')).toBe('strip')
    // A new view is a new drawing (measured again before the paint), and the strip's own slot is watched too.
    fireEvent.click(screen.getByRole('radio', { name: 'Cities' }))
    expect(wrapper().getAttribute('data-block-tabs')).toBe('strip')
    resized(wrapper())
    expect(wrapper().getAttribute('data-block-tabs')).toBe('strip')
    // The rule itself is unchanged: a strip wider than its slot is still one tab (a narrower header, a narrower slot).
    layout.row = 300
    layout.slot = 250
    resized(row())
    expect(wrapper().getAttribute('data-block-tabs')).toBe('menu')
  })

  it('a press on the name lists every view, the open one ticked, hanging from the tab\'s left edge', () => {
    render(<Block />)
    fireEvent.click(namePart())
    expect(menu()?.getAttribute('aria-label')).toBe('Audience view')
    expect(listed()).toEqual(VIEWS)
    expect(within(menu()!).getByRole('menuitemradio', { name: 'Countries' }).getAttribute('aria-checked')).toBe('true')
    // The tab's left edge (29 px), 6 px under it; not its right edge less the menu's width.
    expect(menu()!.style.left).toBe('29px')
    expect(menu()!.style.top).toBe('134px')
    // The caret turns while its list is open.
    expect(caretPart().querySelector('svg')?.getAttribute('class')).toContain('rotate-180')
  })

  it('a pick changes the view, closes the list, names the new view on the tab and gives it the focus back', () => {
    const onChange = vi.fn()
    render(<Block onChange={onChange} />)
    fireEvent.click(namePart())
    fireEvent.click(within(menu()!).getByRole('menuitemradio', { name: 'Regions' }))
    expect(onChange).toHaveBeenCalledWith('regions')
    expect(menu()).toBeNull()
    expect(tabReads()).toBe('Regions')
    expect(document.activeElement).toBe(oneTab())
    // Still one tab: a new view is not a new measure while the one tab is drawn.
    expect(wrapper().getAttribute('data-block-tabs')).toBe('menu')
  })

  it('the caret opens the list and closes it; a second press on the name closes it too', () => {
    render(<Block />)
    fireEvent.click(caretPart())
    expect(menu()).not.toBeNull()
    fireEvent.pointerDown(caretPart())
    fireEvent.click(caretPart())
    expect(menu()).toBeNull()
    fireEvent.click(namePart())
    expect(menu()).not.toBeNull()
    // A press is a pointer's down, then its click: the down must not close it for the click to open it again.
    fireEvent.pointerDown(namePart())
    fireEvent.click(namePart())
    expect(menu()).toBeNull()
  })

  it('closes on a press anywhere else, and on Escape with the focus back on the tab', () => {
    render(<Block />)
    fireEvent.click(namePart())
    fireEvent.pointerDown(document.body)
    expect(menu()).toBeNull()
    fireEvent.click(namePart())
    fireEvent.keyDown(menu()!, { key: 'Escape' })
    expect(menu()).toBeNull()
    expect(document.activeElement).toBe(oneTab())
  })

  it('the keyboard: Enter or Space on the tab opens and closes the list, Down and Up open it, the side keys choose nothing', () => {
    const onChange = vi.fn()
    render(<Block onChange={onChange} />)
    // Enter and Space press the button itself: the Switcher's click.
    fireEvent.click(oneTab())
    expect(menu()).not.toBeNull()
    fireEvent.click(oneTab())
    expect(menu()).toBeNull()
    fireEvent.keyDown(oneTab(), { key: 'ArrowDown' })
    expect(menu()).not.toBeNull()
    fireEvent.keyDown(menu()!, { key: 'Escape' })
    fireEvent.keyDown(oneTab(), { key: 'ArrowUp' })
    expect(menu()).not.toBeNull()
    fireEvent.keyDown(menu()!, { key: 'Escape' })
    for (const key of ['ArrowLeft', 'ArrowRight', 'Home', 'End']) {
      fireEvent.keyDown(oneTab(), { key })
      expect(menu()).toBeNull()
    }
    expect(onChange).not.toHaveBeenCalled()
    expect(tabReads()).toBe('Countries')
  })

  it('the strip keeps the Switcher\'s own keys where it fits', () => {
    layout.strip = 200
    const onChange = vi.fn()
    render(<Block onChange={onChange} />)
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Countries' }), { key: 'ArrowRight' })
    expect(onChange).toHaveBeenCalledWith('regions')
  })
})

describe('BlockTabs: measured again when the room changes', () => {
  it('watches the header row, whose width its container sets', () => {
    render(<Block />)
    expect(roomOf(wrapper())).toBe(row())
    const watched = [...FakeResizeObserver.live].filter((o) => o.targets.has(row()))
    expect(watched).toHaveLength(1)
  })

  it('a wider header gives the strip back where it now fits, with the list closed', () => {
    render(<Block />)
    fireEvent.click(namePart())
    layout.row = 720
    layout.slot = 520
    resized(row())
    expect(wrapper().getAttribute('data-block-tabs')).toBe('strip')
    expect(radios().map((r) => r.textContent)).toEqual(VIEWS)
    expect(menu()).toBeNull()
  })

  it('a narrower one makes it one tab again', () => {
    layout.row = 720
    layout.slot = 520
    render(<Block />)
    expect(wrapper().getAttribute('data-block-tabs')).toBe('strip')
    layout.row = 358
    layout.slot = 246
    resized(row())
    expect(wrapper().getAttribute('data-block-tabs')).toBe('menu')
    expect(tabReads()).toBe('Countries')
  })

  it('a header that changes height only is no new measure', () => {
    render(<Block />)
    fireEvent.click(namePart())
    resized(row())
    expect(wrapper().getAttribute('data-block-tabs')).toBe('menu')
    expect(menu()).not.toBeNull()
  })

  it('one tab when the header\'s other side grows over the strip (its own slot narrows)', () => {
    layout.strip = 200
    render(<Block />)
    expect(wrapper().getAttribute('data-block-tabs')).toBe('strip')
    layout.slot = 150
    resized(wrapper())
    expect(wrapper().getAttribute('data-block-tabs')).toBe('menu')
  })

  it('the one tab\'s own slot changing (a longer view name) is no new measure: its open list stays open', () => {
    render(<Block />)
    fireEvent.click(namePart())
    layout.oneTab = 140
    resized(wrapper())
    expect(wrapper().getAttribute('data-block-tabs')).toBe('menu')
    expect(menu()).not.toBeNull()
  })

  it('a new set of tabs is measured again (another event\'s properties)', () => {
    layout.strip = 200
    const { rerender } = render(<Block tabs={TABS.slice(0, 3)} />)
    expect(wrapper().getAttribute('data-block-tabs')).toBe('strip')
    layout.strip = 427
    rerender(<Block tabs={TABS} />)
    expect(wrapper().getAttribute('data-block-tabs')).toBe('menu')
  })

  it('stops watching when the block goes', () => {
    const { unmount } = render(<Block />)
    expect(FakeResizeObserver.live.size).toBeGreaterThan(0)
    unmount()
    expect([...FakeResizeObserver.live].some((o) => o.targets.size > 0)).toBe(false)
  })
})

describe('BlockTabs: a list that holds more than the tabs (the Sources block, R164)', () => {
  const TABS3 = [
    { value: 'referrers', label: 'Referrers' },
    { value: 'channels', label: 'Channels' },
    { value: 'campaigns', label: 'Campaigns' },
  ]
  const CAMPAIGNS = ['Source', 'Medium', 'Campaign', 'Term', 'Content']
  const sourcesMenu = (value: string, onChange: (v: string) => void): BlockTabsMenu => ({
    options: [
      { value: 'referrers', label: 'Referrers' },
      { value: 'channels', label: 'Channels' },
      ...CAMPAIGNS.map((label) => ({ value: `campaigns:${label.toLowerCase()}`, label, group: 'Campaigns' })),
    ],
    value,
    onChange,
  })

  it('names the one tab after the menu\'s open view, and lists the campaign views under a heading that is no view', () => {
    const pick = vi.fn()
    render(<Block tabs={TABS3} initial="campaigns" menu={sourcesMenu('campaigns:source', pick)} />)
    expect(tabReads()).toBe('Source')
    fireEvent.click(namePart())
    expect(listed()).toEqual(['Referrers', 'Channels', ...CAMPAIGNS])
    const group = within(menu()!).getByRole('group', { name: 'Campaigns' })
    expect(within(group).getAllByRole('menuitemradio').map((i) => i.textContent)).toEqual(CAMPAIGNS)
    const heading = group.querySelector('[data-tab-menu-heading]') as HTMLElement
    expect(heading.textContent).toBe('Campaigns')
    expect(heading.getAttribute('role')).toBeNull()
    // Referrers and Channels sit outside the group, before its heading.
    expect(within(menu()!).getByRole('menuitemradio', { name: 'Referrers' }).closest('[role="group"]')).toBeNull()
    expect(within(menu()!).getByRole('menuitemradio', { name: 'Source' }).getAttribute('aria-checked')).toBe('true')
  })

  it('a pick goes to the menu\'s own handler, with the view\'s own value', () => {
    const pick = vi.fn()
    const onChange = vi.fn()
    render(<Block tabs={TABS3} onChange={onChange} menu={sourcesMenu('referrers', pick)} initial="referrers" />)
    fireEvent.click(namePart())
    fireEvent.click(within(menu()!).getByRole('menuitemradio', { name: 'Medium' }))
    expect(pick).toHaveBeenCalledWith('campaigns:medium')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('the arrow keys pass over the heading', () => {
    render(<Block tabs={TABS3} menu={sourcesMenu('channels', () => {})} initial="channels" />)
    fireEvent.click(namePart())
    const items = within(menu()!).getAllByRole('menuitemradio')
    expect(document.activeElement).toBe(items[1])
    fireEvent.keyDown(menu()!, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(items[2])
    expect(document.activeElement?.textContent).toBe('Source')
  })
})
