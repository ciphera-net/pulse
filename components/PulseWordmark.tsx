import { EDITION_CAPTION } from '@/lib/edition'

/**
 * The logo's words on one line, where a lockup has room for one line only (the loading screen's title, Facet's
 * LoadingOverlay): "Pulse", or "Pulse Community Edition" in that edition. A site page's tab title ends with it too
 * (lib/utils/tabTitle.ts).
 */
export const PULSE_TITLE = EDITION_CAPTION === null ? 'Pulse' : `Pulse ${EDITION_CAPTION}`

const CAPTION = 'mt-[3px] whitespace-nowrap text-xs font-medium leading-none text-neutral-400'

/**
 * "Pulse" in a logo lockup, beside the icon: the sidebar, the setup screens, the Community Edition's sign-in and first
 * run, and the signed-out page. Where this edition has a caption (lib/edition.ts, EDITION_CAPTION) it stands under the
 * name, as picked on 10-12-2026 ("A · Stacked, grey"): the name keeps its own classes at line height 1.15, and the
 * caption is 12 px, medium, the app's grey, on one line, 3 px under it at line height 1. Without a caption this is the
 * one span it always was, so Cloud's markup does not change.
 *
 * `className` is the name's classes; `captionClassName` adds to the caption's (the sidebar fades both as it closes).
 */
export function PulseWordmark({ className, captionClassName }: { className: string; captionClassName?: string }) {
  if (EDITION_CAPTION === null) return <span className={className}>Pulse</span>
  return (
    <span className="flex flex-col">
      <span className={`${className} leading-[1.15]`}>Pulse</span>
      <span className={captionClassName ? `${CAPTION} ${captionClassName}` : CAPTION}>{EDITION_CAPTION}</span>
    </span>
  )
}
