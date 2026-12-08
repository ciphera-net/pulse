// * Words the growth reports and scheduled emails share (paid, plan D12), apart from ./parts, which the free sections
// * use too.
import { reportLinkOpen } from '@/components/settings/export/reportFields'
import type { Report } from '@/lib/api/reports'
import { siteDay } from '@/lib/reports/format'

/** The site's current year, so a date in it is written without the year ("28 Oct"). */
export function siteYear(timezone: string, now: Date): number {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: timezone, year: 'numeric' }).format(now))
}

/** A report's link as a state: "Link open until 28 Oct", "Link open", "Link closed". */
export function linkWords(report: Report, timezone: string, now: Date): string {
  if (!reportLinkOpen(report, now)) return 'Link closed'
  return report.expires_at ? `Link open until ${siteDay(report.expires_at, timezone, siteYear(timezone, now))}` : 'Link open'
}
