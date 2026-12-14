'use client'

import { useLayoutEffect, useRef, useState, type ComponentProps, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { EmptyState } from '@/components/ui/EmptyState'
import { cn } from '@/lib/utils'

// ---------------------------------------------------------------------------
// The empty page as a skeleton with one note (look E1, ruling R170 of 08-12-2026: "Build it as drawn"). The round and
// its rulings: Pulse/docs/plans/07-12-2026-empty-pages-and-emails-round.md; the
// drawing choices: Pulse/docs/data/07-12-2026-empty-pages-mocks/README.md (versions 5 and 6).
//
// A page or a block with nothing to show draws its own layout as a still skeleton: its frames, headings and column
// heads kept, every value a neutral bar, every chart a neutral shape (the pieces are in ./ghost). One note stands over
// it, in the middle of the block it speaks for: Pulse's one empty state (the page's icon, a short title, one line, at
// most one bordered button) on the app's pop-up glass, its confirm dialog's recipe (`facet-glass rounded-none border
// p-6`), at the toast's width (`max-w-md`).
//
// Every view draws its note through this one component, so no two can drift apart; each view supplies the skeleton
// of its own layout.
// ---------------------------------------------------------------------------

/** What a note says: Pulse's one empty state, its icon, title, line and at most one action. */
export type Note = Pick<ComponentProps<typeof EmptyState>, 'icon' | 'title' | 'description' | 'action'>

/** The note's card: the confirm dialog's glass, with nothing beside it, at the toast's width. */
export const NOTE_CARD = 'facet-glass pointer-events-auto w-full max-w-md rounded-none border p-6'

/**
 * A skeleton's parts: seen, never read out, never reached (nothing under them answers a press or a key). The page's
 * own chrome that still works (its filter and date bar, its title) stays outside it.
 */
export function Ghost({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div aria-hidden="true" inert className={cn('pointer-events-none select-none', className)} data-ghost="">
      {children}
    </div>
  )
}

/**
 * The skeleton of the block a note speaks for, with the note in its middle.
 *
 * `centre`:
 *   view   (a page's block, the default) in the middle of the part of the block the window shows when it is drawn: a
 *          block taller than the window keeps its note in view, as the board drew it. Measured as useRestOfMain
 *          measures (components/ui/rest-of-main.ts: layout boxes against the shell's scrolling <main>), and again when
 *          either changes size.
 *   block  (a block inside a card, the dashboard's) in the middle of the whole block.
 */
export function SkeletonNote({
  note,
  children,
  centre = 'view',
  className,
}: {
  note: Note
  /** The skeleton of the block the note speaks for. */
  children: ReactNode
  centre?: 'view' | 'block'
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const shown = useShownPart(ref, centre === 'view')
  // Until it is measured (and outside the app's shell) the note takes the whole block. `min-h-fit`: a part too short
  // for the card grows to hold it, so the card is never cut. Always a height, never two insets: with both insets set,
  // Chrome sizes a box whose minimum is `fit-content` to its content, and the card stood at the block's top.
  const room: CSSProperties = shown ? { top: shown.top, height: shown.height } : { top: 0, height: '100%' }
  return (
    <div ref={ref} className={cn('relative', className)} data-skeleton-note="">
      <Ghost className="flex h-full min-h-0 flex-1 flex-col">{children}</Ghost>
      <div className="pointer-events-none absolute inset-x-0 flex min-h-fit items-center justify-center px-4 sm:px-6" style={room} data-skeleton-note-room="">
        <div className={NOTE_CARD} data-skeleton-note-card="">
          <EmptyState {...note} className="p-0" />
        </div>
      </div>
    </div>
  )
}

/**
 * The part of the element the shell's scrolling <main> shows, in the element's own coordinates: `null` until measured,
 * outside the shell, and when not asked. An element the window does not show at all gets its whole height.
 */
function useShownPart(ref: RefObject<HTMLDivElement | null>, on: boolean): { top: number; height: number } | null {
  const [part, setPart] = useState<{ top: number; height: number } | null>(null)
  useLayoutEffect(() => {
    if (!on) return
    const main = document.getElementById('main-content')
    const el = ref.current
    if (!main || !el) return
    const fit = () => {
      let top = 0
      for (let node: HTMLElement | null = el; node && node !== main; node = node.offsetParent as HTMLElement | null) {
        top += node.offsetTop
      }
      const height = el.offsetHeight
      const from = Math.max(main.scrollTop - top, 0)
      const to = Math.min(main.scrollTop + main.clientHeight - top, height)
      setPart(to > from ? { top: from, height: to - from } : { top: 0, height })
    }
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(fit)
    ro.observe(main)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref, on])
  return on ? part : null
}
