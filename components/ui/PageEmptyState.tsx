'use client'

import { useLayoutEffect, useRef, useState, type ComponentProps, type RefObject } from 'react'
import { EmptyState } from '@/components/ui/EmptyState'

/**
 * Pulse's one empty state (EmptyState, R57) when it is all a page has to say: no card or block behind it, centred in
 * the rest of the page below the page's title (the Uptime and Performance pages before a site's first event, picked
 * 02-12-2026). Centred in the visible page, not in a box of its own height, so it sits in the middle of the screen
 * under the title whatever the window's height.
 */
export function PageEmptyState(props: ComponentProps<typeof EmptyState>) {
  const ref = useRef<HTMLDivElement>(null)
  const minHeight = useRestOfMain(ref)
  return (
    <div ref={ref} className="flex items-center justify-center" style={minHeight === null ? undefined : { minHeight }} data-page-empty-state="">
      <EmptyState {...props} />
    </div>
  )
}

/**
 * The height from the element's top to the bottom of the shell's scrolling <main>, less the page's own padding under
 * it, so the element ends where the page does and nothing scrolls. `null` until measured (outside the app's shell
 * there is no <main id="main-content">, and the element keeps its own height).
 *
 * Measured as AnalystPage measures its page: the shell's <main> scrolls and gives a page no height of its own, and the
 * offsets are layout boxes, never bounding boxes, because the shell slides each page in with a 16 px translate and a
 * bounding box read mid-slide comes out short. Re-measured whenever <main> changes size (a window resize, a phone
 * turning).
 */
export function useRestOfMain(ref: RefObject<HTMLDivElement | null>): number | null {
  const [height, setHeight] = useState<number | null>(null)
  useLayoutEffect(() => {
    const main = document.getElementById('main-content')
    const el = ref.current
    if (!main || !el) return
    const fit = () => {
      let top = 0
      for (let node: HTMLElement | null = el; node && node !== main; node = node.offsetParent as HTMLElement | null) {
        top += node.offsetTop
      }
      const page = el.parentElement
      const below = page ? parseFloat(getComputedStyle(page).paddingBottom) || 0 : 0
      setHeight(Math.max(main.clientHeight - top - below, 0))
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(main)
    return () => ro.disconnect()
  }, [ref])
  return height
}
