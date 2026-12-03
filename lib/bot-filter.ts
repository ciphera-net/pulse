import type { BotFilterRuleCount, BotFilterSummary, BotFilterWindow } from '@/lib/api/quarantine'
import type { BotFilterRangeRule, BotFilterRangeTotals } from '@/lib/api/botFilterRange'

/**
 * What Settings → General says about each row of the bot filter's counts (Cerberus v2): its name and what it
 * checked, in the options round's words (26-11-2026). docs.ciphera.net/pulse/bot-filtering says the same at length,
 * and Analyst's get_excluded_traffic names the rows from that page.
 *
 * A row's key is the bot filter's own rule name, a published contract (pulse-backend internal/botfilter/rule.go),
 * plus `manual` (visits Ciphera held by hand) and `earlier` (the filter Pulse used before). A key the dashboard does
 * not know yet is a newer server's rule: it is drawn as "Other checks", so the rows still add up to the totals.
 */
export const BOT_FILTER_ROWS: Record<string, { label: string; caption: string }> = {
  known_bot: { label: 'Known bot', caption: 'Its browser is on a public list of crawlers, or its referrer is a spam domain.' },
  automation: { label: 'Automation', caption: 'Its browser said it was automated.' },
  datacenter: {
    label: 'Hosting network',
    caption: 'It came from a cloud or hosting network. Visitors on iCloud Private Relay, Tor or a known VPN service still count.',
  },
  impossible_device: { label: 'Impossible device', caption: 'It reported something no real browser does.' },
  repeated_fingerprint: {
    label: 'Repeated fingerprint',
    caption: 'On one day, 20 or more visits had exactly the same browser setup, and almost none of them did anything.',
  },
  no_sign_of_life: { label: 'No sign of life', caption: 'A computer opened one page and did nothing on it.' },
  clock_mismatch: { label: 'Clock mismatch', caption: "Its clock did not match the visitor's country." },
  no_input_navigation: { label: 'No input', caption: 'A computer reached a second page without a click, a key or a touch.' },
  square_window_foreign_clock: {
    label: 'Square window, foreign clock',
    caption: "A computer had a nearly square window and a clock set to another country's time zone.",
  },
  tall_window_no_input: {
    label: 'Tall window, no input',
    caption: 'A computer had a very tall window and no click, key or touch on any page.',
  },
  manual: { label: 'Checked by hand', caption: 'Ciphera checked these visits by hand and left them out.' },
  earlier: { label: 'Earlier checks', caption: 'The filter left these out before it used the rules above.' },
}

/** The label for a row key the dashboard does not know (a newer server's rule). */
export const OTHER_CHECKS = 'Other checks'

/** A count as the page prints it: "1,436". */
export const count = (n: number) => Math.round(n).toLocaleString('en-GB')

/** "1 page view", "259 page views". */
export function pageViews(n: number): string {
  return `${count(n)} page ${n === 1 ? 'view' : 'views'}`
}

/** "1 visit", "118 visits". */
export function visits(n: number): string {
  return `${count(n)} ${n === 1 ? 'visit' : 'visits'}`
}

/**
 * A row's counts as one line: "107 page views", "85 page views, 3 visits", "79 visits". A count of zero or null
 * (the rule never judges at that moment) is left out; a row with nothing to say is not drawn (rowsToShow).
 */
export function countText(r: BotFilterRuleCount): string {
  const parts: string[] = []
  if (r.page_views) parts.push(pageViews(r.page_views))
  if (r.visits) parts.push(visits(r.visits))
  return parts.join(', ')
}

/** The rows worth drawing for a window, in the server's order (the rules, then manual, then earlier). */
export function rowsToShow(w: BotFilterWindow | undefined): { key: string; label: string; caption?: string; count: string }[] {
  if (!w?.rules) return []
  return w.rules
    .filter((r) => (r.page_views ?? 0) > 0 || (r.visits ?? 0) > 0)
    .map((r) => {
      const words = BOT_FILTER_ROWS[r.rule]
      return { key: r.rule, label: words?.label ?? OTHER_CHECKS, caption: words?.caption, count: countText(r) }
    })
}

/**
 * The Bots widget's one unit: page views kept out, turned away as they arrived or part of a visit filtered after it
 * ended. Both are page views the dashboard does not count, so they add up and compare with its page views.
 */
export const keptOut = (t: BotFilterRangeTotals) => t.page_views + t.visit_page_views

/** One of the Bots widget's reasons: a row key, its words and the page views it kept out. */
export interface BotReason {
  key: string
  label: string
  caption?: string
  pageViews: number
}

/** The row key every rule the dashboard does not know shares (not a rule name: those are snake_case words). */
export const OTHER_REASON = '_other'

/**
 * The biggest reasons over a range, at most `max`, biggest first (ties in the server's order). A reason that kept
 * nothing out is left out, and the rules the dashboard does not know yet (a newer server's) are one "Other checks"
 * row, so no two rows carry the same name and the rows still add up.
 */
export function topReasons(rules: readonly BotFilterRangeRule[], max: number): BotReason[] {
  const rows = new Map<string, BotReason>()
  for (const r of rules) {
    const n = keptOut(r)
    if (n <= 0) continue
    const words = BOT_FILTER_ROWS[r.rule]
    const key = words ? r.rule : OTHER_REASON
    const row = rows.get(key) ?? { key, label: words?.label ?? OTHER_CHECKS, caption: words?.caption, pageViews: 0 }
    row.pageViews += n
    rows.set(key, row)
  }
  return [...rows.values()].sort((a, b) => b.pageViews - a.pageViews).slice(0, max)
}

/** One of the three windows the server answers, or undefined while loading or if it is missing. */
export function windowOf(s: BotFilterSummary | undefined, key: BotFilterWindow['window']): BotFilterWindow | undefined {
  return s?.windows.find((w) => w.window === key)
}
