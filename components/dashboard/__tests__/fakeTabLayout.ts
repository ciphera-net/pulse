import { vi, beforeEach, afterEach } from 'vitest'
import { act } from '@testing-library/react'

// ---------------------------------------------------------------------------
// A fake layout for a block's tabs (BlockTabs, R163), shared by the tests that put a block on a phone.
//
// jsdom lays nothing out: every width is 0, so every strip "fits". Here the strip's wrapper (`[data-block-tabs]`)
// holds the full strip (`layout.strip` wide) or the one menu tab (`layout.oneTab`), in a slot of `layout.slot`; the
// element marked `data-row` is the header row, `layout.row` wide; a radio is a tab 29 px from the window's left
// edge. The strip's own box (its radiogroup, the Switcher's track) is as wide as the strip; the wrapper's scroll width
// adds `layout.overhang`, the part of the track's gliding thumb that sticks out of it for a moment after a tab's name
// narrows (03-12-2026). ResizeObserver is a fake that a test fires by hand with `resized(element)`.
// ---------------------------------------------------------------------------

/** A 390 px phone: the Locations block's six tabs need 427 px and have 246 (measured on the demo, 03-12-2026). */
export const PHONE = { strip: 427, oneTab: 110, slot: 246, row: 358, overhang: 0 }
export const layout = { ...PHONE }

export class FakeResizeObserver {
  static live = new Set<FakeResizeObserver>()
  readonly targets = new Set<Element>()
  constructor(private readonly callback: ResizeObserverCallback) {
    FakeResizeObserver.live.add(this)
  }
  observe(target: Element) {
    this.targets.add(target)
  }
  unobserve(target: Element) {
    this.targets.delete(target)
  }
  disconnect() {
    this.targets.clear()
    FakeResizeObserver.live.delete(this)
  }
  fire(target: Element) {
    if (this.targets.has(target)) this.callback([{ target } as unknown as ResizeObserverEntry], this as unknown as ResizeObserver)
  }
}

/** The browser's report that `target` changed size. */
export const resized = (target: Element) =>
  act(() => {
    for (const observer of [...FakeResizeObserver.live]) observer.fire(target)
  })

/** Installs the fake layout around every test of the file that calls it (at its top level). */
export function installFakeTabLayout() {
  const saved = {
    scrollWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollWidth'),
    clientWidth: Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth'),
    offsetWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth'),
  }
  let rect: { mockRestore: () => void } | null = null
  // Only this global is swapped and put back: a file's own stubs (an IntersectionObserver) stay as they are.
  const hadObserver = 'ResizeObserver' in globalThis
  const observer = (globalThis as { ResizeObserver?: unknown }).ResizeObserver

  beforeEach(() => {
    Object.assign(layout, PHONE)
    FakeResizeObserver.live.clear()
    ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = FakeResizeObserver
    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', {
      configurable: true,
      get(this: HTMLElement) {
        const drawn = this.getAttribute('data-block-tabs')
        return drawn === 'strip' ? layout.strip + layout.overhang : drawn === 'menu' ? layout.oneTab : 0
      },
    })
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
      configurable: true,
      get(this: HTMLElement) {
        if (this.getAttribute('role') !== 'radiogroup') return 0
        const drawn = this.closest('[data-block-tabs]')?.getAttribute('data-block-tabs')
        return drawn === 'strip' ? layout.strip : drawn === 'menu' ? layout.oneTab : 0
      },
    })
    Object.defineProperty(Element.prototype, 'clientWidth', {
      configurable: true,
      get(this: Element) {
        if (this === document.documentElement) return 390
        const drawn = this.getAttribute('data-block-tabs')
        if (!drawn) return 0
        return Math.min(drawn === 'strip' ? layout.strip : layout.oneTab, layout.slot)
      },
    })
    rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const box = this.hasAttribute('data-row')
        ? { left: 16, right: 16 + layout.row, top: 80, bottom: 114 }
        : this.getAttribute('role') === 'radio'
          ? { left: 29, right: 139, top: 100, bottom: 128 }
          : { left: 0, right: 0, top: 0, bottom: 0 }
      return { ...box, width: box.right - box.left, height: box.bottom - box.top, x: box.left, y: box.top, toJSON() {} } as DOMRect
    })
  })

  afterEach(() => {
    if (hadObserver) (globalThis as { ResizeObserver?: unknown }).ResizeObserver = observer
    else delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver
    rect?.mockRestore()
    if (saved.scrollWidth) Object.defineProperty(HTMLElement.prototype, 'scrollWidth', saved.scrollWidth)
    else delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollWidth
    if (saved.clientWidth) Object.defineProperty(Element.prototype, 'clientWidth', saved.clientWidth)
    else delete (Element.prototype as unknown as Record<string, unknown>).clientWidth
    if (saved.offsetWidth) Object.defineProperty(HTMLElement.prototype, 'offsetWidth', saved.offsetWidth)
    else delete (HTMLElement.prototype as unknown as Record<string, unknown>).offsetWidth
  })
}
