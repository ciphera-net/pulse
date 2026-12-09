/**
 * A page that loaded without its files recovers by itself (27-11-2026).
 *
 * The dashboard draws everything with JavaScript, and its stylesheets and scripts come from the
 * static host (static.ciphera.net). A load at a moment that host cannot be reached (a
 * Mac waking, a reconnect, a flaky network) left the page showing only the skip link, and
 * nothing retried: Pulse/docs/audits/16-11-2026-blank-dashboard-and-performance-reports.md §7.
 *
 * bootRecoveryScript() is inline and blocking in <head> (app/layout.tsx), so it runs when every
 * file failed. It notes any of the page's own static files that fails to load before the page
 * settles, and once the page has loaded it also asks whether the styles applied (the body's
 * background comes from them, `bg-background`). If a file failed or the styles are missing, it
 * waits until the browser is online and a fresh request to that file answers, then reloads.
 *
 * Bounded: at most BOOT_RELOAD_LIMIT reloads in BOOT_RELOAD_WINDOW_MS, counted in sessionStorage.
 * Without sessionStorage it never reloads, so it cannot loop. A failure after the page settled (a
 * chunk a later client-side navigation asks for) is left to the app's own error page.
 *
 * The message (01-12-2026, option A "Glass plate": Pulse/docs/plans/27-11-2026-boot-message-plan.md):
 * when the first retry also fails (about 3.5 s after load) the page says so instead of staying blank,
 * "trying" while it retries and "stopped" once it cannot (the retries ran out, the reload limit, no
 * sessionStorage), then naming the host it cannot reach. The app's CSS is what failed, so the message
 * draws itself with inline styles: Pulse's own frame, quiet, and SiteCard's waiting plate in the middle,
 * in Geist from a copy on cdn.ciphera.net (another zone than the static host) with the system font
 * as the fallback.
 *
 * The same look is the dashboard's waiting face while its first answers are late (08-12-2026, PUL-110:
 * components/dashboard/DashboardConnecting.tsx). bootMessageHtml is the one source of it for both.
 *
 * The helpers below are embedded with Function.prototype.toString (as themeBootScript does), so
 * each must be self-contained: no imports, no outer variables.
 */

import { BOOT_MESSAGE_FONT, BOOT_MESSAGE_LOGO, BOOT_MESSAGE_STATUS } from '@/lib/boot-hosts'

export const BOOT_RELOAD_KEY = 'pulse_boot_reloads'
export const BOOT_RELOAD_LIMIT = 3
export const BOOT_RELOAD_WINDOW_MS = 10 * 60 * 1000
/** After the load event: Next's scripts have run by then, so a failure has been reported. */
export const BOOT_CHECK_AFTER_LOAD_MS = 1500
/** When the load event never comes (a request that hangs), the check runs this long after the script. */
export const BOOT_CHECK_LATEST_MS = 20000
export const BOOT_PROBE_FIRST_WAIT_MS = 2000
export const BOOT_PROBE_MAX_WAIT_MS = 30000
export const BOOT_PROBE_MAX_TRIES = 40
// The message's font, logo and status page are the edition's (lib/boot-hosts.ts).
export { BOOT_MESSAGE_FONT, BOOT_MESSAGE_LOGO, BOOT_MESSAGE_STATUS } from '@/lib/boot-hosts'

/** One of the page's own build files (Next writes them under /_next/static/, on any host). */
export function isStaticFile(url: string): boolean {
  return typeof url === 'string' && url.indexOf('/_next/static/') !== -1
}

/**
 * The styles did not apply: the body's background is set by them alone. A body without one
 * computes to a colour whose alpha is zero (four parts, the last one 0), or to `transparent`.
 */
export function stylesMissing(bodyBackground: string): boolean {
  if (!bodyBackground || bodyBackground === 'transparent') return true
  const alpha = /,\s*([0-9.]+)\s*\)$/.exec(bodyBackground)
  return alpha !== null && bodyBackground.split(',').length === 4 && Number(alpha[1]) === 0
}

/** The reload times still inside the window; anything unreadable counts as none. */
export function recentReloads(stored: string | null, now: number, windowMs: number): number[] {
  let list: unknown
  try {
    list = JSON.parse(stored || '[]')
  } catch {
    return []
  }
  if (!Array.isArray(list)) return []
  return list.filter((t) => typeof t === 'number' && now - t >= 0 && now - t < windowMs)
}

/** The same file, fresh: a query no cache holds, so neither the browser nor the service worker answers it. */
export function probeUrl(url: string, now: number): string {
  return url + (url.indexOf('?') === -1 ? '?' : '&') + 'boot-probe=' + now
}

/** The host part of a URL, '' when it has none. */
export function hostOf(url: string): string {
  const m = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]+)/i.exec(url || '')
  return m ? m[1] : ''
}

/**
 * The message's words (humanizer pass 27-11-2026, the plan's "Words"): the title, then the body around the host it
 * names, as [title, before, host, after]. While it keeps trying, the body names no host.
 */
export function bootMessageWords(state: string, host: string): string[] {
  return state === 'stopped'
    ? ["Pulse still can't load", "Your browser can't reach ", host, ", where Pulse's files are. Check your connection, or allow that address in your ad blocker or company network, then reload."]
    : ["Pulse couldn't load", "Your browser couldn't reach the files Pulse runs on. It keeps trying, and the page opens by itself once they load.", '', '']
}

/** The page's theme as the theme boot script left it on <html>: `light`, or `theme-system` on a light device; else dark. */
export function bootMessageLight(classes: string, deviceLight: boolean): boolean {
  const c = ' ' + classes + ' '
  return c.indexOf(' light ') !== -1 || (c.indexOf(' theme-system ') !== -1 && deviceLight)
}

/**
 * The message's colours: ground, line, hairline, ink, muted, crumb, second link, brand ink, glass, the phone bar's
 * card, the blocks' fade, and the colour scheme. Production's tokens for each theme (compiled CSS, 27-11-2026).
 */
export type BootPalette = { g: string; l: string; h: string; i: string; m: string; c: string; k: string; b: string; s: string; d: string; o: string; cs: string }

/** The palette for the page's theme. Self-contained (embedded with toString), as is everything below it. */
export function bootMessagePalette(light: boolean): BootPalette {
  return light
    ? { g: 'rgb(244,244,244)', l: 'rgb(226,226,226)', h: 'rgba(10,10,10,0.08)', i: 'rgb(10,10,10)', m: 'rgb(82,82,82)', c: 'rgb(105,105,105)', k: 'rgb(38,38,38)', b: 'rgb(194,65,12)', s: 'rgba(255,255,255,0.82)', d: 'rgb(255,255,255)', o: '0.9', cs: 'light' }
    : { g: 'rgb(10,10,10)', l: 'rgb(38,38,38)', h: 'rgba(255,255,255,0.08)', i: 'rgb(255,255,255)', m: 'rgb(163,163,163)', c: 'rgb(115,115,115)', k: 'rgb(212,212,212)', b: 'rgb(253,94,15)', s: 'rgba(15,15,15,0.75)', d: 'rgb(15,15,15)', o: '0.75', cs: 'dark' }
}

/**
 * The message's look as one element's HTML: the ONE source of it (08-12-2026, PUL-110). Option A as approved on the
 * round 2 board: the app's frame drawn quiet (the rail's logo; the header's sidebar toggle and "Pulse"; the bordered
 * panel holding the dashboard's blocks as empty outlines, all measured on production /demo at 1440x1000; a header bar
 * on phones) and SiteCard's waiting plate in the middle: the pop-up glass, an orange dot, the title, the caption,
 * Reload and Status page. With no words (`w` null) it is the frame alone. The frame is hidden from screen readers; the
 * plate is the alert.
 *
 * Two pages draw it: the boot script over a page whose files failed (drawBootMessage, literal colours, since the CSS is
 * what failed), and the dashboard while its first answers are late (components/dashboard/DashboardConnecting.tsx,
 * colours from CSS custom properties, so the server's HTML follows the theme). `w` is [title, before, host, after];
 * the words are escaped here. The element is `position:fixed` over the whole window, at z-index `layer`.
 */
export function bootMessageHtml(id: string, state: string, p: BootPalette, F: string, phone: boolean, logo: string, status: string, w: string[] | null, layer: string): string {
  const esc = function (s: string) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  }
  const box = function (css: string, inner: string, hidden?: boolean) {
    return '<div' + (hidden ? ' aria-hidden="true"' : '') + ' style="' + css + '">' + inner + '</div>'
  }
  const bar = function (n: number) {
    return '<span style="display:block;height:40px;width:' + n + 'px;border:1px solid ' + p.l + ';box-sizing:border-box"></span>'
  }
  const block = 'border:1px solid ' + p.h + ';box-sizing:border-box;'
  let cells = ''
  for (let j = 0; j < (phone ? 2 : 5); j++) cells += box('flex:1' + (j ? ';border-top:1px solid ' + p.h : ''), '')
  const skeleton = box('display:flex;flex-direction:column;gap:12px;opacity:' + p.o,
    box('display:flex;justify-content:flex-end;gap:12px;height:44px;align-items:center', phone ? bar(96) + bar(130) : bar(142) + bar(40) + bar(165) + bar(40)) +
    box(block + 'display:flex;height:' + (phone ? 220 : 502) + 'px', box('width:' + (phone ? 120 : 236) + 'px;display:flex;flex-direction:column;border-right:1px solid ' + p.h, cells) + box('flex:1', '')) +
    (phone ? box(block + 'height:260px', '') : box('display:grid;grid-template-columns:1fr 1fr;gap:12px', box(block + 'height:442px', '') + box(block + 'height:442px', ''))), true)
  const link = 'font:500 12px/16px ' + F + ';background-color:transparent;border:0;padding:0;cursor:pointer;text-decoration:none;color:'
  const plate = w
    ? '<div role="alert" data-plate style="max-width:320px;box-sizing:border-box;padding:16px 20px;text-align:center;background-color:' + p.s +
      ';-webkit-backdrop-filter:blur(40px) saturate(1.5);backdrop-filter:blur(40px) saturate(1.5);border:1px solid ' + p.h + '">' +
      '<p style="margin:0;display:inline-flex;align-items:center;gap:8px;font:600 14px/20px ' + F + ';color:' + p.i + '">' +
      '<span aria-hidden="true" style="flex:none;width:6px;height:6px;border-radius:9999px;background-color:rgb(253,94,15)"></span><span data-title>' + esc(w[0]) + '</span></p>' +
      '<p data-body style="margin:4px 0 0;font:400 12px/16px ' + F + ';color:' + p.m + '">' + esc(w[1]) +
      (w[2] ? '<span style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:0.95em;color:' + p.i + '">' + esc(w[2]) + '</span>' + esc(w[3]) : '') + '</p>' +
      '<div style="margin-top:12px;display:flex;justify-content:center;gap:16px"><button type="button" data-reload style="' + link + p.b + '">Reload</button>' +
      (status ? '<a href="' + esc(status) + '" target="_blank" rel="noreferrer" style="' + link + p.k + '">Status page</a>' : '') + '</div></div>'
    : ''
  const center = box('position:absolute;inset:0;display:grid;place-items:center;padding:24px;box-sizing:border-box', plate)
  const size = phone ? 28 : 36
  const img = '<img alt="" src="' + esc(logo) + '" style="display:block;object-fit:contain;width:' + size + 'px;height:' + size + 'px">'
  const crumb = '<span style="font:500 14px/20px ' + F + ';color:' + p.c + '">Pulse</span>'
  const inner = phone
    ? box('flex:none;display:flex;align-items:center;gap:10px;padding:14px 16px;background-color:' + p.d + ';border-bottom:1px solid ' + p.l, img + crumb, true) +
      box('position:relative;flex:1;min-height:0;overflow:hidden;padding:16px;box-sizing:border-box', skeleton + center)
    : box('flex:none;width:64px;padding:16px 14px;box-sizing:border-box', img, true) +
      box('flex:1;min-width:0;display:flex;flex-direction:column',
        box('flex:none;height:46px;display:flex;align-items:center;gap:16px;padding:0 12px 0 18px;box-sizing:border-box',
          '<svg viewBox="0 0 256 256" width="20" height="20" style="fill:' + p.c + '"><path d="M216,40H40A16,16,0,0,0,24,56V200a16,16,0,0,0,16,16H216a16,16,0,0,0,16-16V56A16,16,0,0,0,216,40ZM40,56H80V200H40ZM216,200H96V56H216V200Z"/></svg>' + crumb, true) +
        box('position:relative;flex:1;min-height:0;margin:0 12px 12px 0;border:1px solid ' + p.l + ';overflow:hidden', box('padding:14px 64px 0', skeleton) + center))
  return '<div id="' + esc(id) + '" data-state="' + esc(state) + '" style="position:fixed;inset:0;z-index:' + layer + ';display:flex;flex-direction:' + (phone ? 'column' : 'row') +
    ';background-color:' + p.g + ';color:' + p.i + ';font-family:' + F + ';-webkit-font-smoothing:antialiased;color-scheme:' + p.cs + ';overflow:hidden">' + inner + '</div>'
}

/**
 * Draws the message over the page and returns it: bootMessageHtml's element with the page's theme, in Geist from
 * `font` (a copy on another zone than the static host) with the system font behind it. `html` and `palette` are
 * bootMessageHtml and bootMessagePalette, passed in because each embedded helper must stand alone. Whatever sits
 * under the message (the bare skip link) is made inert.
 */
export function drawBootMessage(state: string, w: string[], light: boolean, phone: boolean, font: string, logo: string, status: string, reload: () => void,
  html: (id: string, state: string, p: BootPalette, F: string, phone: boolean, logo: string, status: string, w: string[] | null, layer: string) => string,
  palette: (light: boolean) => BootPalette): HTMLElement {
  const F = "PulseBootGeist,Geist,system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif"
  const holder = document.createElement('div')
  holder.innerHTML = html('pulse-boot-message', state, palette(light), F, phone, logo, status, w, '2147483000')
  const root = holder.firstElementChild as HTMLElement
  root.setAttribute('data-theme', light ? 'light' : 'dark')
  const face = document.createElement('style')
  face.textContent = '@font-face{font-family:PulseBootGeist;font-style:normal;font-weight:100 900;font-display:swap;src:url(' + font + ') format("woff2")}'
  root.appendChild(face)
  const pic = root.querySelector('img') as HTMLImageElement
  pic.onerror = function () { pic.style.visibility = 'hidden' }
  ;(root.querySelector('[data-reload]') as HTMLElement).addEventListener('click', function () { reload() })
  const old = document.getElementById('pulse-boot-message')
  if (old) old.remove()
  document.body.appendChild(root)
  const under = document.body.children
  for (let k = 0; k < under.length; k++) {
    if (under[k] !== root) {
      under[k].setAttribute('inert', '')
      under[k].setAttribute('aria-hidden', 'true')
    }
  }
  return root
}

export function bootRecoveryScript(): string {
  return `(function(){try{
var KEY=${JSON.stringify(BOOT_RELOAD_KEY)},LIMIT=${BOOT_RELOAD_LIMIT},WINDOW=${BOOT_RELOAD_WINDOW_MS};
var isStatic=${isStaticFile.toString()};
var missing=${stylesMissing.toString()};
var recent=${recentReloads.toString()};
var fresh=${probeUrl.toString()};
var hostOf=${hostOf.toString()};
var words=${bootMessageWords.toString()};
var isLight=${bootMessageLight.toString()};
var palette=${bootMessagePalette.toString()};
var html=${bootMessageHtml.toString()};
var draw=${drawBootMessage.toString()};
var failed='',settled=false,loaded=false,target='',shown='';
function show(s){if(shown===s)return;shown=s;try{var mq=window.matchMedia&&window.matchMedia('(prefers-color-scheme: light)');
draw(s,words(s,hostOf(target)||location.host||''),isLight(document.documentElement.className,!!(mq&&mq.matches)),window.innerWidth<768,${JSON.stringify(BOOT_MESSAGE_FONT)},${JSON.stringify(BOOT_MESSAGE_LOGO)},${JSON.stringify(BOOT_MESSAGE_STATUS)},function(){location.reload();},html,palette);}catch(x){}}
window.addEventListener('error',function(e){if(settled)return;var t=e&&e.target;if(!t||t===window||!t.tagName)return;
var u=t.tagName==='LINK'?t.href:(t.tagName==='SCRIPT'?t.src:'');if(u&&isStatic(u)&&!failed)failed=u;},true);
function firstStatic(){var els=document.querySelectorAll('link[rel="stylesheet"],script[src]');for(var i=0;i<els.length;i++){var u=els[i].href||els[i].src||'';if(isStatic(u))return u;}return '';}
function check(){if(settled)return;settled=true;var bg='';try{bg=getComputedStyle(document.body).backgroundColor;}catch(x){}
if(!failed&&!missing(bg))return;target=failed||firstStatic()||(location.origin+'/manifest.json');
var store,done;try{store=window.sessionStorage;done=recent(store.getItem(KEY),Date.now(),WINDOW);}catch(x){show('stopped');return;}
if(done.length>=LIMIT){show('stopped');return;}var wait=${BOOT_PROBE_FIRST_WAIT_MS},tries=0;
function attempt(){if(++tries>${BOOT_PROBE_MAX_TRIES}){show('stopped');return;}if(navigator.onLine===false){show('trying');window.addEventListener('online',attempt,{once:true});return;}
fetch(fresh(target,Date.now()),{mode:'no-cors',cache:'no-store'}).then(function(){try{done.push(Date.now());store.setItem(KEY,JSON.stringify(done));}catch(x){show('stopped');return;}location.reload();},
function(){show('trying');wait=Math.min(wait*2,${BOOT_PROBE_MAX_WAIT_MS});setTimeout(attempt,wait);});}
setTimeout(attempt,wait);}
window.addEventListener('load',function(){loaded=true;setTimeout(check,${BOOT_CHECK_AFTER_LOAD_MS});});
setTimeout(function(){if(!loaded)check();},${BOOT_CHECK_LATEST_MS});
}catch(e){}})();`
}
