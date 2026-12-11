import type { Icon } from '@phosphor-icons/react'
import {
  BellRinging,
  Code,
  CreditCard,
  Database,
  GearSix,
  ShareNetwork,
  ShieldCheck,
  StarFour,
  Target,
  UserCircle,
  UsersThree,
} from '@phosphor-icons/react'
import { hasFeature, type Feature } from '@/lib/edition'

/**
 * Settings navigation: ONE list of ten pages, eleven for a team with Analyst (settings overhaul, rulings R1–R4 and
 * R41, 05/06-11-2026; Analyst's memories page 14-11-2026; record
 * Pulse/docs/plans/05-11-2026-settings-overhaul-plan.md). There are no Site / Team / Account scopes any more: the
 * five site pages name their site in the header (with a picker when the team has more than one), and the rest are
 * the team's and your own. Everyone gets the same list, whether they work alone or in a team.
 *
 * The ONE place the pages, their icons and their one-line descriptions live: the desktop rail, the mobile sheet and
 * the breadcrumb all read it. Kept dependency-free (icons and types only).
 *
 * Icon treatment is the consumer's job: `weight="regular"`, w-4 h-4, muted; the current row's icon inherits the
 * row's orange with the text. Descriptions are the rail's second line and fit two lines at its 224 px.
 */

export type SettingsPageKey =
  | 'general' | 'events' | 'analyst' | 'sharing' | 'privacy' | 'data'
  | 'team' | 'billing' | 'developers' | 'account' | 'notifications'

export interface SettingsPage {
  key: SettingsPageKey
  /** The feature the page belongs to, when only some editions have it (lib/edition): not listed without it. */
  feature?: Feature
  label: string
  /**
   * The page's route: today's route that carries most of its content. 🔴 Routes never change: emails already sent
   * link to billing, api-keys and notifications (Iris), and docs and bookmarks link to the rest.
   */
  href: string
  /** One line, under the label, in the rail and the mobile sheet. */
  description: string
  icon: Icon
  /** A site page: its header names the active site instead of "Settings". */
  site: boolean
  /** Listed only while this permission is held. A page opened by its address says why it is closed. */
  requires?: string
  /** Listed only while this beta flag is known to be on for the team (Analyst: barry), never while it loads. */
  flag?: string
  /**
   * Today's other routes this page takes in. Each shows this page's row as current, and redirects here once its
   * content has moved into the page.
   */
  absorbs: string[]
}

/** The Team page's line: what it holds in this edition (Cloud: "Your team's name, people, beta features and activity."). */
function teamLine(): string {
  const parts = ["Your team's name", 'people', ...(hasFeature('betas') ? ['beta features'] : []), ...(hasFeature('audit') ? ['activity'] : [])]
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}.`
}

/**
 * The services the Data page connects in this edition (its integrations): Search Console and Bing, and Bunny CDN, in
 * Cloud; none in the Community Edition, where all three are paid. The command palette lists Integrations only where
 * there is one.
 */
export const DATA_SERVICES: readonly string[] = [
  ...(hasFeature('search') ? ['Search Console', 'Bing'] : []),
  ...(hasFeature('cdn') ? ['Bunny CDN'] : []),
]

/**
 * The Data page's line: the services it connects in this edition, then imports and exports (Cloud: "Search Console,
 * Bing, Bunny CDN, imports and exports."; an edition with none of them: "Imports and exports.").
 */
function dataLine(): string {
  return DATA_SERVICES.length > 0 ? `${DATA_SERVICES.join(', ')}, imports and exports.` : 'Imports and exports.'
}

const ALL_SETTINGS_PAGES: SettingsPage[] = [
  { key: 'general', label: 'General', href: '/settings/site/general', description: "Your site's name, timezone and tracking script.", icon: GearSix, site: true, requires: 'sites.edit', absorbs: ['/settings/site/monitoring', '/settings/site/bot-spam'] },
  // Events (R69, 17-11-2026): the page that gives an event its name. It was called Goals, a goal being exactly that:
  // an event with a name of its own. The stored record, its API and the `goals.manage` permission keep the old word.
  { key: 'events', label: 'Events', href: '/settings/site/events', description: 'Names for the events your site sends.', icon: Target, site: true, requires: 'goals.manage', absorbs: ['/settings/site/goals'] },
  // Analyst's memories (P1, picked 14-11-2026): everyone with Analyst reads and changes them, so no permission.
  { key: 'analyst', label: 'Analyst', href: '/settings/site/analyst', description: 'What Analyst remembers about this site.', icon: StarFour, site: true, absorbs: [], feature: 'analyst' },
  // Members read Sharing's two lists and download the PDFs, with no buttons that make or delete (R23).
  { key: 'sharing', label: 'Sharing', href: '/settings/site/visibility', description: hasFeature('reports') ? 'Your public dashboard, growth reports and scheduled emails.' : 'Your public dashboard.', icon: ShareNetwork, site: true, absorbs: [] },
  { key: 'privacy', label: 'Privacy', href: '/settings/site/privacy', description: 'Visitor views, how long data is kept, and text for your privacy policy.', icon: ShieldCheck, site: true, requires: 'sites.edit', absorbs: [] },
  // Members read an import's status here (R23, carried over in round 6); the services stay with owners and admins.
  { key: 'data', label: 'Data', href: '/settings/site/integrations', description: dataLine(), icon: Database, site: true, absorbs: ['/settings/site/import', '/settings/site/export'] },
  { key: 'team', label: 'Team', href: '/settings/organization/members', description: teamLine(), icon: UsersThree, site: false, absorbs: ['/settings/organization/general', '/settings/organization/roles', '/settings/organization/beta', '/settings/organization/audit'] },
  { key: 'billing', label: 'Billing', href: '/settings/organization/billing', description: 'Your plan, events, invoices and payment.', icon: CreditCard, site: false, requires: 'billing.view', absorbs: [], feature: 'billing' },
  { key: 'developers', label: 'Developers', href: '/settings/organization/api-keys', description: 'API keys and AI assistants that read your stats.', icon: Code, site: false, requires: 'integrations.manage', absorbs: ['/settings/organization/mcp'] },
  { key: 'account', label: 'Account', href: '/settings/account/profile', description: 'Your profile, sign-in and devices.', icon: UserCircle, site: false, absorbs: ['/settings/account/security', '/settings/account/devices'] },
  // Its own page since R41 ("move all email/notifications to a seperate tab"), on today's route.
  { key: 'notifications', label: 'Notifications', href: '/settings/account/notifications', description: 'Which emails you get.', icon: BellRinging, site: false, absorbs: [], feature: 'email' },
]

/** The settings pages of this edition: a page of a feature it does not have is not listed (lib/edition). */
export const SETTINGS_PAGES: SettingsPage[] = ALL_SETTINGS_PAGES.filter((page) => !page.feature || hasFeature(page.feature))

/**
 * The pages one person sees: each one's permission is held, and each flagged page's beta is on. An unknown permission
 * keeps its page listed, as the old registry did, so a permission lookup that fails never hides a page from somebody
 * who can use it; a flag that is not known to be on hides its page, which only exists while it is on.
 */
export function pagesVisibleTo(perm: Record<string, boolean>, flags: Record<string, boolean> = {}): SettingsPage[] {
  return SETTINGS_PAGES.filter((p) => (!p.requires || (perm[p.requires] ?? true)) && (!p.flag || flags[p.flag] === true))
}

/** The page a settings pathname shows: its own route, or a route it takes in. Undefined anywhere else. */
export function pageFor(pathname: string): SettingsPage | undefined {
  return SETTINGS_PAGES.find((p) => p.href === pathname || p.absorbs.includes(pathname))
}

/**
 * Where `/settings` lands among the pages a person sees: the first one, or, for a team with no sites yet, the first
 * that is not a site's (a site page has nothing to show until there is a site).
 */
export function landingPage(pages: SettingsPage[], hasSites: boolean): SettingsPage | undefined {
  return hasSites ? pages[0] : pages.find((p) => !p.site) ?? pages[0]
}
