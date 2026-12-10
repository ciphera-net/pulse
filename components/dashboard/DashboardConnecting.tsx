'use client'

/**
 * The dashboard's face while its first answers are late (08-12-2026, PUL-110; option B, "the outline with the glass
 * plate"). On 08-12 the road from the CDN to Pulse's servers broke for minutes, and every signed-in load stayed black:
 * the layout drew nothing while the session loaded (app/layout-content.tsx), and the first read waits 10 s, then 30 s
 * more on its retry (lib/api/client.ts). Audit: 08-12-2026-sites-blank-page.md.
 *
 * Now the dashboard's quiet outline shows at once, from the server's HTML, so the page is never blank. After 3 s the
 * glass plate says it is still connecting, with Reload and the status page; after 40 s (both tries of that first read)
 * it says Pulse can't reach its servers. The dashboard replaces it the moment the session has loaded.
 *
 * The look is the boot message's, drawn by the same function (bootMessageHtml in lib/boot-recovery.ts). Its colours
 * come from CSS custom properties set from the same palettes, so the server's HTML follows the theme the theme boot
 * script picked before the first paint. The server cannot know the window's width either, so the wide frame and the
 * phone frame are both in the HTML and a media query hides one (the boot script's 768 px line).
 */

import { useEffect, useRef, useState } from 'react'
import { BOOT_MESSAGE_LOGO, BOOT_MESSAGE_STATUS, bootMessageHtml, bootMessagePalette, type BootPalette } from '@/lib/boot-recovery'
import { reportClientEvent } from '@/lib/utils/clientEvents'

/** When the plate appears, counted from the start of the page load. */
export const CONNECTING_PLATE_AFTER_MS = 3_000
/** When the words change: the first read's 10 s and its one retry's 30 s have both run out (lib/api/client.ts). */
export const CONNECTING_STALLED_AFTER_MS = 40_000

export type ConnectingStage = 'outline' | 'waiting' | 'stalled'

/**
 * The plate's words (humanizer pass 08-12-2026, the never-black plan's "Words"), as [title, body, '', '']: none while
 * only the outline shows. Without a status page (the Community Edition) the last words do not point to one.
 */
export function connectingWords(stage: ConnectingStage, hasStatus: boolean): string[] | null {
  if (stage === 'outline') return null
  if (stage === 'stalled') {
    return [
      "Pulse can't reach its servers",
      (hasStatus ? 'Check your connection, or see the status page.' : 'Check your connection.') + ' Your dashboard opens by itself once they answer.',
      '',
      '',
    ]
  }
  return ['Still connecting to Pulse', "Your browser is still waiting for Pulse's servers. It keeps trying, and your dashboard opens by itself once they answer.", '', '']
}

const KEYS = ['g', 'l', 'h', 'i', 'm', 'c', 'k', 'b', 's', 'd', 'o', 'cs'] as const
const THEMED = Object.fromEntries(KEYS.map((k) => [k, `var(--pulse-wait-${k})`])) as BootPalette
const FONT = "var(--font-geist-sans),Geist,system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif"
const WIDE = 'pulse-wait-wide'
const NARROW = 'pulse-wait-narrow'

function customProperties(p: BootPalette): string {
  return KEYS.map((k) => `--pulse-wait-${k}:${p[k]}`).join(';')
}

/**
 * The face's stylesheet: the palettes as custom properties (dark by default; light under `light`, and under
 * `theme-system` on a light device, bootMessageLight's rule), and the media queries that keep one frame of the two.
 */
export function connectingCss(): string {
  const dark = customProperties(bootMessagePalette(false))
  const light = customProperties(bootMessagePalette(true))
  return (
    `.pulse-wait{${dark}}html.light .pulse-wait{${light}}` +
    `@media (prefers-color-scheme: light){html.theme-system .pulse-wait{${light}}}` +
    `@media (max-width: 767px){#${WIDE}{display:none!important}}` +
    `@media (min-width: 768px){#${NARROW}{display:none!important}}`
  )
}

/** Both frames for a stage, as HTML. */
export function connectingHtml(stage: ConnectingStage, status: string = BOOT_MESSAGE_STATUS, logo: string = BOOT_MESSAGE_LOGO): string {
  const words = connectingWords(stage, status !== '')
  return (
    bootMessageHtml(WIDE, stage, THEMED, FONT, false, logo, status, words, '0') +
    bootMessageHtml(NARROW, stage, THEMED, FONT, true, logo, status, words, '0')
  )
}

/** Milliseconds since the page started loading: the face appears only on a full load, while the session loads. */
function sinceLoad(): number {
  return typeof performance === 'undefined' ? 0 : performance.now()
}

export default function DashboardConnecting({ elapsed = sinceLoad }: { elapsed?: () => number }) {
  const [stage, setStage] = useState<ConnectingStage>('outline')
  const shown = useRef<ConnectingStage>('outline')
  const holder = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const at = elapsed()
    const timers = [
      setTimeout(() => setStage('waiting'), Math.max(0, CONNECTING_PLATE_AFTER_MS - at)),
      setTimeout(() => setStage('stalled'), Math.max(0, CONNECTING_STALLED_AFTER_MS - at)),
    ]
    return () => timers.forEach(clearTimeout)
  }, [elapsed])

  // * A slow start leaves a record on the dashboard's own origin (/api/client-errors), which works when the road to
  // * the API is the broken part: once when the plate shows, once at 40 s, and how long it took when the face goes.
  useEffect(() => {
    shown.current = stage
    if (stage !== 'outline') reportClientEvent('dashboard_start_slow', stage)
  }, [stage])
  useEffect(() => {
    return () => {
      if (shown.current !== 'outline') reportClientEvent('dashboard_start_slow', `ended:${Math.round(elapsed() / 1000)}s`)
    }
  }, [elapsed])

  // * Reload: the plate is HTML from bootMessageHtml, so its button is reached through the holder, which stays while
  // * the stages replace what is inside it.
  useEffect(() => {
    const el = holder.current
    if (!el) return
    const onClick = (e: Event) => {
      if ((e.target as Element | null)?.closest?.('[data-reload]')) window.location.reload()
    }
    el.addEventListener('click', onClick)
    return () => el.removeEventListener('click', onClick)
  }, [])

  // * The logo hides itself if it cannot load, as the boot message's does. It may have failed before this ran (the
  // * server's HTML loads it before the scripts do).
  useEffect(() => {
    holder.current?.querySelectorAll('img').forEach((img) => {
      const hide = () => {
        img.style.visibility = 'hidden'
      }
      if (img.complete && img.naturalWidth === 0 && img.getAttribute('src')) hide()
      else img.onerror = hide
    })
  }, [stage])

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: connectingCss() }} />
      <div ref={holder} className="pulse-wait" aria-busy="true" dangerouslySetInnerHTML={{ __html: connectingHtml(stage) }} />
    </>
  )
}
