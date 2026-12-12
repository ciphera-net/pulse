"use strict";
(() => {
  // tracker/noticeDraw.ts
  var NOTICE_TEXT_LIMIT = 120;
  var NOTICE_LEAD_MS = 864e5;
  function noticeLinkHref(url) {
    if (typeof url !== "string" || !url.startsWith("https://")) return null;
    try {
      return new URL(url).protocol === "https:" ? url : null;
    } catch (e) {
      return null;
    }
  }
  var CSS = [
    ":host{all:initial}",
    '.n{box-sizing:border-box;font:400 14px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#d4d4d4;background:#171717;-webkit-font-smoothing:antialiased}',
    ".n *{box-sizing:border-box}",
    ".n svg{flex:none;display:block}",
    ".t{font-weight:600;color:#fafafa}",
    ".w{color:#e5e5e5;font-variant-numeric:tabular-nums}",
    ".x{color:#a3a3a3}",
    ".c{appearance:none;border:0;background:transparent;color:#a3a3a3;width:32px;height:32px;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0}",
    ".c:hover{color:#fafafa}",
    ".c:focus-visible{outline:2px solid #fd5e0f;outline-offset:2px}",
    // * The one link (round 8): underlined in the notice's grey, white under the pointer.
    ".l{color:#fafafa;text-decoration:underline;text-decoration-color:#737373;text-underline-offset:3px;white-space:nowrap}",
    ".l:hover{text-decoration-color:#fafafa}",
    ".l:focus-visible{outline:2px solid #fd5e0f;outline-offset:2px}",
    // * A card in the corner: fixed, so the page under it never moves.
    ".corner{position:fixed;right:16px;bottom:16px;z-index:2147483000;width:340px;max-width:calc(100vw - 24px);border:1px solid #2a2a2a;box-shadow:0 10px 30px rgba(0,0,0,.22);padding:14px 8px 14px 16px;display:flex;gap:10px}",
    ".corner .ic{margin-top:2px;color:#a3a3a3}",
    ".corner .b{flex:1;min-width:0;display:grid;gap:2px}",
    ".corner .x{margin-top:4px}",
    ".corner .l{margin-top:6px;justify-self:start}",
    ".corner .c{margin:-6px 0 0 0}",
    // * A bar along the bottom: fixed too. A bar across the top: in the page's flow, so the page moves down by its height.
    ".bottom,.top{width:100%;display:flex;align-items:center;justify-content:center;gap:10px;padding:10px 52px 10px 16px;position:relative}",
    ".bottom{position:fixed;left:0;right:0;bottom:0;z-index:2147483000;border-top:1px solid #2a2a2a}",
    ".top{border-bottom:1px solid #2a2a2a}",
    ".bottom .b,.top .b{min-width:0}",
    ".bottom .ic,.top .ic{color:#a3a3a3}",
    ".bottom .c,.top .c{position:absolute;right:8px;top:50%;transform:translateY(-50%)}",
    ".sep{color:#525252;margin:0 6px}",
    // * In the dashboard's preview the notice sits in place, at the width a visitor sees it.
    ".pv.corner,.pv.bottom{position:static;margin:0}",
    ".pv.corner{max-width:100%}",
    "@media (max-width:560px){",
    ".corner{left:12px;right:12px;bottom:12px;width:auto;max-width:none}",
    ".bottom,.top{justify-content:flex-start;align-items:flex-start}",
    ".bottom .ic,.top .ic{margin-top:2px}",
    ".bottom .c,.top .c{top:6px;transform:none}",
    ".pv.corner{width:340px;max-width:100%}",
    "}"
  ].join("");
  var WRENCH = '<svg width="16" height="16" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M226.76 69a8 8 0 0 0-12.84-2.88l-40.3 37.19-17.23-3.7-3.7-17.23 37.19-40.3A8 8 0 0 0 187 29.24 72 72 0 0 0 88 96a72.34 72.34 0 0 0 6 28.94L33.79 177c-.15.12-.29.26-.43.39a32 32 0 0 0 45.26 45.26c.13-.13.27-.28.39-.42L131.06 162A72 72 0 0 0 232 96a71.56 71.56 0 0 0-5.24-27ZM160 152a56.14 56.14 0 0 1-27.07-7 8 8 0 0 0-9.92 1.77l-55.9 64.74a16 16 0 0 1-22.62-22.62L109.18 133a8 8 0 0 0 1.77-9.93 56 56 0 0 1 58.36-82.31l-31.2 33.81a8 8 0 0 0-1.94 7.1l5.66 26.33a8 8 0 0 0 6.14 6.14l26.35 5.66a8 8 0 0 0 7.1-1.94l33.81-31.2A56.06 56.06 0 0 1 160 152Z"/></svg>';
  var CLOSE = '<svg width="14" height="14" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M205.66 194.34a8 8 0 0 1-11.32 11.32L128 139.31l-66.34 66.35a8 8 0 0 1-11.32-11.32L116.69 128 50.34 61.66a8 8 0 0 1 11.32-11.32L128 116.69l66.34-66.35a8 8 0 0 1 11.32 11.32L139.31 128Z"/></svg>';
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  var time = (ms) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
  var dayKey = (ms) => {
    const d = new Date(ms);
    return d.getFullYear() * 1e4 + (d.getMonth() + 1) * 100 + d.getDate();
  };
  function noticeWhen(startMs, endMs, now) {
    if (startMs <= now) return `Until ${time(endMs)}`;
    const day = dayKey(startMs) === dayKey(now) ? "Today" : dayKey(startMs) === dayKey(now + NOTICE_LEAD_MS) ? "Tomorrow" : new Date(startMs).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
    return `${day}, ${time(startMs)} to ${time(endMs)}`;
  }
  var noticeLook = (look) => look === "corner" || look === "bottom" ? look : "top";
  function drawNotice(host, data, opts = {}) {
    var _a, _b;
    const now = (_a = data.now) != null ? _a : Date.now();
    const look = noticeLook(opts.look);
    const preview = !!opts.preview;
    if (!preview && (now < data.startMs - NOTICE_LEAD_MS || now >= data.endMs)) return null;
    const root = (_b = host.shadowRoot) != null ? _b : host.attachShadow({ mode: "open" });
    while (root.firstChild) root.removeChild(root.firstChild);
    root.appendChild(el("style", "", CSS));
    const title = data.startMs <= now ? "Maintenance in progress" : "Planned maintenance";
    const when = noticeWhen(data.startMs, data.endMs, now);
    const text = String(data.text || "").slice(0, NOTICE_TEXT_LIMIT);
    const box = el("div", `n ${look}${preview ? " pv" : ""}`);
    box.setAttribute("role", "status");
    box.setAttribute("data-pulse-notice", look);
    const icon = el("span", "ic");
    icon.innerHTML = WRENCH;
    const body = el("div", "b");
    const href = preview && data.statusUrl ? "#" : noticeLinkHref(data.statusUrl);
    let link = null;
    if (href) {
      link = el("a", "l", "Status page");
      link.href = href;
    }
    if (look === "corner") {
      body.appendChild(el("span", "t", title));
      body.appendChild(el("span", "w", when));
      if (text) body.appendChild(el("span", "x", text));
      if (link) body.appendChild(link);
    } else {
      const line = el("span", "");
      line.appendChild(el("span", "t", title));
      line.appendChild(el("span", "sep", "\xB7"));
      line.appendChild(el("span", "w", when + (text ? "." : "")));
      if (text) {
        line.appendChild(document.createTextNode(" "));
        line.appendChild(el("span", "x", text));
      }
      if (link) {
        line.appendChild(document.createTextNode(" "));
        line.appendChild(link);
      }
      body.appendChild(line);
    }
    const close = el("button", "c");
    close.type = "button";
    close.setAttribute("aria-label", "Hide this notice");
    close.innerHTML = CLOSE;
    close.addEventListener("click", () => box.remove());
    box.appendChild(icon);
    box.appendChild(body);
    box.appendChild(close);
    root.appendChild(box);
    return root;
  }

  // tracker/notice.ts
  (function() {
    if (typeof window === "undefined" || typeof document === "undefined" || typeof fetch !== "function") return;
    const script = document.currentScript || document.querySelector('script[src*="/notice.js"]');
    const attr = (name) => script && script.getAttribute(`data-${name}`) || "";
    const domain = (attr("domain") || location.hostname).replace(/^www\./, "").toLowerCase();
    if (!domain) return;
    const api = (attr("api") || "https://pulse-api.ciphera.net").replace(/\/+$/, "");
    function show(notice) {
      const startMs = Date.parse(String(notice.starts_at));
      const endMs = Date.parse(String(notice.ends_at));
      if (!isFinite(startMs) || !isFinite(endMs) || document.getElementById("pulse-notice")) return;
      const look = noticeLook(notice.look);
      const host = document.createElement("div");
      host.id = "pulse-notice";
      if (look === "top") document.body.insertBefore(host, document.body.firstChild);
      else document.body.appendChild(host);
      const statusUrl = typeof notice.status_url === "string" ? notice.status_url : null;
      if (!drawNotice(host, { startMs, endMs, text: typeof notice.text === "string" ? notice.text : "", statusUrl }, { look })) host.remove();
    }
    function run() {
      fetch(`${api}/api/v1/uptime-notice/${encodeURIComponent(domain)}`, { credentials: "omit", mode: "cors" }).then((res) => res.ok ? res.json() : null).then((body) => {
        if (body && body.notice && typeof body.notice === "object") show(body.notice);
      }).catch(() => void 0);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run, { once: true });
    else run();
  })();
})();
