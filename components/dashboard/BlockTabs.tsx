'use client'

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Switcher } from '@ciphera-net/facet'
import { useDashboardFrame } from '@/lib/dashboard/frame'
import { TabMenu, TabMenuLabel, type TabMenuOption } from '@/components/dashboard/TabMenu'
import { Own } from '@/lib/own-words'

// ---------------------------------------------------------------------------
// A block's tabs: the strip when it fits, ONE menu tab when it does not (R163, 03-12-2026).
//
// On a 390 px phone the Locations block showed three of its six tabs, and five more blocks hid their last one, in a
// strip that scrolled sideways with nothing on screen saying so. Where a block's strip does not fit its place in the
// header, it becomes one tab named after the open view, and a press on it lists every view: the Sources block's
// Campaigns tab (./TabMenu), its list hanging from the tab's left edge. Where the strip fits, nothing changes.
//
// Fit is measured, never guessed from a breakpoint: the full strip is drawn, and before the browser paints it a
// layout effect asks the strip's wrapper whether it would scroll. A new width of the header puts the full strip back
// and measures again in the same frame (flushSync in the ResizeObserver's callback), so a phone turned sideways gets
// its tabs back and nothing flashes. The one tab is a Switcher of one option, so it is the strip's own orange thumb
// and keeps the block's height (R145).
//
// THE ONE TAB GIVES WAY BEFORE IT IS CUT (03-12-2026): on production at 390 px the Events block's header is 16 px short
// even for one tab (its info circle and two column names take the rest), and the tab was cut through its caret. The
// one tab is at most its slot's width (ONE_TAB), so its name ends in "…" where it must and the caret always shows.
// ---------------------------------------------------------------------------

export interface BlockTab<V extends string> {
  value: V
  /** What the strip shows. A node only for a tab that is also a menu (the Sources block's Campaigns tab). */
  label: ReactNode
  /** The view's name in words, when `label` is a node. */
  name?: string
  /** The name is the customer's own (an event's property): never translated (lib/own-words). */
  own?: boolean
}

/** The one menu tab's list when it holds more than the tabs (the Sources block: its five campaign views, R164). */
export interface BlockTabsMenu {
  options: readonly TabMenuOption<string>[]
  value: string
  onChange: (value: string) => void
}

interface BlockTabsProps<V extends string> {
  /** Names the tabs for a screen reader ("Audience view"), and the list of the one menu tab. */
  'aria-label': string
  tabs: readonly BlockTab<V>[]
  value: V
  onChange: (value: V) => void
  menu?: BlockTabsMenu
  /** More classes for the wrapper (the event properties' strip takes the header's free width). */
  className?: string
}

/** The one tab's value. Stable, so the tab is the same button whichever view is open, and keeps the focus. */
const MENU_TAB = 'block-tabs-menu'

const nameOf = (tab: BlockTab<string>): string => tab.name ?? (typeof tab.label === 'string' ? tab.label : tab.value)

/**
 * The element whose width is the room the strip has: the first one up from the wrapper whose width its container
 * sets, not its content. A flex item in a row is sized by what it holds (When people come keeps its strip and its
 * info glyph in one such item), so it would shrink with the one tab and never grow back: watch the row instead.
 */
export function roomOf(wrap: HTMLElement): HTMLElement {
  let el: HTMLElement = wrap.parentElement ?? wrap
  while (el.parentElement) {
    const parent = getComputedStyle(el.parentElement)
    const inRow = parent.display.endsWith('flex') && !parent.flexDirection.startsWith('column')
    if (!inRow) return el
    el = el.parentElement
  }
  return el
}

/** The one tab is at most its slot's width, and its segment may shrink below its words (Facet's segment does not). */
const ONE_TAB = 'max-w-full [&_[role=radio]]:min-w-0'

/**
 * Whether the full strip is wider than its slot. It reads the strip's own box (the Switcher's track, its radiogroup),
 * never the wrapper's scrollWidth. The track's orange thumb is placed absolutely and glides to the open tab's place
 * and width, so for a moment after a tab's name narrows (the Sources block's Campaigns tab going from "Campaign" to
 * "Term") it keeps its old width and sticks out of the track. The scroll box counted that as overflow, and on a laptop,
 * where nothing resizes afterwards, the strip became one tab and stayed one (03-12-2026). offsetWidth, not a rect: a
 * block that scales in would scale a rect but not the slot's clientWidth. (1 px of slack for subpixel widths.)
 */
function overflows(wrap: HTMLElement): boolean {
  const track = wrap.querySelector<HTMLElement>('[role="radiogroup"]')
  return (track ? track.offsetWidth : wrap.scrollWidth) > wrap.clientWidth + 1
}

export function BlockTabs<V extends string>({ 'aria-label': ariaLabel, tabs, value, onChange, menu, className }: BlockTabsProps<V>) {
  const frame = useDashboardFrame()
  const wrapRef = useRef<HTMLDivElement>(null)
  const labelRef = useRef<HTMLSpanElement>(null)
  const [compact, setCompact] = useState(false)
  const [open, setOpen] = useState(false)

  // What the strip shows: its tabs, the open one, and the open one in the list (the Sources block's Campaigns tab
  // reads the campaign view it is on, so a new view can make the strip wider).
  const drawn = `${tabs.map((tab) => tab.value).join('|')}>${value}>${menu?.value ?? ''}`

  // After each new drawing of the full strip, before it is painted: does it fit?
  useLayoutEffect(() => {
    if (compact) return
    const wrap = wrapRef.current
    if (!wrap) return
    setCompact(overflows(wrap))
  }, [compact, drawn])

  // Whether the one tab is drawn, for the observer below (which outlives renders).
  const compactRef = useRef(false)
  useLayoutEffect(() => {
    compactRef.current = compact
  }, [compact])

  // A new width may fit the strip again, a new font may change what fits, and the header's other side may grow
  // (a sort control that arrives with the rows): draw the full strip and measure once more, before the next paint.
  useLayoutEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    let live = true
    const again = () => {
      if (!live) return
      flushSync(() => {
        setOpen(false)
        setCompact(false)
      })
      const now = wrapRef.current
      if (now && overflows(now)) flushSync(() => setCompact(true))
    }
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined
    if (fonts && fonts.status !== 'loaded') void fonts.ready.then(again)
    if (typeof ResizeObserver === 'undefined') return () => { live = false }
    const room = roomOf(wrap)
    let width = room.getBoundingClientRect().width
    const observer = new ResizeObserver((entries) => {
      const roomNow = room.getBoundingClientRect().width
      if (Math.abs(roomNow - width) >= 0.5) {
        width = roomNow
        again()
        return
      }
      // The strip's own slot narrowed while it is drawn in full (the one tab's slot changes with every view picked).
      if (!compactRef.current && entries.some((entry) => entry.target === wrap)) again()
    })
    observer.observe(room)
    if (room !== wrap) observer.observe(wrap)
    return () => {
      live = false
      observer.disconnect()
    }
  }, [])

  const options: readonly TabMenuOption<string>[] = menu?.options ?? tabs.map((tab) => ({ value: tab.value, label: nameOf(tab), own: tab.own }))
  const chosen = menu?.value ?? value
  const picked = options.find((option) => option.value === chosen)
  const toggle = () => setOpen((was) => !was)

  // The one tab is a radio of one: the Switcher's arrows and Home/End would "choose" it again and again. Down and Up
  // open its list, as a menu's button does; the side keys do nothing. Enter and Space press it (the Switcher's click).
  const onKeyDownCapture = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!compact) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      e.stopPropagation()
      setOpen(true)
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      e.stopPropagation()
    }
  }

  return (
    <>
      <div
        ref={wrapRef}
        className={`min-w-0 overflow-x-auto scrollbar-hide pb-1${className ? ` ${className}` : ''}`}
        data-block-tabs={compact ? 'menu' : 'strip'}
        onKeyDownCapture={onKeyDownCapture}
      >
        {compact ? (
          <Switcher
            // A Switcher of its own, so its thumb is placed under the one tab without gliding from the strip's.
            key="menu"
            size="sm"
            tone="solid"
            className={ONE_TAB}
            aria-label={ariaLabel}
            options={[
              {
                value: MENU_TAB,
                label: <TabMenuLabel name="" choice={picked?.label ?? ''} own={picked?.own} selected open={open} labelRef={labelRef} onCaretPress={toggle} onNamePress={toggle} />,
              },
            ]}
            value={MENU_TAB}
            // The name and the caret keep a pointer's press to themselves; a press that reaches the tab itself is the
            // keyboard's (Enter or Space): it opens the list and closes it.
            onChange={toggle}
          />
        ) : (
          <Switcher
            key="strip"
            size="sm"
            tone="solid"
            aria-label={ariaLabel}
            options={tabs.map((tab) => ({ value: tab.value, label: tab.own ? <Own>{tab.label}</Own> : tab.label }))}
            value={value}
            onChange={(v) => onChange(v as V)}
          />
        )}
      </div>
      {compact && (
        <TabMenu
          open={open}
          anchorRef={labelRef}
          label={ariaLabel}
          options={options}
          value={chosen}
          onChange={(v) => (menu ? menu.onChange(v) : onChange(v as V))}
          onClose={() => setOpen(false)}
          glass={frame}
          align="start"
        />
      )}
    </>
  )
}
