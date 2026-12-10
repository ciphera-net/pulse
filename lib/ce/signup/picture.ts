/**
 * The picture of the visitor's site, for the sign-up page's device (owner rulings R55, R80; Pulse's design:
 * Pulse/docs/plans/05-12-2026-site-picture-before-creation-design.md).
 *
 * A look-up that found the site carries a ticket (lookup.ts). Pulse draws the site's first screen and keeps it
 * 30 minutes; this asks with the ticket until the picture is there: `POST /api/tools/site-lookup/picture`, the ticket
 * in the body so it is in no access log, no cookie. Pulse answers 202 while it draws, 200 with the WebP, 404 when none
 * will come.
 *
 * 🔴 NOTHING WAITS ON IT. A picture that never comes is the page without its device, which is never an error: the
 * site's tabs stand on the horizon's rim instead. Every fault reads as "none".
 * 🔴 THE TICKET IS NEVER STORED. It opens a picture of the site the visitor typed, whose address the tab keeps only
 * sealed (owner ruling R30); it lives in memory, so a reload simply has no picture.
 */

import { setupCodeHeaders } from './setup-code'

export const PICTURE_URL = '/api/tools/site-lookup/picture'

/** How often a picture being drawn is asked for again, and for how long at most. */
export const PICTURE_ASK_MS = 1_000
export const PICTURE_WAIT_MS = 45_000

/** One ask: the picture as a `data:` URL, "being drawn", or none. */
export type PictureAnswer = { state: 'ready'; src: string } | { state: 'drawing' } | { state: 'none' }

export interface PictureDeps {
  fetch: typeof fetch
  /** The setup code the page was opened with (lib/ce/signup/setup-code.ts): the picture takes it as the look-up does. */
  setupCode?: string | null
}

/**
 * The picture as a `data:` URL: the identity site's Content-Security-Policy admits `data:` images and no `blob:`, and
 * a picture of at most 128 KiB (Pulse's cap) is a fine size for one.
 */
function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('no data URL')))
    reader.onerror = () => reject(reader.error ?? new Error('read failed'))
    reader.readAsDataURL(blob)
  })
}

export async function askForPicture(ticket: string, deps: PictureDeps): Promise<PictureAnswer> {
  try {
    const res = await deps.fetch(PICTURE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...setupCodeHeaders(deps.setupCode) },
      body: JSON.stringify({ ticket }),
      credentials: 'omit',
    })
    if (res.status === 202) return { state: 'drawing' }
    if (res.status !== 200 || !(res.headers.get('Content-Type') ?? '').startsWith('image/webp')) return { state: 'none' }
    return { state: 'ready', src: await dataUrl(await res.blob()) }
  } catch {
    return { state: 'none' }
  }
}

/**
 * Asks with `ticket` each second while the picture is drawn, for 45 seconds at most, and answers its `data:` URL, or
 * null when none comes. `alive` is asked between tries, so a page that moved on stops asking.
 */
export async function waitForPicture(
  ticket: string,
  deps: PictureDeps & { sleep: (ms: number) => Promise<void>; now: () => number; alive: () => boolean },
): Promise<string | null> {
  const until = deps.now() + PICTURE_WAIT_MS
  while (deps.alive() && deps.now() < until) {
    const got = await askForPicture(ticket, deps)
    if (got.state === 'ready') return got.src
    if (got.state === 'none') return null
    await deps.sleep(PICTURE_ASK_MS)
  }
  return null
}

export type LoadDeps = PictureDeps & {
  sleep: (ms: number) => Promise<void>
  now: () => number
  alive: () => boolean
  /** Decodes the picture (an `Image`'s `decode()` in the page): it rejects when the bytes are no picture. */
  decode: (src: string) => Promise<void>
}

/**
 * Waits for the picture of `ticket` and decodes it before answering, so the device rises with it already drawn: a
 * picture decoded on the way up makes the rise stutter. Null when none came, it would not decode, or the page moved on.
 */
export async function loadSitePicture(ticket: string, deps: LoadDeps): Promise<string | null> {
  const src = await waitForPicture(ticket, deps)
  if (!src || !deps.alive()) return null
  try {
    await deps.decode(src)
  } catch {
    return null
  }
  return deps.alive() ? src : null
}

/** What the device shows for the chosen site. `failed` puts the site's tabs on the horizon's rim instead (R55). */
export type SitePicture = { state: 'none' } | { state: 'taking' } | { state: 'ready'; src: string } | { state: 'failed' }

/**
 * The picture's state for `site`, from what has come back (`got`: a ticket and its picture, null when none came). No
 * site: none. A site that did not open, or a look that brought no ticket (pictures paused, a limit reached): failed at
 * once, with nothing to wait for. Otherwise taking until its own ticket has an answer: an answer for another ticket
 * (the site before a change) is not this site's.
 */
export function sitePicture(
  site: { reached: boolean; picture?: string | null } | null,
  got: { ticket: string; src: string | null } | null,
): SitePicture {
  if (!site) return { state: 'none' }
  if (!site.reached || !site.picture) return { state: 'failed' }
  if (!got || got.ticket !== site.picture) return { state: 'taking' }
  return got.src ? { state: 'ready', src: got.src } : { state: 'failed' }
}
