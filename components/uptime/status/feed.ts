// The status page's feed (beta uptime-module, phase 6; the page's Subscribe): an RSS 2.0 document of what the page says
// happened, newest first: outages going on, planned work going on or coming, then the history the page shows (its past
// incidents and done planned work). Every line is the page's own words. Pure: the route (app/status/[name]/feed.xml)
// serves what this returns.
import { entryLine, whenWords, zoneName, dateLabel, type PublicStatusModel } from './model'
import { formatSiteTime } from '@/lib/utils/siteTime'

interface FeedItem { guid: string; title: string; description: string; at: number }

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
const sentence = (...parts: (string | undefined)[]) => parts.filter((p): p is string => !!p).map((p) => (/[.!?]$/.test(p) ? p : `${p}.`)).join(' ')

/** The feed's items, newest first. */
export function feedItems(m: PublicStatusModel): FeedItem[] {
  const zone = zoneName(m.tz, m.now)
  const items: FeedItem[] = [
    ...m.ongoing.map((o) => ({
      guid: `outage-${o.key}`, title: o.title, at: o.at,
      description: sentence(`Since ${dateLabel(o.at, m.tz)}, ${formatSiteTime(new Date(o.at), m.tz)} ${zone}`, o.cause),
    })),
    ...m.notices.map((n) => {
      const o = (n.work.now ?? n.work.next)!
      return {
        guid: `work-${n.work.id}-${o.start}`, at: Date.parse(o.start),
        title: `${n.going ? 'Maintenance in progress' : 'Planned maintenance'}: ${n.work.name}`,
        description: sentence(whenWords(n, m.now, m.tz), n.work.notice_text || undefined),
      }
    }),
    ...m.history.map((e) => ({
      guid: e.kind === 'down' ? `outage-${e.key}` : `work-${e.key}`, title: e.title, at: e.at,
      description: sentence(entryLine(e, m.tz), e.cause),
    })),
  ]
  return items.sort((a, b) => b.at - a.at)
}

/** The feed as an RSS 2.0 document; `pageUrl` is the page's address, which the feed and each item link to. */
export function statusFeed(m: PublicStatusModel, pageUrl: string): string {
  const items = feedItems(m).map((i) => [
    '<item>',
    `<title>${escape(i.title)}</title>`,
    `<link>${escape(pageUrl)}</link>`,
    `<guid isPermaLink="false">${escape(i.guid)}</guid>`,
    `<pubDate>${new Date(i.at).toUTCString()}</pubDate>`,
    `<description>${escape(i.description)}</description>`,
    '</item>',
  ].join(''))
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0"><channel>',
    `<title>${escape(`${m.site.name} status`)}</title>`,
    `<link>${escape(pageUrl)}</link>`,
    `<description>${escape(`Incidents and planned maintenance on ${m.site.name}.`)}</description>`,
    '<language>en</language>',
    `<lastBuildDate>${new Date(m.now).toUTCString()}</lastBuildDate>`,
    ...items,
    '</channel></rss>',
  ].join('')
}
