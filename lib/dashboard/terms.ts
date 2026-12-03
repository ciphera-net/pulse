import type { MetricType } from '@/lib/dashboard/metrics'
import { IDENTITY_COPY } from '@/lib/visitors/identityWindow'
import { DOCS_ORIGIN } from '@/lib/docs'

// ---------------------------------------------------------------------------
// The copy registry behind every InfoTip (metric info layer).
//
// Two forms of every definition exist. The SHORT one lives here and goes in
// the panel: at most a couple of lines, carrying the one thing a reader would
// otherwise be wrong about. The FULL one lives in the Pulse documentation,
// which is where `Learn more →` goes — the docs pages already existed, so a
// second home for the same sentences would only rot.
//
// Two rules the lint enforces (lib/dashboard/__tests__/terms.test.ts):
//   * A glyph renders only from an entry here — no sentence, no glyph. The
//     component enforces it too (a nullish `definition` renders nothing).
//   * A term whose definition would only restate its own label gets NO entry.
//     A glyph that teaches nothing is worse than no glyph: it costs a click
//     and returns what the reader could already see.
// ---------------------------------------------------------------------------


export interface GlossaryTerm {
  /** Title shown at the top of the panel. */
  title: string
  /** The SHORT definition — panel copy, not documentation. */
  definition: string
  /** `page#anchor` in the Pulse docs; omitted while a term is unpublished. */
  docs?: string
}

/** The deck's six metrics — the rail, and the chart toolbar's active metric. */
export const METRIC_TERMS: Record<MetricType, GlossaryTerm> = {
  visitors: {
    title: 'Unique visitors',
    // One definition for every site and for share links: the per-site identity setting is
    // retired, so there is no per-site variant. It states the one rule (visitors over a range
    // add up each day's unique visitors) and names no date.
    definition: IDENTITY_COPY.metricDefinition,
    docs: 'dashboard#unique-visitors',
  },
  pageviews: {
    title: 'Total pageviews',
    definition:
      'Every page a visitor saw in the range, bots and excluded traffic removed. A reload counts again, unless it comes within 5 seconds of the page loading. In a single-page app each change of path counts, but a link that only changes the query string or the # fragment does not. That is state on the same page. A page that loads in a background tab counts when it is first shown.',
    docs: 'dashboard#total-pageviews',
  },
  pages_per_visit: {
    title: 'Pages / visit',
    definition:
      'Pageviews divided by visits — how many pages someone reads before they stop. A returning reader adds a second visit rather than deepening the first.',
    docs: 'dashboard#pages-per-visit',
  },
  bounce_rate: {
    title: 'Bounce rate',
    definition:
      'Share of visits with exactly one pageview. A reload more than five seconds later counts as a second pageview, so it ends the bounce. A visit ends after 30 minutes of inactivity. Deltas are percentage points.',
    docs: 'dashboard#bounce-rate',
  },
  avg_duration: {
    title: 'Visit duration',
    definition:
      'Average length of a visit — the time its pages were visible and in use. The clock pauses while the tab is hidden and after two minutes without scrolling, clicking or typing, so a tab left open does not count. Unmeasured visits are excluded, not counted as zero. A visit ends after 30 minutes of inactivity.',
    docs: 'dashboard#visit-duration',
  },
}

/**
 * Everything else: dimension-card tabs, instrument metrics, and the
 * provenance caveats that say how a number was recorded. Keyed by a stable
 * TERM slug, so the glyph explains the card the reader is looking at rather
 * than the metric the rail happens to hold.
 *
 * 🔴 The slug is NOT the id a dimension card holds in state — Campaigns holds
 * `source`, ContentStats holds `top_pages`, ContentSignals holds `scroll`.
 * Handing a raw tab id straight to the registry resolves to nothing and the
 * gate then fails SILENT (no glyph, no error, no failing test). Every card
 * resolves through DIMENSION_TERM below.
 */
export const TERMS: Record<string, GlossaryTerm> = {
  // The Visitors surface. It says the SAME thing the metric glossary's `visitors` entry says,
  // at the surface where a reader is looking at individual rows and is most likely to assume
  // more permanence than there is: one sentence family, no per-site variant.
  visitor_identity: {
    title: 'Visitor identity',
    definition: IDENTITY_COPY.identityDefinition,
    docs: 'visitors#what-a-visitor-is-here',
  },
  availability: {
    title: 'Availability',
    definition:
      "The share of checks that found your site up, out of the checks that found it up or down, across the range. A check that could not see your site (a bot check, or a refusal such as a 403 or a 429) counts neither way, and a slow answer counts as up. An outage counts once three checks in a row confirm it. Days are your site's calendar days.",
    docs: 'uptime#availability',
  },
  response_time: {
    title: 'Response time',
    definition:
      "Average response time across the checks that reached your site, failed ones included. The answer to a bot check is left out, since the firewall sends it. Exact p50 and p95 come from raw checks (kept 90 days) on ranges up to 8 days. Longer ranges use the stored daily average, labelled 'avg'.",
    docs: 'uptime#response-time',
  },
  checks: {
    title: 'Checks',
    definition:
      'Every uptime check run in the range.',
    docs: 'uptime#checks',
  },
  incidents: {
    title: 'Incidents',
    definition:
      'Confirmed outages, and the stretches Pulse could not check your site, kept as a lasting record. Raw checks are deleted after 90 days and incidents stay.',
    docs: 'uptime#incidents',
  },
  recent_checks: {
    title: 'Recent checks',
    definition:
      'The newest checks for this monitor, whatever range is selected: when each ran, the status code it saw and how long it took. The dot shows the confirmed status, so a blip inside the grace window still reads as up.',
    docs: 'uptime#checks',
  },
  site_timezone: {
    title: 'Site timezone',
    definition:
      'Days here are your site’s calendar days. Days before the labelled date were bucketed on the old UTC calendar and their raw checks no longer fully survive, so they can’t be re-cut.',
    docs: 'uptime#site-timezone',
  },

  // ── dashboard ──
  browsers: {
    title: 'Browsers',
    definition:
      'Parsed from the user agent at ingestion. Hidden when device-info collection is off; unrecognised browsers are dropped rather than bucketed as "Unknown".',
    docs: 'dashboard#browsers',
  },
  channels: {
    title: 'Channels',
    definition:
      'Assigned server-side from utm_medium first, then the referrer\'s domain. An unrecognised referrer files as Referral; anything matching neither shows as Unknown — the classifier does not guess.',
    docs: 'dashboard#channels',
  },
  cities: {
    title: 'Cities',
    definition:
      'The finest geography resolved — same GeoIP lookup and same two gates as Regions: collection off, or detail capped at country level.',
    docs: 'dashboard#cities',
  },
  countries: {
    title: 'Countries',
    definition:
      'Resolved from the request IP at ingestion, which is then wiped. T1, A1, A2, O1, EU and AP are not countries — an anonymising network, a satellite provider, a broad region or an unplaceable IP.',
    docs: 'dashboard#countries',
  },
  devices: {
    title: 'Devices',
    definition:
      'Taken from the user agent; when it says nothing, screen width decides — so a narrow desktop window counts as mobile.',
    docs: 'dashboard#devices',
  },
  entries: {
    title: 'Entries',
    definition:
      'Each session\'s first pageview inside the range — the landing page. A session that began earlier shows its first page in the window instead.',
    docs: 'dashboard#entries',
  },
  events: {
    title: 'Events',
    definition:
      'A visitor who sends the same event six times counts as 1 in visitors and 6 in events. Conversion is the share of all visitors in the range who sent it. Press an event to see the values of its properties.',
    docs: 'dashboard#events',
  },
  exits: {
    title: 'Exits',
    definition:
      'Each session\'s last pageview inside the range — for a session still running at the range end, the last page in the window, not its final page.',
    docs: 'dashboard#exits',
  },
  languages: {
    title: 'Languages',
    definition:
      'Self-reported by the browser in Accept-Language, not derived from the IP — a browser setting, not a location. Gated by the audience-data setting, not the geo one.',
    docs: 'dashboard#languages',
  },
  map: {
    title: 'Map',
    definition:
      'The Countries rows drawn rather than listed — the identical query, non-country codes included. Not a second measurement, so it cannot disagree with the Countries tab.',
    docs: 'dashboard#map',
  },
  os: {
    title: 'OS',
    definition:
      'Parsed from the user agent at ingestion. Unrecognised values are dropped, and the site setting that governs Browsers turns this off too.',
    docs: 'dashboard#os',
  },
  pages: {
    title: 'Pages',
    definition:
      'Pageviews count page loads, so a reload more than five seconds later adds one. A reload adds no visitor, and neither does a return trip on the same day; a reader who returns on another day counts again. Visitors over a range add up each day’s unique visitors. Bounce and duration stay session-scoped: they describe a visit, not a visitor.',
    docs: 'dashboard#pages',
  },
  // The Journeys flow and the Pages page's own columns (the list, 17-11-2026). Each links to its section of the docs
  // since 24-11-2026 (the sections shipped with the release, docs#115); a term without a section carries no link
  // rather than one that 404s.
  journeys_flow: {
    title: 'Journeys',
    definition:
      'Each column is one step of a visitor\'s day on the site: the page they started on, then their second page, and so on. A count sits beside every page, and the rest of a step is grouped as Other pages. Left the site counts the visitors who went no further. Press a page or a line between two pages to follow its journeys, and press Other pages to see the pages it holds.',
    docs: 'user-journeys#journeys-flow',
  },
  pages_list: {
    title: 'Pages',
    definition:
      'Change is a row\'s views against the period before. Bounce is the share of visits that started on a page and saw no other page. Exit rate is the share of a page\'s views that ended a visit. Time on page is the average time a page was on screen and in use. Scroll is how far down a page its visitors got, on average.',
    docs: 'pages#pages-list',
  },
  peak_hours: {
    title: 'Peak hours',
    definition:
      'Bucketed by the site\'s own wall clock, not the viewer\'s, so everyone sees the same grid. Hours with no measured value contribute no weight to averages.',
    docs: 'dashboard#peak-hours',
  },
  outbound_links: {
    title: 'Outbound links',
    definition:
      'Each destination link on its own row, with the path after the host. A row opens the link. Counts are clicks, not people.',
  },
  referrers: {
    title: 'Referrers',
    definition:
      '"Direct" and "Shared Link" both mean no referrer was captured — a typed URL, a bookmark, an app that strips it. The entry referrer sticks for 30 minutes.',
    docs: 'dashboard#referrers',
  },
  regions: {
    title: 'Regions',
    definition:
      'State or province, from the same GeoIP lookup as Countries. Hidden when geographic collection is off, or when the site caps geo detail at country level.',
    docs: 'dashboard#regions',
  },
  screens: {
    title: 'Screens',
    definition:
      'Reported by the browser. It has its own site setting — turning off browser/OS/device collection does not turn this off.',
    docs: 'dashboard#screens',
  },
  scroll_depth: {
    title: 'Scroll depth',
    definition:
      'Cumulative and per visit, not per page: 80% counts in the 25, 50 and 75 rows. Visits with no scroll reading are excluded, not counted as 0%.',
    docs: 'dashboard#scroll-depth',
  },
  timezones: {
    title: 'Timezones',
    definition:
      'Self-reported by the device, like Languages — not derived from the IP. The flag is a best-effort guess, blank for zones outside a fixed list.',
    docs: 'dashboard#timezones',
  },

  // ── import ──
  // PULSE-118 (M11-i). No `docs` until M14 publishes the import pages: an
  // unpublished term carries no link rather than one that 404s.
  imported_history: {
    title: 'Imported history',
    definition:
      "Days before Pulse measured this site came from the tool you used before. Visitors, visits and pageviews merge into your numbers; bounce rate and visit duration stay Pulse's own.",
  },

  // ── campaigns ──
  utm_campaign: {
    title: 'Campaign (UTM)',
    definition:
      'The campaign name a link was tagged with, grouping every source and medium that carried it. Ranked and weighted like Source (UTM).',
    docs: 'campaigns#utm-campaign',
  },
  utm_content: {
    title: 'Content (UTM)',
    definition:
      'Conventionally tells apart two links or ad variants that share the same source, medium and campaign. Ranked and weighted like Source (UTM).',
    docs: 'campaigns#utm-content',
  },
  utm_medium: {
    title: 'Medium (UTM)',
    definition:
      'The same field the Channels classifier reads first, sorting traffic into Paid Search, Paid Social, Email or SMS. Ranked and weighted like Source (UTM).',
    docs: 'campaigns#utm-medium',
  },
  utm_source: {
    title: 'Source (UTM)',
    definition:
      'Only pageviews carrying a utm_source appear here — or on any other Campaigns tab. Untagged traffic never does. Bounce rate and duration are visitors-weighted means.',
    docs: 'campaigns#utm-source',
  },
  utm_term: {
    title: 'Term (UTM)',
    definition:
      'Conventionally the paid-search keyword a link was tagged with. Ranked and weighted like Source (UTM).',
    docs: 'campaigns#utm-term',
  },

  // ── search-console ──
  bing_clicks_impressions_ctr: {
    title: "Bing's figures",
    definition:
      'Bing shares clicks and impressions for the whole site, day by day. It shares no position, and its figures for each search come without dates, so Pulse does not show them.',
    docs: 'search-console#bing-metrics',
  },
  bing_timezone_days: {
    title: "Bing's days",
    definition:
      "Bing counts each day in its own time zone (Pacific time), so one of its days can differ from one of Google's by up to a day.",
    docs: 'search-console#bing-day-timezone',
  },
  search_avg_ctr: {
    title: 'Click rate (Search)',
    definition:
      "Pulse divides the period's clicks by its impressions, so a busy day counts for more than a quiet one.",
    docs: 'search-console#search-avg-ctr',
  },
  search_avg_position: {
    title: 'Position (Search)',
    definition:
      "Where the site appeared in Google's results on average, weighted by impressions. Lower is better, so the chart puts the best position at the top. Days from before Pulse had Google's daily totals show no position.",
    docs: 'search-console#search-avg-position',
  },
  search_clicks: {
    title: 'Clicks (Search)',
    definition:
      "Clicks from Google's results to the site. The figures at the top come from Google's daily totals. The lists come from a report that leaves out rare searches, so they add up to less.",
    docs: 'search-console#search-clicks',
  },
  search_data_source_gate: {
    title: 'Why the lists add up to less',
    definition:
      "Google leaves rare searches out of any report broken down by search, to protect privacy. The figures, the chart and the Days list use Google's daily totals, which count them. The other lists cannot, so they add up to less.",
    docs: 'search-console#search-data-source-gate',
  },
  search_days_view: {
    title: 'Days',
    definition:
      "The list shows each day's clicks, impressions, click rate and position, newest first, as Search Console's own list of dates does.",
    docs: 'search-console#search-days-view',
  },
  search_granularity_rollup: {
    title: 'Weeks and months',
    definition:
      "A week or a month adds up its days' clicks and impressions. Its click rate comes from those totals and its position is weighted by impressions. A week where no day has a position shows none.",
    docs: 'search-console#search-granularity-rollup',
  },
  search_impressions: {
    title: 'Impressions (Search)',
    definition:
      "How often the site appeared in Google's results. The figures at the top come from Google's daily totals and the lists from a report that leaves out rare searches, so the lists add up to less.",
    docs: 'search-console#search-impressions',
  },
  search_new_queries_chip: {
    title: 'New queries',
    definition:
      "Queries that showed the site in Google's results this period and not in the period before, which has the same length. The count covers all of them, and the list shows the 100 most searched.",
    docs: 'search-console#search-new-queries',
  },
  search_opportunities: {
    title: 'Opportunities',
    definition:
      'Queries where the site ranks between 4 and 20, just off the top of the first page, with at least 10 impressions. Potential estimates the clicks a query could bring at 8.5% of its impressions; it is not a figure from Google.',
    docs: 'search-console#search-opportunities',
  },
  search_query_trend: {
    title: 'Position over time',
    definition:
      "The chart draws this query's average position each day, with a better position standing higher. With fewer than two days of data, it says so instead of drawing a flat line.",
    docs: 'search-console#search-query-trend',
  },
  search_row_tables: {
    title: 'The lists',
    definition:
      "The lists come from Google's report by search and page, which leaves out rare searches. A sorted list orders the 200 rows with the most clicks, and it says so when the period has more.",
    docs: 'search-console#search-row-tables',
  },

  // ── cdn ──
  cdn_backfill_caps: {
    title: 'How far CDN history goes back',
    definition:
      'Two upstream limits — 40 days per request, and no start date older than a year — bound backfilled history at 364 days regardless of connection age.',
    docs: 'cdn#cdn-backfill-caps',
  },
  cdn_bandwidth_total: {
    title: 'Total bandwidth (CDN)',
    definition:
      'All bytes served over the range, cache and origin together. Not a rail of its own — it is the denominator behind "X% of all bandwidth".',
    docs: 'cdn#cdn-total-bandwidth',
  },
  cdn_cache_hit_rate: {
    title: 'Cache hit rate',
    definition:
      'Counted in requests, not bytes. A window with zero requests has no hit rate and shows an em dash, never 0%. The change is in percentage points.',
    docs: 'cdn#cdn-cache-hit-rate',
  },
  cdn_errors: {
    title: 'Errors (4xx/5xx)',
    definition:
      'The upstream chart zero-fills the error series unless errors are explicitly requested, and until 14-08-2026 they were not — so counts written before then were fabricated zeros. A full re-sync rewrote the last 364 days with real counts; anything older still reads zero and proves nothing. 3xx are redirects, not errors.',
    docs: 'cdn#cdn-errors',
  },
  cdn_live_card: {
    title: 'Last 24 hours (live card)',
    definition:
      'Covers the trailing 24 complete UTC hours and ignores the date range above it. The hour in progress is excluded from totals and not plotted.',
    docs: 'cdn#cdn-live-card',
  },
  cdn_origin_latency: {
    title: 'Origin latency',
    definition:
      'Averaged only over days that pulled from the origin. A day with no pull shows an em dash — the CDN reports 0, and 0ms was never measured.',
    docs: 'cdn#cdn-origin-latency',
  },
  cdn_origin_traffic: {
    title: 'Origin traffic',
    definition:
      'Bytes the cache did not absorb — total bandwidth minus cached. The delta is inverted here: a decrease is shown as an improvement.',
    docs: 'cdn#cdn-origin-traffic',
  },
  cdn_served_from_cache: {
    title: 'Served from cache',
    definition:
      'Bytes the cache served without reaching your origin. The delta compares against the immediately preceding window of the same length.',
    docs: 'cdn#cdn-served-from-cache',
  },
  cdn_served_from_regions: {
    title: 'Served from (edge regions)',
    definition:
      'Bandwidth by edge location over the selected range — where bytes were served from, not where visitors are, and not a per-day series.',
    docs: 'cdn#cdn-served-from-regions',
  },
  cdn_status_band: {
    title: 'Response status composition',
    definition:
      'Share of 2xx/3xx/4xx/5xx responses over the loaded range, drawn from the same daily rows as the strips above. 3xx counts as redirects, not errors.',
    docs: 'cdn#cdn-status-composition',
  },
  cdn_utc_days: {
    title: 'CDN days are UTC days',
    definition:
      'Follows the CDN\'s own UTC calendar days, not the site-local day the rest of Pulse reports. Every date and preset here is anchored to UTC.',
    docs: 'cdn#cdn-utc-days',
  },
  cdn_zero_fill_absence: {
    title: 'Zero-fill means absence',
    definition:
      'The CDN returns a value for every bucket asked about, so an all-zero day is indistinguishable from a day the zone did not exist — Pulse refuses to store one. Days with no row leave a gap and render a dash, never a zero.',
    docs: 'cdn#cdn-zero-fill',
  },

  // ── pagespeed ──
  accessibility_score: {
    title: 'Accessibility score',
    definition:
      'Automated checks only — contrast, labels, ARIA. What Lighthouse cannot verify is listed separately, so 100 does not mean the page is accessible.',
    docs: 'pagespeed#accessibility-score',
  },
  best_practices_score: {
    title: 'Best Practices score',
    definition:
      'Browser and web-platform hygiene: HTTPS, console errors, deprecated APIs, security headers. It says nothing about load speed.',
    docs: 'pagespeed#best-practices-score',
  },
  check_error_status: {
    title: 'A failed check',
    definition:
      'Stored as its own row with the cause; the last good numbers stay visible under a "check failed" line. Missing values show an em dash, never zero.',
    docs: 'pagespeed#failed-check',
  },
  check_imagery_retention: {
    title: 'Screenshot and filmstrip retention',
    definition:
      'Kept only on the newest successful check per site and device. An older check with numbers but no picture is the retention rule, not a loading failure.',
    docs: 'pagespeed#imagery-retention',
  },
  check_provenance: {
    title: 'Where a check comes from',
    definition:
      'Pulse runs each check on its own Lighthouse runner, separate from Google\'s PageSpeed Insights. The Lighthouse version is pinned, and every check records the version it ran on.',
    docs: 'pagespeed#check-provenance',
  },
  median_of_three: {
    title: 'Median of 3',
    definition:
      'Up to three full runs; the one with the median performance score is kept whole — with two, the lower. A metric-by-metric median would describe a page load that never happened.',
    docs: 'pagespeed#median-of-3',
  },
  metric_cls: {
    title: 'Cumulative Layout Shift (CLS)',
    definition:
      'How much visible content moved unexpectedly during load, on a unitless scale from 0 up — not a time. Under 0.100 is good.',
    docs: 'pagespeed#cls',
  },
  metric_fcp: {
    title: 'First Contentful Paint (FCP)',
    definition:
      'Time until the first text or image appeared on screen. Under 1.8s is good.',
    docs: 'pagespeed#fcp',
  },
  metric_lcp: {
    title: 'Largest Contentful Paint (LCP)',
    definition:
      'Time until the largest visible element finished rendering. Under 2.5s is good.',
    docs: 'pagespeed#lcp',
  },
  metric_speed_index: {
    title: 'Speed Index',
    definition:
      'How quickly the visible page filled in, measured across the whole load rather than one element\'s timestamp. Under 3.4s is good.',
    docs: 'pagespeed#speed-index',
  },
  metric_tbt: {
    title: 'Total Blocking Time (TBT)',
    definition:
      'How long the main thread was blocked, counting only the time past 50ms in each long task, between First Contentful Paint and the page becoming interactive. Under 200ms is good.',
    docs: 'pagespeed#tbt',
  },
  metric_tti: {
    title: 'Time to Interactive (TTI)',
    definition:
      'Time until the page could reliably respond to input. Under 3.8s is good. It carries no weight in the Performance score — it is shown for diagnosis, so a poor TTI beside a green gauge is not a contradiction.',
    docs: 'pagespeed#tti',
  },
  performance_score: {
    title: 'Performance score',
    definition:
      'Lighthouse\'s 0–100 performance-category score, measured by Pulse\'s own Lighthouse runner rather than Google PageSpeed Insights, which it replaced on 14-08-2026.',
    docs: 'pagespeed#performance-score',
  },
  seo_score: {
    title: 'SEO score',
    definition:
      'On-page crawlability checks: meta tags, crawler directives, link text, canonical and hreflang. It measures whether a crawler can read the page, not how it ranks.',
    docs: 'pagespeed#seo-score',
  },
  trend_provenance_boundary: {
    title: 'Provenance boundary (score trend)',
    definition:
      'The dashed line marks the switch to Pulse\'s own runner: one PageSpeed Insights run left, a median of three right. A step across it is a change of instrument.',
    docs: 'pagespeed#trend-provenance-boundary',
  },
  trend_trailing_median: {
    title: 'Trend line (7-check trailing median)',
    definition:
      'The line is a trailing median over the last 7 scored checks, not the raw score; with an even count it takes the lower of the two middle values. The dots are the individual checks.',
    docs: 'pagespeed#trend-trailing-median',
  },

  // ── funnels ──
  funnel_exit_pages: {
    title: 'Exit pages (funnels)',
    definition:
      'The pages visitors opened within an hour of dropping off this step, top ten by volume. The final step has no drop-off, so it shows none.',
    docs: 'funnels#funnel-exit-pages',
  },
  funnel_provenance: {
    title: 'How funnel numbers are made',
    definition:
      "Computed from raw events on every request with bot and fraud verdicts applied — those can be revised retroactively, so past numbers can change. Every step must complete within one session, which resets at your site's midnight; days are cut in the site's timezone.",
    docs: 'funnels#funnel-provenance',
  },
  funnel_step_definition: {
    title: 'Funnel step',
    definition:
      'Either a page — matched exactly, by substring, or by regex on the path — or an event matched by name, optionally narrowed by property filters.',
    docs: 'funnels#funnel-step',
  },
}

/** The documentation URL for a term, or undefined while it is unpublished. */
export function docsHref(term: GlossaryTerm): string | undefined {
  return term.docs ? `${DOCS_ORIGIN}/${term.docs}` : undefined
}

/**
 * A dimension card's TAB ID → its registry key.
 *
 * The two strings are not the same and never were: a card holds `source` /
 * `top_pages` / `scroll` in state while the registry is keyed by the term
 * (`utm_source` / `pages` / `scroll_depth`). Passing the raw tab id renders
 * NOTHING — the registry gate fails safe and therefore fails silent — which
 * is exactly how Campaigns and Content shipped with zero glyphs while a lint
 * that scanned a list of INTENDED keys stayed green.
 *
 * Identity mappings are omitted; DimensionInfoTip falls back to the tab id, so
 * only the tabs whose id differs from their term appear here.
 */
export const DIMENSION_TERM: Record<string, string> = {
  // Campaigns — the card strips the `utm_` prefix for its tab ids.
  source: 'utm_source',
  medium: 'utm_medium',
  campaign: 'utm_campaign',
  term: 'utm_term',
  content: 'utm_content',
  // Content stats — tab ids are page-set names, terms are the dimensions.
  top_pages: 'pages',
  entry_pages: 'entries',
  exit_pages: 'exits',
  // Content signals.
  scroll: 'scroll_depth',
  // The Pages block's Outbound tab (15-11-2026) is the old Outbound card's Links list, so it says that list's
  // sentence. The card, with its Domains and From page views and their two terms, left on 16-11-2026.
  outbound: 'outbound_links',
}

/**
 * Uptime rail metrics → their registry key. Coverage here is ALL-OR-NONE: a
 * rail whose siblings carry no sentence would read as a bug, not as a gap.
 */
export const UPTIME_TERM: Record<string, string> = {
  availability: 'availability',
  response: 'response_time',
  checks: 'checks',
}
