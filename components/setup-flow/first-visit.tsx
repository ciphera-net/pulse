'use client'

import type { ReactNode } from 'react'
import { CardsThree, Path, StarFour, UsersThree } from '@phosphor-icons/react'
import { useFeature } from '@/lib/features'
import { useDataWindow, useInstallStatus } from '@/lib/swr/dashboard'
import { canWrite, useOptionalSiteScope } from '@/lib/scope/SiteScope'
import type { InstallStatus } from '@/lib/api/sites'
import type { WindowState } from '@/lib/view/view'
import type { Note } from '@/components/ui/SkeletonNote'
import { SETUP_FLOW_FLAG, addScriptHref } from './flag'

// ---------------------------------------------------------------------------
// The setup flow's beta on the site's other pages (round "Empty pages and emails", rulings R156 to R170; the record:
// Pulse/docs/plans/07-12-2026-empty-pages-and-emails-round.md). With the beta, a page with nothing to show is its own
// layout as a skeleton with one note (look E1, components/ui/SkeletonNote), and before a site's first visit Pages,
// Journeys, Visitors and Analyst say so: "No visits yet", what the page will show, and "Add the script" to the site's
// dashboard, which is the setup until that visit (R156).
//
// This module holds the rule the pages share, so no page decides it on its own: the beta, and the dashboard's own
// "never had a visit". Without the beta, and while the flag has not answered, every page is as it was.
// ---------------------------------------------------------------------------

/** The setup flow's beta, on for the team. A flag still on its way is not on: the page stays as it is today. */
export function useSetupFlowBeta(): boolean {
  return useFeature(SETUP_FLOW_FLAG) === true
}

/**
 * Whether a site has never had a visit, by the dashboard's own rule (DashboardSurface, `neverVisited`): its install
 * status is `never_installed` AND it has no day of history (no data window; a site that imported its past from another
 * tool has one). `null` while that is not known: the status has not arrived, or it says "never installed" and the
 * window is still on its way. Pure.
 */
export function neverVisitedFrom(status: InstallStatus | undefined, window: WindowState): boolean | null {
  if (status === undefined) return null
  if (status !== 'never_installed') return false
  if (window === undefined) return null
  return window === null
}

export interface FirstVisitGate {
  /** With the beta, before the site's first visit: the page is its skeleton with the "No visits yet" note. */
  before: boolean
  /**
   * With the beta, the site has never reported and the data window is still on its way: the page holds its loading
   * state rather than draw a room it would take back a moment later.
   */
  pending: boolean
  /** The reader is a member of the site's team: "Add the script" is theirs. A public reader gets the title and line. */
  member: boolean
}

/** The gate, from what the page knows. `beta` is the setup flow's beta for a member's team. Pure. */
export function firstVisitGate({ beta, status, window, member }: { beta: boolean; status: InstallStatus | undefined; window: WindowState; member: boolean }): FirstVisitGate {
  const never = beta && member ? neverVisitedFrom(status, window) : false
  return { before: never === true, pending: beta && member && status === 'never_installed' && never === null, member }
}

/**
 * The gate for one site's page. `recordStatus` is the install status on the site record the page already reads; the
 * live read (the dashboard's and the banner's own SWR entry, so no second request where they are open) wins once it
 * answers. Both reads are asked only with the beta, by a member: a team without it reads nothing more than before, and
 * a public page (the demo, a share link) asks nothing and is never "before the first visit".
 */
export function useFirstVisitGate(siteId: string, recordStatus: InstallStatus | undefined): FirstVisitGate {
  const scope = useOptionalSiteScope()
  const member = scope ? canWrite(scope) : true
  const beta = useSetupFlowBeta()
  const asks = beta && member
  const { data: live } = useInstallStatus(asks ? siteId : undefined)
  // The dashboard's window: the one "no day of history" means, whichever page asks. One read for every surface.
  const window = useDataWindow(asks ? siteId : '', 'dashboard')
  return firstVisitGate({ beta, status: live?.install_status ?? recordStatus, window, member })
}

// ─── The words (the round doc, section 4 and Log 21:57; humanizer pass done) ───────────────────────────────────────

/** The pages that wait for a site's first visit. */
export type WaitingPage = 'pages' | 'journeys' | 'visitors' | 'analyst'

export const NO_VISITS_TITLE = 'No visits yet'
/** The one label of every "add the script" pointer that is a button of its own, with the beta (R156). */
export const ADD_THE_SCRIPT = 'Add the script'

/** What each page shows from the first visit on: the second part of its line. */
const FROM_THEN_ON: Record<WaitingPage, string> = {
  pages: 'Your pages are listed here by how often they are viewed.',
  journeys: 'Journeys appear here as visitors move through your site.',
  visitors: 'After it, you can choose whether visitors are listed here.',
  analyst: 'Analyst can answer questions about it from then on.',
}

/** The line of a page before the first visit: what has not happened, then what the page will show. */
export function noVisitsLine(page: WaitingPage, domain: string): string {
  return `${domain} has not sent its first visit. ${FROM_THEN_ON[page]}`
}

/** Each page's icon, the sidebar's own (components/dashboard/siteNav.ts). */
const ICON: Record<WaitingPage, ReactNode> = {
  pages: <CardsThree />,
  journeys: <Path />,
  visitors: <UsersThree />,
  analyst: <StarFour />,
}

/**
 * The note of a page before the site's first visit: "No visits yet", the page's line, and "Add the script" to the setup
 * for a member of the team. A public reader gets the title and the line.
 */
export function noVisitsNote(page: WaitingPage, { siteId, domain, member }: { siteId: string; domain: string; member: boolean }): Note {
  return {
    icon: ICON[page],
    title: NO_VISITS_TITLE,
    description: noVisitsLine(page, domain),
    action: member ? { label: ADD_THE_SCRIPT, href: addScriptHref(siteId) } : undefined,
  }
}
