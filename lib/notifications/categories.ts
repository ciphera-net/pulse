/** The registry's category ids (immutable there; only display names move). */
export type Category = 'billing' | 'uptime' | 'security' | 'account' | 'site' | 'team' | 'system' | 'lifecycle' | 'summary' | 'summary_monthly' | 'summary_yearly' | 'summary_daily'

/**
 * Category ORDER and fallback vocabulary, for Account → Notifications: the
 * last reader since the in-app inbox went on 20-10-2026.
 *
 * 🔴 THE REGISTRY IS THE VOCABULARY (round-3 ruling R3-3: one vocabulary, from
 * the registry; short forms DERIVE from the registry name, never a second
 * list). The wire carries `display_name` on both `category_counts` and the
 * preferences document — render THAT. The labels below exist only as the
 * loading/fallback text before a wire answer exists, and they are transcribed
 * from the registry seed (verified live 31-08-2026), not invented here: the
 * old list ("Site events", "Team activity", "Platform announcements") was the
 * 3-of-6 drift the ruling killed.
 *
 * This list also fixes the FAMILY ORDER the settings render: billing,
 * security, account, uptime, site, team, system, lifecycle, summary.
 *
 * `account` (13-11-2026): the inactive-team emails (Terms 14.3: two warnings and
 * the confirmation), not suppressible in Iris, so it reads Always on. It sits
 * after Security so the three Always on rows come first (options round, A).
 */
export interface NotificationCategory {
  id: Category
  /** Fallback only — prefer the wire's display_name. */
  label: string
  critical: boolean
}

export const NOTIFICATION_CATEGORIES: NotificationCategory[] = [
  { id: 'billing', label: 'Billing', critical: true },
  { id: 'security', label: 'Security', critical: true },
  { id: 'account', label: 'Account', critical: true },
  // Renamed "Monitoring" by iris migration 027 (14-09-2026): the category
  // now also carries the install watchers. The id stays `uptime` forever —
  // category_id is immutable in the registry; only the label moved.
  { id: 'uptime', label: 'Monitoring', critical: false },
  { id: 'site', label: 'Site activity', critical: false },
  { id: 'team', label: 'Team', critical: false },
  { id: 'system', label: 'System', critical: false },
  // lifecycle joined with iris migration 026 (the D7 nudge). It goes LAST so
  // adding it reorders nothing above it. 🔴 This list is the ORDER
  // MyPreferencesTab renders the wire's categories in, so a category missing
  // from it is invisible in settings and cannot be switched there, however
  // correctly the wire reports it.
  { id: 'lifecycle', label: 'Getting started', critical: false },
  // summary joined with iris migration 045 (05-11-2026): the Monday weekly summary, in its own category and
  // opt-out class so switching it off silences nothing else. Last, for the same reason as lifecycle. Its row
  // shows for every team since 09-11-2026, when the weekly summary left beta.
  { id: 'summary', label: 'Weekly summary', critical: false },
  // summary_monthly joined with iris migration 052 (09-11-2026): the email on the 1st with each site's last month, in its
  // own category so a person keeps one summary and drops the other. Its row shows for every team since 16-11-2026, when the monthly summary left beta.
  { id: 'summary_monthly', label: 'Monthly summary', critical: false },
  // summary_yearly joined with iris migration 059 (27-11-2026): the email on 1 January with each site's last year, in
  // its own category so a person keeps any summary and drops another. Its row shows while the yearly-summary beta is on.
  { id: 'summary_yearly', label: 'Yearly summary', critical: false },
  // summary_daily joined with iris migration 061 (29-11-2026): the email each morning with each site's day before, the
  // first Pulse group that starts OFF (Iris's default delivery is in-app only, so nobody gets it until they switch it
  // on here). Its own category, last as the others were. Its row shows while the daily-summary beta is on.
  { id: 'summary_daily', label: 'Daily summary', critical: false },
]
