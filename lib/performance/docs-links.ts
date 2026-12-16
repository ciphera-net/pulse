// * Where a Lighthouse check is explained: its own page on docs.ciphera.net (pulse/audit/<slug>), never another site.
// * The 139 pages moved there from ciphera.net/learn in December 2026, and eight more were written for the checks the
// * learn articles never covered (third-party cookies, the Issues panel, Baseline and five more). A check without a
// * page gets no link: its description shows Lighthouse's words with their links taken out, so nothing on the page
// * sends a person to Google, Deque or anyone else. Keyed by the audit's id, never by a documentation URL: those carry
// * versions (Deque's rules moved from 4.11 to 4.14 and left 67 links pointing away), the id does not.

export const AUDIT_DOCS_BASE = 'https://docs.ciphera.net/pulse/audit'

/** Every check with a page on docs, by its page's name (the audit's id but for the two below). */
export const AUDIT_DOCS_PAGES: ReadonlySet<string> = new Set([
  'accesskeys', 'aria-allowed-attr', 'aria-allowed-role', 'aria-command-name', 'aria-conditional-attr',
  'aria-deprecated-role', 'aria-dialog-name', 'aria-hidden-body', 'aria-hidden-focus', 'aria-input-field-name',
  'aria-meter-name', 'aria-progressbar-name', 'aria-prohibited-attr', 'aria-required-attr', 'aria-required-children',
  'aria-required-parent', 'aria-roles', 'aria-text', 'aria-toggle-field-name', 'aria-tooltip-name',
  'aria-treeitem-name', 'aria-valid-attr', 'aria-valid-attr-value', 'autocomplete-valid', 'baseline', 'bf-cache',
  'bootup-time', 'button-name', 'bypass', 'cache-insight', 'canonical', 'charset', 'clickjacking-mitigation',
  'cls-culprits-insight', 'color-contrast', 'crawlable-anchors', 'csp-xss', 'cumulative-layout-shift',
  'custom-controls-labels', 'custom-controls-roles', 'definition-list', 'deprecations', 'dlitem', 'doctype',
  'document-latency-insight', 'document-title', 'dom-size-insight', 'duplicate-id-aria',
  'duplicated-javascript-insight', 'empty-heading', 'errors-in-console', 'first-contentful-paint', 'focus-traps',
  'focusable-controls', 'font-display-insight', 'forced-reflow-insight', 'form-field-multiple-labels', 'frame-title',
  'frame-title-unique', 'geolocation-on-start', 'has-hsts', 'heading-order', 'hreflang', 'html-has-lang',
  'html-lang-valid', 'html-xml-lang-mismatch', 'http-status-code', 'identical-links-same-purpose', 'image-alt',
  'image-aspect-ratio', 'image-delivery-insight', 'image-redundant-alt', 'image-size-responsive',
  'inp-breakdown-insight', 'input-button-name', 'input-image-alt', 'inspector-issues', 'interaction-to-next-paint',
  'interactive-element-affordance', 'is-crawlable', 'is-on-https', 'js-libraries', 'label',
  'label-content-name-mismatch', 'landmark-one-main', 'largest-contentful-paint', 'layout-shifts',
  'lcp-breakdown-insight', 'lcp-discovery-insight', 'legacy-javascript-insight', 'link-in-text-block', 'link-name',
  'link-text', 'list', 'listitem', 'logical-tab-order', 'long-tasks', 'mainthread-work-breakdown', 'managed-focus',
  'max-potential-first-input-delay', 'meta-description', 'meta-refresh', 'meta-viewport', 'modern-http-insight',
  'network-dependency-tree-insight', 'non-composited-animations', 'notification-on-start', 'object-alt',
  'offscreen-content-hidden', 'origin-isolation', 'paste-preventing-inputs', 'presentation-role-conflict',
  'redirects', 'redirects-http', 'render-blocking-insight', 'robots-txt', 'select-name', 'server-response-time',
  'skip-link', 'speed-index', 'structured-data', 'svg-img-alt', 'tabindex', 'table-duplicate-name',
  'table-fake-caption', 'target-size', 'td-has-header', 'td-headers-attr', 'th-has-data-cells',
  'third-parties-insight', 'third-party-cookies', 'time-to-interactive', 'total-blocking-time', 'total-byte-weight',
  'trusted-types-xss', 'unminified-css', 'unminified-javascript', 'unsized-images', 'unused-css-rules',
  'unused-javascript', 'use-landmarks', 'user-timings', 'valid-lang', 'valid-source-maps', 'video-caption',
  'viewport-insight', 'visual-order-follows-dom',
])

/** The two checks whose page is named for what the metric is called, not for Lighthouse's id. */
const PAGE_OF: Record<string, string> = {
  interactive: 'time-to-interactive',
  'max-potential-fid': 'max-potential-first-input-delay',
}

/** The docs page that explains a check, or null when it has none. */
export function auditDocsUrl(auditId: string): string | null {
  const page = PAGE_OF[auditId] ?? auditId
  return AUDIT_DOCS_PAGES.has(page) ? `${AUDIT_DOCS_BASE}/${page}` : null
}
