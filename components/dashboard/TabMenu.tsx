'use client'

import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { CaretDown, Check } from '@phosphor-icons/react'
import { panelSurface } from '@/lib/dashboard/frame'

// ---------------------------------------------------------------------------
// A tab that is also a menu (the new dashboard frame, 14-11-2026; split since 15-11-2026).
//
// The Sources block's third tab holds five views (the UTM dimensions). Outside the frame they are chosen with a
// Select in the header's right slot, a second control a tab's width away from the tab it belongs to. In the frame
// the tab itself is the picker, in two parts:
//   - the NAME, which is the open view's ("Source"), on every state of the tab. It never reads "Campaigns": the
//     view last picked is what the tab is, whichever tab is open. A press on it chooses the tab.
//   - the CARET, behind a hairline. One press on it opens the list of views from any tab (choosing this tab on
//     the way), and a second one closes it.
//
// Both parts are spans inside the Switcher's one button (a button cannot hold a button), and together they cover
// it, so a press with a pointer always lands on one of them. A press that reaches the button itself is the
// keyboard's (Enter or Space on the chosen tab): that is the keyboard's way to the list.
//
// It needs nothing from Facet's Switcher beyond what it already does: an option's label is a node, the thumb
// follows a label that grows, and a click on the selected option still calls onChange (which is where the caller
// opens this menu for the keyboard). The Switcher's option stays a radio; the menu is announced by the label's
// own words.
// ---------------------------------------------------------------------------

export interface TabMenuOption<V extends string> {
  value: V
  label: string
  /**
   * The views this one belongs with, named by a small grey heading over the first of them (R164, 03-12-2026: the
   * Sources block's five campaign views under "Campaigns" in its one menu tab). Options of one group sit together.
   */
  group?: string
  /** A mark drawn before the name (the Search page's kinds of result, beta new-search). Decorative: aria-hidden. */
  icon?: ReactNode
  /** The name is the customer's own (a funnel, an event's property): never translated (lib/own-words). */
  own?: boolean
}

/**
 * The Switcher's small segment, which both parts are fitted to: 28 px tall, 10 px of padding and a 1 px border on
 * each side (Facet's `h-7 px-2.5 border`). The parts reach over that padding and border to the segment's own edges.
 */
const PART = '-my-px inline-flex h-7 items-center'
/** The name: from the segment's left edge to the hairline, 10 px of air before it. Where even one tab has too little
 *  room (the Events block's header on a 390 px phone is 16 px short), the name gives way and ends in "…"; the caret
 *  never does (03-12-2026). */
const NAME_PART = `${PART} min-w-0 -ms-[11px] ps-[11px] pe-2.5`
/** The caret: 27 px from the hairline to the segment's right edge. */
const CARET_PART = `${PART} shrink-0 -me-[11px] w-[27px] justify-center border-s`

/**
 * The label of a tab that is also a menu: the open view's name, then the caret in a part of its own.
 *
 * The name is the VIEW's on every state ("Source"), chosen or not (15-11-2026: "it should be on sources all the
 * time until the user selects something else"). A screen reader still hears the tab's name before it, and on the
 * chosen tab what a second press does. `labelRef` is what the menu hangs from (it walks up to the tab's own
 * button).
 *
 * `onCaretPress` is the caret's alone: the press stops there, so the tab's own click never hears it and the
 * caller decides in one place what it does (choose the tab, open or close the list).
 *
 * `onNamePress` makes the name a second way to the list (a block's ONE menu tab on a phone, BlockTabs: R163). With
 * it, a press on the name does what the caret does, and the tab is said as the view alone, then what a press does.
 */
export function TabMenuLabel({
  name,
  choice,
  selected,
  open,
  labelRef,
  onCaretPress,
  onNamePress,
  own = false,
}: {
  name: string
  choice: string
  /** The choice is the customer's own words (lib/own-words). */
  own?: boolean
  selected: boolean
  open: boolean
  labelRef: RefObject<HTMLSpanElement | null>
  onCaretPress: () => void
  onNamePress?: () => void
}) {
  return (
    <span ref={labelRef} className="inline-flex min-w-0 items-center whitespace-nowrap" data-tab-menu-label="">
      <span
        data-tab-menu-name=""
        // The menu tells a press that opens or closes it from a press anywhere else by this mark (TabMenu).
        {...(onNamePress ? { 'data-tab-menu-toggle': '' } : {})}
        className={NAME_PART}
        // On the chosen tab the name has nothing left to choose. The press stops here: only the keyboard's press
        // (on the button itself) and the caret reach the list. On a menu tab of its own, the name opens it too.
        onClick={(e) => {
          if (onNamePress) {
            e.stopPropagation()
            onNamePress()
            return
          }
          if (selected) e.stopPropagation()
        }}
      >
        {name && <span className="sr-only">{name}: </span>}
        <span className="min-w-0 truncate" translate={own ? 'no' : undefined} data-tab-menu-choice="">{choice}</span>
        {/* Said to a screen reader in words: the Switcher's option is a radio and cannot carry aria-haspopup. */}
        {onNamePress ? (
          <span className="sr-only">, press to choose another view</span>
        ) : (
          selected && <span className="sr-only">, press again to choose another view</span>
        )}
      </span>
      <span
        data-tab-menu-caret=""
        // The hairline: dark on the chosen tab's orange, the frame's own hairline on the track.
        className={`${CARET_PART} ${selected ? 'border-black/20' : 'border-white/[0.08]'}`}
        onClick={(e) => {
          e.stopPropagation()
          onCaretPress()
        }}
      >
        <CaretDown
          weight="bold"
          aria-hidden="true"
          className={`h-2.5 w-2.5 shrink-0 transition-transform duration-fast ease-apple ${open ? 'rotate-180' : ''}`}
        />
      </span>
    </span>
  )
}

/** The narrowest the menu is: the date picker's list column. A longer name widens it, up to MAX_WIDTH. */
const WIDTH = 176
/** A name longer than this is cut with an ellipsis (and said in full by its title): a menu never wraps a row. */
const MAX_WIDTH = 320
const GAP = 6
const EDGE = 8

// The date picker's own rows (components/ui/DateRangePicker.tsx), so this is the app's menu and not a second one.
// `whitespace-nowrap`: a row is one line ("Journal to newsletter" wrapped onto two in a fixed 176 px, 15-11-2026).
const ROW = 'flex items-center gap-2 w-full whitespace-nowrap text-left px-3 py-1.5 text-sm transition-colors focus:outline-none focus-visible:bg-accent'
const ROW_ON = `${ROW} text-foreground`
const ROW_OFF = `${ROW} text-muted-foreground hover:text-foreground hover:bg-accent`
// A group's heading (R164): a row's own two columns, so its word starts where the names do, smaller and greyer than
// a view that is not chosen. Nothing to press: it is said once, as the name of its group.
const HEADING = 'flex items-center gap-2 whitespace-nowrap px-3 pt-2.5 pb-1 text-xs text-neutral-500'

/**
 * Where the menu goes: under the tab, its right edge on the tab's (the caret is the tab's right end, and the list
 * hangs from the caret), or with `align: 'start'` its left edge on the tab's (a block's one menu tab, which starts
 * the block's header); above the tab when there is no room under it; pushed in from the window's edges. Pure, so it
 * can be tested without a layout.
 */
export function placeTabMenu(
  tab: { left?: number; right: number; top: number; bottom: number },
  menu: { width: number; height: number },
  viewport: { width: number; height: number },
  align: 'start' | 'end' = 'end',
): { left: number; top: number } {
  const wanted = align === 'start' && tab.left !== undefined ? tab.left : tab.right - menu.width
  const left = Math.max(EDGE, Math.min(wanted, viewport.width - menu.width - EDGE))
  const below = tab.bottom + GAP
  const fitsBelow = below + menu.height <= viewport.height - EDGE
  const above = tab.top - GAP - menu.height
  const top = fitsBelow || above < EDGE ? below : above
  return { left, top }
}

interface TabMenuProps<V extends string> {
  open: boolean
  /** The tab's label (TabMenuLabel's `labelRef`). */
  anchorRef: RefObject<HTMLSpanElement | null>
  /** Names the menu for a screen reader, e.g. "Campaign dimension". */
  label: string
  options: readonly TabMenuOption<V>[]
  value: V
  onChange: (value: V) => void
  onClose: () => void
  /** Glass, as every pop-up in the new frame (lib/dashboard/frame.tsx). */
  glass?: boolean
  /** Which edge of the tab the menu hangs from: its right (the caret's, by default) or its left (`start`). */
  align?: 'start' | 'end'
}

/** Options in runs: one run per group, in order (an option with no group is a run of its own kind). */
function runsOf<V extends string>(options: readonly TabMenuOption<V>[]): { group?: string; options: TabMenuOption<V>[] }[] {
  const runs: { group?: string; options: TabMenuOption<V>[] }[] = []
  for (const option of options) {
    const last = runs[runs.length - 1]
    if (last && last.group === option.group) last.options.push(option)
    else runs.push({ group: option.group, options: [option] })
  }
  return runs
}

export function TabMenu<V extends string>({ open, anchorRef, label, options, value, onChange, onClose, glass = true, align = 'end' }: TabMenuProps<V>) {
  const menuRef = useRef<HTMLDivElement>(null)
  const groupId = useId()
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  /** Where the tab was when the menu was placed: a scroll that leaves it there is not the page moving under the menu. */
  const placedFrom = useRef<{ left: number; top: number } | null>(null)

  const tabButton = useCallback(
    () => anchorRef.current?.closest<HTMLElement>('[role="radio"]') ?? anchorRef.current,
    [anchorRef],
  )

  // Placed ONCE, before the first paint of an opening, from the tab as it is drawn now. Nothing is measured again
  // while it is open: a page that moves under it closes it (below). A position left over from the last opening
  // is replaced here before anything is painted.
  useLayoutEffect(() => {
    if (!open) return
    const tab = tabButton()
    const menu = menuRef.current
    if (!tab || !menu) return
    const t = tab.getBoundingClientRect()
    placedFrom.current = { left: t.left, top: t.top }
    setPos(
      placeTabMenu(
        { left: t.left, right: t.right, top: t.top, bottom: t.bottom },
        { width: menu.offsetWidth || WIDTH, height: menu.offsetHeight },
        { width: document.documentElement.clientWidth, height: window.innerHeight },
        align,
      ),
    )
  }, [open, tabButton, align])

  // The open view takes the focus, so the arrow keys start from it.
  useEffect(() => {
    if (!open || !pos) return
    const checked = menuRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')
    ;(checked ?? menuRef.current?.querySelector<HTMLElement>('[role="menuitemradio"]'))?.focus({ preventScroll: true })
  }, [open, pos])

  const close = useCallback(
    (returnFocus: boolean) => {
      onClose()
      if (returnFocus) tabButton()?.focus({ preventScroll: true })
    },
    [onClose, tabButton],
  )

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null
      if (!target) return
      if (menuRef.current?.contains(target)) return
      // A press on the caret is the caret's own business: its click closes the menu. Closing here as well would
      // close it on the press and open it again on the click. The same holds for a press on the tab that lands on
      // neither of its two parts (a tab without them: the press is the tab's own).
      const tab = tabButton()
      if (tab?.contains(target)) {
        const part = target instanceof Element ? target.closest('[data-tab-menu-name], [data-tab-menu-caret]') : null
        // The name has nothing to open or close: a press on it is a press anywhere else. Except on a menu tab of
        // its own, whose name opens and closes the list as the caret does (its click does that).
        if (!part || part.hasAttribute('data-tab-menu-caret') || part.hasAttribute('data-tab-menu-toggle')) return
      }
      close(false)
    }
    // The menu was placed once, from where the tab was. When the page moves the tab, the menu goes: it does not
    // chase it. But a scroll event is not always the tab moving. Another list on the page may be scrolling, and
    // the event of a scroll that happened just BEFORE the press arrives a frame after it (the tab row scrolling
    // its tab into view on a phone: the menu opened and closed in one frame). So the tab is asked where it is.
    const onScroll = () => {
      const from = placedFrom.current
      const tab = tabButton()
      if (!from || !tab) return
      const now = tab.getBoundingClientRect()
      if (Math.abs(now.left - from.left) < 1 && Math.abs(now.top - from.top) < 1) return
      close(false)
    }
    const onResize = () => close(false)
    document.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
    }
  }, [open, close, tabButton])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])]
    const at = items.indexOf(document.activeElement as HTMLElement)
    const go = (index: number) => items[(index + items.length) % items.length]?.focus({ preventScroll: true })
    switch (e.key) {
      case 'Escape':
        e.preventDefault()
        e.stopPropagation()
        close(true)
        break
      case 'ArrowDown':
        e.preventDefault()
        go(at + 1)
        break
      case 'ArrowUp':
        e.preventDefault()
        go(at - 1)
        break
      case 'Home':
        e.preventDefault()
        go(0)
        break
      case 'End':
        e.preventDefault()
        go(items.length - 1)
        break
      case 'Tab':
        // The menu is not a stop on the page's tab order: Tab leaves it and goes on from the tab.
        close(true)
        break
      default:
        break
    }
  }

  if (typeof document === 'undefined') return null

  return createPortal(
    // It enters and leaves as the date menu does (components/ui/DateRangePicker: 150 ms, from 4 px under and 98 % of
    // its size), as every menu of the new dashboard does since R48.
    <AnimatePresence>
      {open && (
        <motion.div
          key="tab-menu"
          ref={menuRef}
          role="menu"
          aria-label={label}
          onKeyDown={onKeyDown}
          initial={{ opacity: 0, y: 4, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 4, scale: 0.98 }}
          transition={{ duration: 0.15 }}
          // No padding: a menu's rows reach its edges (the rule is written at the date picker's rows).
          data-menu-list=""
          className={`fixed z-50 flex flex-col overflow-hidden rounded-none shadow-lg ${panelSurface(glass)}`}
          // As wide as its longest name, never under the date list's column; off-screen until the measure before
          // the first paint has placed it: never a frame at 0, 0.
          // (320 px fits inside the 8 px edges of any window from 336 px up, every phone included.)
          style={{ minWidth: WIDTH, width: 'max-content', maxWidth: MAX_WIDTH, ...(pos ?? { left: -9999, top: -9999 }) }}
        >
          {runsOf(options).map((run, r) => {
            const rows = run.options.map((option) => {
              const on = option.value === value
              return (
                <button
                  key={option.value}
                  type="button"
                  role="menuitemradio"
                  aria-checked={on}
                  tabIndex={-1}
                  className={on ? ROW_ON : ROW_OFF}
                  title={option.label}
                  translate={option.own ? 'no' : undefined}
                  onClick={() => {
                    onChange(option.value)
                    close(true)
                  }}
                >
                  <Check weight="bold" aria-hidden="true" className={`h-3.5 w-3.5 shrink-0 ${on ? 'opacity-100' : 'opacity-0'}`} />
                  {option.icon}<span className="min-w-0 truncate">{option.label}</span>
                </button>
              )
            })
            if (!run.group) return <Fragment key={`run-${r}`}>{rows}</Fragment>
            // A group is named by its heading, and the arrow keys pass over the heading (it is no menu item).
            const headingId = `${groupId}-${r}`
            return (
              <div key={`run-${r}`} role="group" aria-labelledby={headingId} className="flex flex-col" data-tab-menu-group="">
                <div id={headingId} className={HEADING} data-tab-menu-heading="">
                  <span className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {run.group}
                </div>
                {rows}
              </div>
            )
          })}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
