/**
 * Every Pulse feature in beta (02-11-2026: each new feature ships behind an Unleash beta flag, on
 * for the Ciphera team and for every team that switched beta features on in Settings → Beta).
 * The Beta tab names them. A beta joins this list when it ships and leaves it when it goes to
 * everyone.
 *
 * `revalidates` lists the SWR keys (by their first element) of lists the server decides per team
 * from this flag: the Beta tab re-reads them after a switch, so the beta shows without a reload. A
 * beta whose screens read useFeature (lib/features.ts) needs none, because the switch writes /me.
 */
export interface Beta {
  /** The Unleash flag, exactly as pulse-backend names it. */
  flag: string
  /** The feature as a person knows it. */
  name: string
  revalidates: readonly string[]
}

export const BETAS: readonly Beta[] = [
  // The server lists GA4 among a site's import sources only while this flag is on for the team
  // (lib/import/useImportSources.ts).
  { flag: 'ga4-import', name: 'Google Analytics import', revalidates: ['importSources'] },
  // The Your Sites page's new cards, and a team with one site going straight to its dashboard (24-11-2026). Its
  // screens read useFeature, so no list needs re-reading.
  { flag: 'new-sites', name: 'The new Your Sites page', revalidates: [] },
  // The site dashboard as widgets a team arranges (24-11-2026). Its screens read useFeature, so no list needs
  // re-reading.
  { flag: 'dashboard-widgets', name: 'Arrange your dashboard', revalidates: [] },
  // Settings → General's "Kept out of your stats", by rule (26-11-2026): the server sends the rows by rule only while
  // this flag is on for the team, so the counts are read again after a switch.
  { flag: 'bot-filter-rules', name: 'Kept out of your stats, by rule', revalidates: ['botFilterSummary'] },
  // The email on 1 January with each site's last year (pulse-backend's yearly summary job, 27-11-2026). Its settings
  // row reads useFeature.
  { flag: 'yearly-summary', name: 'Yearly summary email', revalidates: [] },
  // The email each morning with each site's day before (pulse-backend's daily summary job, 29-11-2026). It starts off for
  // everyone; its settings row reads useFeature.
  { flag: 'daily-summary', name: 'Daily summary email', revalidates: [] },
  // The best-day and visitor-milestone emails (pulse-backend's site moments job, 29-11-2026): no screen of their own, so
  // nothing to re-read; the switch decides whether the team's sites are read for them.
  { flag: 'site-moments', name: 'Best day and milestone emails', revalidates: [] },
]
