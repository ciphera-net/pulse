'use client'

import { useCallback, useEffect, useRef } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useAuth } from '@/lib/auth/context'
import { switchOrganizationSession } from '@/lib/auth/switchOrganization'
import { beginTeamSwitch } from '@/lib/auth/teamSwitchPending'
import { useUserOrganizations } from '@/lib/swr/organizations'
import { AUTHED_HOME } from '@/lib/routes'
import { logger } from '@/lib/utils/logger'

/** How long the switch waits for Your Sites to be on screen before it switches anyway (the order before 01-12-2026). */
export const LEAVE_PAGE_TIMEOUT_MS = 5_000

type LeaveOutcome = 'arrived' | 'timeout' | 'superseded'

/**
 * The org list + workspace switch/create handlers a UserMenu instance needs.
 *
 * Lifted out of GlassTopBar so the mobile top bar (ContentHeader) can pass the
 * same four props. The Facet UserMenu renders its workspace section only when
 * `orgs` is non-empty AND `onSwitchOrganization` is set — the mobile instance
 * passed neither, so a multi-org customer on a phone had no way to switch or
 * create a workspace at all, while the identical desktop menu offered both.
 *
 * Both top bars are mounted simultaneously (hidden by breakpoint, not by
 * mount), so this hook runs twice. The list is one SWR key
 * (lib/swr/organizations.ts), shared with the team-state signal, so the two
 * instances and the signal make one GET /organizations between them.
 */
export function useOrgSwitcher() {
  const auth = useAuth()
  const router = useRouter()
  const pathname = usePathname()
  const { organizations, error } = useUserOrganizations()
  const orgs = organizations ?? []

  useEffect(() => {
    if (error) logger.error('Failed to fetch orgs', error)
  }, [error])

  // * The page the reader is on, read by the switch (a callback that outlives the render it was made in), and the
  // * pending wait for Your Sites, settled when that page is on screen. One DashboardShell spans /sites and every site
  // * page (app/layout-content.tsx), so this hook, and the wait, survive the navigation.
  const pathnameRef = useRef(pathname)
  const pendingLeave = useRef<{ settle: (outcome: LeaveOutcome) => void } | null>(null)
  useEffect(() => {
    pathnameRef.current = pathname
    if (pathname === AUTHED_HOME) pendingLeave.current?.settle('arrived')
  }, [pathname])

  /**
   * Go to Your Sites and resolve once it is on screen. A newer switch supersedes a pending one (two clicks in a row:
   * the last team clicked wins, never the first one after its timeout).
   */
  const leaveForHome = useCallback((): Promise<LeaveOutcome> => {
    pendingLeave.current?.settle('superseded')
    if (pathnameRef.current === AUTHED_HOME) return Promise.resolve('arrived')
    return new Promise<LeaveOutcome>((resolve) => {
      const entry = {
        settle: (outcome: LeaveOutcome) => {
          if (pendingLeave.current !== entry) return
          pendingLeave.current = null
          clearTimeout(timer)
          resolve(outcome)
        },
      }
      const timer = setTimeout(() => entry.settle('timeout'), LEAVE_PAGE_TIMEOUT_MS)
      pendingLeave.current = entry
      router.push(AUTHED_HOME)
    })
  }, [router])

  /**
   * The switch itself (its four ordered steps, pulse#730) lives in
   * `switchOrganizationSession`, shared with the MCP consent page, which must
   * switch WITHOUT leaving.
   *
   * 🔑 THE MENU LEAVES THE PAGE FIRST (01-12-2026). `refresh()` inside the switch refetches every mounted read under
   * the NEW team. On a site's page those reads belong to the team being left, so the new team's answer to each is
   * 403, and the dashboard reported "Failed to load dashboard analytics" (measured on production: 17 to 20 site reads
   * under the new team per switch; the toast whenever the dashboard's 403 beat the site record's;
   * Pulse/docs/audits/01-12-2026-dashboard-error-after-team-switch.md). So the menu goes to Your Sites, where it used to
   * end anyway, and switches once that page is on screen: the site's reads are unmounted and only team reads refetch.
   * If Your Sites has not opened within LEAVE_PAGE_TIMEOUT_MS it switches anyway and goes home after, as before.
   *
   * 🔴 Do not add a second cache-wide mutate after the switch: `refresh()`
   * inside it is the purge, and SWR discards a revalidation that started
   * before the key's latest mutation — a second purge threw away every refetch
   * and the app landed on /sites with no sites (lib/swr/org-switch.ts).
   *
   * 🔑 THE SWITCH IS ANNOUNCED FROM THE CLICK (02-12-2026). Your Sites renders under the team being left until the
   * switch clears the cache, and its one-site rule opened that team's only site from the cached list: the switch then
   * landed on it, and the reader got "This site is in <team>" with the dashboard's error toast. `beginTeamSwitch` is
   * raised before the page is left and lowered only once the switch has settled, and Your Sites makes no redirect
   * while it is up (lib/auth/teamSwitchPending.ts).
   */
  const switchOrganization = useCallback(async (orgId: string | null) => {
    if (!orgId) return
    const switched = beginTeamSwitch()
    try {
      const left = await leaveForHome()
      if (left === 'superseded') return
      if (left === 'timeout') logger.warn('team switch: Your Sites did not open in time; switching on this page')
      await switchOrganizationSession(orgId, auth.refresh)
      if (left === 'timeout') router.push('/')
    } catch (err) {
      logger.error('Failed to switch organization', err)
    } finally {
      switched()
    }
  }, [auth, router, leaveForHome])

  const createOrganization = useCallback(() => {
    router.push('/setup/org?new=1')
  }, [router])

  return {
    orgs,
    activeOrgId: auth.user?.org_id ?? null,
    switchOrganization,
    createOrganization,
  }
}
