// * The maintenance notice's drawing (the Uptime module's phase 5; owner rulings R4, R22, R39 and R43): what a visitor
// * sees on a site while planned work is coming or going on. ONE file for both places it is drawn: notice.js on a site's
// * pages (tracker/notice.ts bundles it) and the preview in the dashboard's Plan maintenance popup, so the preview is the
// * notice. From round 8's drawing (Pulse/docs/data/23-11-2026-uptime-page/lab/static/notice.js).
// *
// * What R4 holds it to, and how this file keeps to it:
// *   - plain text only: every word goes in through textContent, never as markup (the two icons are constants);
// *   - from 24 hours before the work until it ends (the server answers only then; this file checks again);
// *   - nothing stored on the visitor's device: closing it hides it on this page only (Pulse's public copy says its
// *     scripts store nothing, and this file keeps that true);
// *   - its own shadow root, so the site's styles cannot reach it and it cannot reach the site's.
// * The times are drawn in the VISITOR's time zone. Three looks, the site's choice (R22): top (a bar across the top, in
// * the page's flow; the default), bottom (a bar along the bottom), corner (a card in the corner). Its one link (R4) is
// * "Status page", to the site's published status page, when the site owner asks for it (round 8).

/** A notice's text, at most this many characters (R4; the server and its table hold the same). */
export const NOTICE_TEXT_LIMIT = 120
/** How long before the work its notice shows (R4). */
export const NOTICE_LEAD_MS = 86_400_000

export type NoticeLook = 'top' | 'bottom' | 'corner'

export interface NoticeData {
  startMs: number
  endMs: number
  text: string
  /** The site's status page (R4's one link): an https address the server answers, or null for none. */
  statusUrl?: string | null
  /** Now, for the preview's "the evening before"; the visitor's clock otherwise. */
  now?: number
}

/** The link's address, if it is one a notice may carry: https only (never a script or a page-relative address). */
export function noticeLinkHref(url: unknown): string | null {
  if (typeof url !== 'string' || !url.startsWith('https://')) return null
  try {
    return new URL(url).protocol === 'https:' ? url : null
  } catch {
    return null
  }
}

const CSS = [
  ':host{all:initial}',
  '.n{box-sizing:border-box;font:400 14px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#d4d4d4;background:#171717;-webkit-font-smoothing:antialiased}',
  '.n *{box-sizing:border-box}',
  '.n svg{flex:none;display:block}',
  '.t{font-weight:600;color:#fafafa}',
  '.w{color:#e5e5e5;font-variant-numeric:tabular-nums}',
  '.x{color:#a3a3a3}',
  '.c{appearance:none;border:0;background:transparent;color:#a3a3a3;width:32px;height:32px;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0}',
  '.c:hover{color:#fafafa}',
  '.c:focus-visible{outline:2px solid #fd5e0f;outline-offset:2px}',
  // * The one link (round 8): underlined in the notice's grey, white under the pointer.
  '.l{color:#fafafa;text-decoration:underline;text-decoration-color:#737373;text-underline-offset:3px;white-space:nowrap}',
  '.l:hover{text-decoration-color:#fafafa}',
  '.l:focus-visible{outline:2px solid #fd5e0f;outline-offset:2px}',
  // * A card in the corner: fixed, so the page under it never moves.
  '.corner{position:fixed;right:16px;bottom:16px;z-index:2147483000;width:340px;max-width:calc(100vw - 24px);border:1px solid #2a2a2a;box-shadow:0 10px 30px rgba(0,0,0,.22);padding:14px 8px 14px 16px;display:flex;gap:10px}',
  '.corner .ic{margin-top:2px;color:#a3a3a3}',
  '.corner .b{flex:1;min-width:0;display:grid;gap:2px}',
  '.corner .x{margin-top:4px}',
  '.corner .l{margin-top:6px;justify-self:start}',
  '.corner .c{margin:-6px 0 0 0}',
  // * A bar along the bottom: fixed too. A bar across the top: in the page's flow, so the page moves down by its height.
  '.bottom,.top{width:100%;display:flex;align-items:center;justify-content:center;gap:10px;padding:10px 52px 10px 16px;position:relative}',
  '.bottom{position:fixed;left:0;right:0;bottom:0;z-index:2147483000;border-top:1px solid #2a2a2a}',
  '.top{border-bottom:1px solid #2a2a2a}',
  '.bottom .b,.top .b{min-width:0}',
  '.bottom .ic,.top .ic{color:#a3a3a3}',
  '.bottom .c,.top .c{position:absolute;right:8px;top:50%;transform:translateY(-50%)}',
  '.sep{color:#525252;margin:0 6px}',
  // * In the dashboard's preview the notice sits in place, at the width a visitor sees it.
  '.pv.corner,.pv.bottom{position:static;margin:0}',
  '.pv.corner{max-width:100%}',
  '@media (max-width:560px){',
  '.corner{left:12px;right:12px;bottom:12px;width:auto;max-width:none}',
  '.bottom,.top{justify-content:flex-start;align-items:flex-start}',
  '.bottom .ic,.top .ic{margin-top:2px}',
  '.bottom .c,.top .c{top:6px;transform:none}',
  '.pv.corner{width:340px;max-width:100%}',
  '}',
].join('')

// * Phosphor's Wrench and X (regular), as constant markup: no visitor-supplied value is ever parsed as HTML.
const WRENCH = '<svg width="16" height="16" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M226.76 69a8 8 0 0 0-12.84-2.88l-40.3 37.19-17.23-3.7-3.7-17.23 37.19-40.3A8 8 0 0 0 187 29.24 72 72 0 0 0 88 96a72.34 72.34 0 0 0 6 28.94L33.79 177c-.15.12-.29.26-.43.39a32 32 0 0 0 45.26 45.26c.13-.13.27-.28.39-.42L131.06 162A72 72 0 0 0 232 96a71.56 71.56 0 0 0-5.24-27ZM160 152a56.14 56.14 0 0 1-27.07-7 8 8 0 0 0-9.92 1.77l-55.9 64.74a16 16 0 0 1-22.62-22.62L109.18 133a8 8 0 0 0 1.77-9.93 56 56 0 0 1 58.36-82.31l-31.2 33.81a8 8 0 0 0-1.94 7.1l5.66 26.33a8 8 0 0 0 6.14 6.14l26.35 5.66a8 8 0 0 0 7.1-1.94l33.81-31.2A56.06 56.06 0 0 1 160 152Z"/></svg>'
const CLOSE = '<svg width="14" height="14" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M205.66 194.34a8 8 0 0 1-11.32 11.32L128 139.31l-66.34 66.35a8 8 0 0 1-11.32-11.32L116.69 128 50.34 61.66a8 8 0 0 1 11.32-11.32L128 116.69l66.34-66.35a8 8 0 0 1 11.32 11.32L139.31 128Z"/></svg>'

function el(tag: string, cls: string, text?: string): HTMLElement {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text != null) e.textContent = text
  return e
}

const time = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })
const dayKey = (ms: number) => { const d = new Date(ms); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate() }

/** The work's day and times, in the visitor's own time: "Tomorrow, 02:00 to 03:00" or "Until 03:00". */
export function noticeWhen(startMs: number, endMs: number, now: number): string {
  if (startMs <= now) return `Until ${time(endMs)}`
  const day = dayKey(startMs) === dayKey(now) ? 'Today' : dayKey(startMs) === dayKey(now + NOTICE_LEAD_MS) ? 'Tomorrow'
    : new Date(startMs).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
  return `${day}, ${time(startMs)} to ${time(endMs)}`
}

/** The look asked, or the default (the top bar) for anything else. */
export const noticeLook = (look: unknown): NoticeLook => (look === 'corner' || look === 'bottom' ? look : 'top')

/**
 * Draws the notice into `host` (in its own shadow root) and returns the root, or null outside the 24 hours before the
 * work and the work itself. `preview` draws it in place whatever the time, for the dashboard's popup.
 */
export function drawNotice(host: HTMLElement, data: NoticeData, opts: { look?: unknown; preview?: boolean } = {}): ShadowRoot | null {
  const now = data.now ?? Date.now()
  const look = noticeLook(opts.look)
  const preview = !!opts.preview
  if (!preview && (now < data.startMs - NOTICE_LEAD_MS || now >= data.endMs)) return null
  const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' })
  while (root.firstChild) root.removeChild(root.firstChild)
  root.appendChild(el('style', '', CSS))

  const title = data.startMs <= now ? 'Maintenance in progress' : 'Planned maintenance'
  const when = noticeWhen(data.startMs, data.endMs, now)
  const text = String(data.text || '').slice(0, NOTICE_TEXT_LIMIT)
  const box = el('div', `n ${look}${preview ? ' pv' : ''}`)
  box.setAttribute('role', 'status')
  box.setAttribute('data-pulse-notice', look)
  const icon = el('span', 'ic')
  icon.innerHTML = WRENCH
  const body = el('div', 'b')
  // * The preview draws the link with no address of its own (the popup does not navigate anywhere).
  const href = preview && data.statusUrl ? '#' : noticeLinkHref(data.statusUrl)
  let link: HTMLAnchorElement | null = null
  if (href) {
    link = el('a', 'l', 'Status page') as HTMLAnchorElement
    link.href = href
  }
  if (look === 'corner') {
    body.appendChild(el('span', 't', title))
    body.appendChild(el('span', 'w', when))
    if (text) body.appendChild(el('span', 'x', text))
    if (link) body.appendChild(link)
  } else {
    const line = el('span', '')
    line.appendChild(el('span', 't', title))
    line.appendChild(el('span', 'sep', '·'))
    line.appendChild(el('span', 'w', when + (text ? '.' : '')))
    if (text) {
      line.appendChild(document.createTextNode(' '))
      line.appendChild(el('span', 'x', text))
    }
    if (link) {
      line.appendChild(document.createTextNode(' '))
      line.appendChild(link)
    }
    body.appendChild(line)
  }
  const close = el('button', 'c') as HTMLButtonElement
  close.type = 'button'
  close.setAttribute('aria-label', 'Hide this notice')
  close.innerHTML = CLOSE
  close.addEventListener('click', () => box.remove())
  box.appendChild(icon)
  box.appendChild(body)
  box.appendChild(close)
  root.appendChild(box)
  return root
}
