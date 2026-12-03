import apiRequest from './client'
import { sitePath, type SiteRef } from '@/lib/scope/site-ref'

// The Bots widget's read (the beta bots-widget): what the bot filter kept out of a site's numbers over the dashboard's
// range. pulse-backend's GET /sites/:id/bot-filter/range; on a share link and the demo, the same path on the public
// surface, answered only while the site's team has the beta.

/** What was kept out over a span, in its three counts. */
export interface BotFilterRangeTotals {
  /** Page views turned away as they arrived: never stored, part of no visit. */
  page_views: number
  /** Visits filtered once they were over. */
  visits: number
  /** The page views of those visits. */
  visit_page_views: number
}

/** One reason: the bot filter's own rule name (a published contract), `manual` or `earlier`. */
export interface BotFilterRangeRule extends BotFilterRangeTotals {
  rule: string
}

/** One site-local day (YYYY-MM-DD), or on a one-day range one hour (YYYY-MM-DDTHH). */
export interface BotFilterRangeBucket extends BotFilterRangeTotals {
  date: string
}

export interface BotFilterRange extends BotFilterRangeTotals {
  /** The range's first and last site-local days. */
  start: string
  end: string
  rules: BotFilterRangeRule[]
  interval: 'day' | 'hour'
  /** Every step of the range, a step with nothing kept out included. */
  days: BotFilterRangeBucket[]
  /**
   * The same totals over the range just before. Null for "All time", and when the range before starts before the
   * turned-away page views are kept (90 days): the server compares only two periods counted the same way.
   */
  previous: BotFilterRangeTotals | null
  /** The first day the turned-away page views count on (they are kept 90 days), when the range starts before it. */
  turned_away_since: string | null
}

/**
 * The range as the dashboard names it: its period token when it has one (the server resolves it in the site's time
 * zone, and a share link's read takes nothing else), its two days otherwise.
 */
export function getBotFilterRange(site: SiteRef, startDate: string, endDate: string, period?: string): Promise<BotFilterRange> {
  const params = new URLSearchParams()
  if (period) params.set('period', period)
  else {
    params.set('start_date', startDate)
    params.set('end_date', endDate)
  }
  return apiRequest<BotFilterRange>(sitePath(site, `/bot-filter/range?${params.toString()}`))
}
