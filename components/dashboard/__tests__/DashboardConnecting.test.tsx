// The dashboard's face while its first answers are late (PUL-110, option B): the outline at once and from the
// server's HTML, the glass plate after 3 s, "can't reach" after 40 s, counted from the page's start; the boot
// message's look from the same function (lib/boot-recovery.ts); one record of each slow start.
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import { renderToString } from 'react-dom/server'

const events: string[] = []
vi.mock('@/lib/utils/clientEvents', () => ({
  reportClientEvent: (name: string, detail?: string) => {
    events.push(detail ? `${name}:${detail}` : name)
  },
}))

import DashboardConnecting, {
  CONNECTING_PLATE_AFTER_MS,
  CONNECTING_STALLED_AFTER_MS,
  connectingCss,
  connectingHtml,
  connectingWords,
} from '../DashboardConnecting'
import { BOOT_MESSAGE_STATUS, bootMessagePalette } from '@/lib/boot-recovery'

const atStart = () => 0
const wide = (c: HTMLElement) => c.querySelector('#pulse-wait-wide') as HTMLElement
const plate = (c: HTMLElement) => c.querySelector('#pulse-wait-wide [role="alert"]')
const advance = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms)
  })

beforeEach(() => {
  vi.useFakeTimers()
  events.length = 0
})
afterEach(() => {
  vi.useRealTimers()
})

describe('the waiting face', () => {
  it('shows the outline at once: both frames, no plate, nothing reported', () => {
    const { container } = render(<DashboardConnecting elapsed={atStart} />)
    expect(wide(container)).not.toBeNull()
    expect(container.querySelector('#pulse-wait-narrow')).not.toBeNull()
    expect(wide(container).getAttribute('data-state')).toBe('outline')
    expect(container.querySelector('[role="alert"]')).toBeNull()
    expect(container.querySelector('.pulse-wait')!.getAttribute('aria-busy')).toBe('true')
    // The frame is the boot message's: the rail's logo, the header's sidebar toggle, the outlined blocks.
    expect(wide(container).querySelector('img')!.getAttribute('src')).toBe('https://cdn.ciphera.net/pulse/pulse_icon_no_margins.png')
    expect(wide(container).querySelector('svg')).not.toBeNull()
    expect(events).toEqual([])
  })

  it('shows the glass plate after 3 s, with Reload and the status page', () => {
    const { container } = render(<DashboardConnecting elapsed={atStart} />)
    advance(CONNECTING_PLATE_AFTER_MS - 1)
    expect(plate(container)).toBeNull()
    advance(1)
    const p = plate(container)!
    expect(wide(container).getAttribute('data-state')).toBe('waiting')
    expect(p.querySelector('[data-title]')!.textContent).toBe('Still connecting to Pulse')
    expect(p.querySelector('[data-body]')!.textContent).toBe(
      "Your browser is still waiting for Pulse's servers. It keeps trying, and your dashboard opens by itself once they answer.",
    )
    expect(p.querySelector('button')!.textContent).toBe('Reload')
    const status = p.querySelector('a')!
    expect(status.textContent).toBe('Status page')
    expect(status.getAttribute('href')).toBe(BOOT_MESSAGE_STATUS)
    expect(status.getAttribute('target')).toBe('_blank')
    expect(events).toEqual(['dashboard_start_slow:waiting'])
  })

  it("says Pulse can't reach its servers after 40 s", () => {
    const { container } = render(<DashboardConnecting elapsed={atStart} />)
    advance(CONNECTING_STALLED_AFTER_MS - 1)
    expect(plate(container)!.querySelector('[data-title]')!.textContent).toBe('Still connecting to Pulse')
    advance(1)
    const p = plate(container)!
    expect(wide(container).getAttribute('data-state')).toBe('stalled')
    expect(p.querySelector('[data-title]')!.textContent).toBe("Pulse can't reach its servers")
    expect(p.querySelector('[data-body]')!.textContent).toBe(
      'Check your connection, or see the status page. Your dashboard opens by itself once they answer.',
    )
    expect(events).toEqual(['dashboard_start_slow:waiting', 'dashboard_start_slow:stalled'])
  })

  it('counts from the start of the page load, not from when the scripts ran', () => {
    const { container } = render(<DashboardConnecting elapsed={() => 2_500} />)
    advance(499)
    expect(plate(container)).toBeNull()
    advance(1)
    expect(plate(container)).not.toBeNull()
  })

  it('a load that was already slow before the scripts ran shows the plate at once', () => {
    const { container } = render(<DashboardConnecting elapsed={() => 41_000} />)
    advance(0)
    expect(wide(container).getAttribute('data-state')).toBe('stalled')
  })

  it('Reload reloads the page', () => {
    const realLocation = window.location
    const reload = vi.fn()
    Object.defineProperty(window, 'location', { configurable: true, value: { ...realLocation, reload } })
    try {
      const { container } = render(<DashboardConnecting elapsed={atStart} />)
      advance(CONNECTING_PLATE_AFTER_MS)
      ;(plate(container)!.querySelector('button') as HTMLButtonElement).click()
      expect(reload).toHaveBeenCalledTimes(1)
      // Still wired after the stage replaced the plate.
      advance(CONNECTING_STALLED_AFTER_MS)
      ;(plate(container)!.querySelector('button') as HTMLButtonElement).click()
      expect(reload).toHaveBeenCalledTimes(2)
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: realLocation })
    }
  })

  it('records how long the start took once the face goes, after the plate showed', () => {
    let now = 0
    const view = render(<DashboardConnecting elapsed={() => now} />)
    advance(CONNECTING_PLATE_AFTER_MS)
    now = 7_400
    view.unmount()
    expect(events).toEqual(['dashboard_start_slow:waiting', 'dashboard_start_slow:ended:7s'])
  })

  it('control: a normal load (gone before 3 s) records nothing and never shows the plate', () => {
    const view = render(<DashboardConnecting elapsed={atStart} />)
    advance(CONNECTING_PLATE_AFTER_MS - 500)
    expect(plate(view.container)).toBeNull()
    view.unmount()
    advance(CONNECTING_STALLED_AFTER_MS)
    expect(events).toEqual([])
  })
})

describe('from the server, before any script runs', () => {
  it('is the outline in the HTML itself, both frames, no plate', () => {
    const html = renderToString(<DashboardConnecting elapsed={atStart} />)
    expect(html).toContain('id="pulse-wait-wide"')
    expect(html).toContain('id="pulse-wait-narrow"')
    expect(html).toContain('data-state="outline"')
    expect(html).not.toContain('role="alert"')
    expect(html).toContain('.pulse-wait{--pulse-wait-g:')
  })

  it('takes every colour from the stylesheet, so it follows the theme the boot script picked', () => {
    const html = connectingHtml('waiting')
    expect(html).toContain('background-color:var(--pulse-wait-g)')
    expect(html).toContain('color-scheme:var(--pulse-wait-cs)')
    // The one literal: the plate's orange dot, the same in both themes.
    expect(html).toContain('rgb(253,94,15)')
    expect(html.replaceAll('rgb(253,94,15)', '')).not.toMatch(/rgba?\(\s*\d/)
    expect(connectingHtml('outline')).not.toMatch(/rgba?\(\s*\d/)
  })

  it("the stylesheet is the boot message's palettes: dark by default, light under `light` and a light device's `theme-system`", () => {
    const css = connectingCss()
    const dark = bootMessagePalette(false)
    const light = bootMessagePalette(true)
    const block = (selector: string) => css.slice(css.indexOf(selector + '{') + selector.length + 1, css.indexOf('}', css.indexOf(selector + '{')))
    expect(block('.pulse-wait')).toContain(`--pulse-wait-g:${dark.g}`)
    expect(block('.pulse-wait')).toContain(`--pulse-wait-s:${dark.s}`)
    expect(block('.pulse-wait')).toContain('--pulse-wait-cs:dark')
    expect(block('html.light .pulse-wait')).toContain(`--pulse-wait-g:${light.g}`)
    expect(block('html.light .pulse-wait')).toContain('--pulse-wait-cs:light')
    expect(css).toContain(`@media (prefers-color-scheme: light){html.theme-system .pulse-wait{--pulse-wait-g:${light.g}`)
    expect(css).toContain('@media (max-width: 767px){#pulse-wait-wide{display:none!important}}')
    expect(css).toContain('@media (min-width: 768px){#pulse-wait-narrow{display:none!important}}')
  })

  it('draws the desktop frame and the phone bar, as the boot message does under 768 px', () => {
    const holder = document.createElement('div')
    holder.innerHTML = connectingHtml('outline')
    const [w, n] = [holder.querySelector('#pulse-wait-wide') as HTMLElement, holder.querySelector('#pulse-wait-narrow') as HTMLElement]
    expect(w.style.flexDirection).toBe('row')
    expect(w.querySelector('img')!.style.width).toBe('36px')
    expect(n.style.flexDirection).toBe('column')
    expect(n.querySelector('svg')).toBeNull()
    expect(n.querySelector('img')!.style.width).toBe('28px')
  })
})

describe('where the edition has no status page (the Community Edition)', () => {
  it('offers Reload alone, and the words do not point to a status page', () => {
    const holder = document.createElement('div')
    holder.innerHTML = connectingHtml('stalled', '')
    const p = holder.querySelector('#pulse-wait-wide [role="alert"]')!
    expect(p.querySelector('a')).toBeNull()
    expect(p.querySelector('button')!.textContent).toBe('Reload')
    expect(p.querySelector('[data-body]')!.textContent).toBe('Check your connection. Your dashboard opens by itself once they answer.')
    expect(connectingWords('outline', true)).toBeNull()
  })
})
