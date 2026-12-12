// * Pulse's maintenance notice (the Uptime module's phase 5; owner rulings R4, R22, R39 and R43). A site that plans
// * work with "On your site" on pastes this line beside the Pulse script, once (R39: a second tag; the tracker is not
// * changed):
// *
// *   <script defer data-domain="example.com" src="https://js.ciphera.net/notice.js"></script>
// *
// * On each page view it asks Pulse whether a notice is due on this site (GET <api>/api/v1/uptime-notice/<domain>; the
// * same answer for every visitor, cached a minute) and draws it from 24 hours before the work until it ends, in the
// * look the site chose (./noticeDraw.ts). It sends no cookie, stores nothing and reads nothing of the page or the
// * visitor; with nothing due, or any failure, it draws nothing and says nothing.
// *
// * Built by scripts/build-scripts.mjs into public/notice.js (minified, bundled with ./noticeDraw.ts) and
// * public/notice.debug.js (readable), published beside the tracker at js.ciphera.net.
import { drawNotice, noticeLook } from './noticeDraw'

;(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined' || typeof fetch !== 'function') return
  // * The tag names the site (data-domain) and, for a self-hosted Pulse, where to ask (data-api), as the tracker's does.
  const script = (document.currentScript as HTMLScriptElement | null) || document.querySelector<HTMLScriptElement>('script[src*="/notice.js"]')
  const attr = (name: string) => (script && script.getAttribute(`data-${name}`)) || ''
  const domain = (attr('domain') || location.hostname).replace(/^www\./, '').toLowerCase()
  if (!domain) return
  const api = (attr('api') || 'https://pulse-api.ciphera.net').replace(/\/+$/, '')

  function show(notice: { starts_at?: unknown; ends_at?: unknown; text?: unknown; look?: unknown; status_url?: unknown }) {
    const startMs = Date.parse(String(notice.starts_at))
    const endMs = Date.parse(String(notice.ends_at))
    if (!isFinite(startMs) || !isFinite(endMs) || document.getElementById('pulse-notice')) return
    const look = noticeLook(notice.look)
    const host = document.createElement('div')
    host.id = 'pulse-notice'
    // * The top bar goes first in the body, so the page moves down by its height; the others are fixed, so last.
    if (look === 'top') document.body.insertBefore(host, document.body.firstChild)
    else document.body.appendChild(host)
    const statusUrl = typeof notice.status_url === 'string' ? notice.status_url : null
    if (!drawNotice(host, { startMs, endMs, text: typeof notice.text === 'string' ? notice.text : '', statusUrl }, { look })) host.remove()
  }

  function run() {
    fetch(`${api}/api/v1/uptime-notice/${encodeURIComponent(domain)}`, { credentials: 'omit', mode: 'cors' })
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => { if (body && body.notice && typeof body.notice === 'object') show(body.notice) })
      .catch(() => undefined)
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run, { once: true })
  else run()
})()
