'use client'

import { useCallback } from 'react'
import useSWR from 'swr'
import { useAuth } from '@/lib/auth/context'
import { useFeature } from '@/lib/features'
import { useSites } from '@/lib/swr/sites'
import { SETUP_FLOW_FLAG, addScriptHref } from '@/components/setup-flow/flag'
import { useMembers } from '@/lib/swr/members'
import apiRequest from '@/lib/api/client'

const DISMISSED_PREFIX = 'pulse_checklist_dismissed_'

export interface OnboardingItem {
  key: string
  label: string
  href?: string
  completed: boolean
  /**
   * False for steps that are worth offering but must not gate completion.
   * A one-person workspace cannot invite a teammate, so counting that step
   * left every solo org stuck at 4/5 forever — a checklist whose only exit
   * was the dismiss X. Offered, not required.
   */
  countsTowardCompletion?: boolean
  /** Why this step cannot be taken yet. Set only while it is unreachable. */
  lockedReason?: string
  /** A short tag on a done step saying how it was done, when that differs from the label ("Invite sent"). */
  note?: string
}

/**
 * Single source of truth for the Getting Started checklist. The chip renders
 * TWICE (desktop GlassTopBar is hidden below md, mobile ContentHeader is
 * md:hidden), so all state — including dismissal — must live in a store both
 * mounts share. SWR is that store; localStorage is only the persistence layer
 * behind the dismissed key.
 */
/**
 * `has_invite`: the workspace holds an invite link somebody can still join with. Optional because a backend that
 * predates the field leaves it out, and then the step waits for a second member as before.
 */
interface OnboardingStatus {
  has_goal: boolean
  has_invite?: boolean
}

export function useOnboarding() {
  const { user } = useAuth()
  const orgId = user?.org_id
  const { sites, isLoading: sitesLoading } = useSites()
  const { members, isLoading: membersLoading } = useMembers()
  const firstSiteId = sites[0]?.id ?? ''
  // With the setup flow's beta the script step opens the site's dashboard, which is the setup until the first visit
  // (R156). It names a site: the first, as the settings page falls back to it (every site still waits while the step
  // is open).
  const setupFlow = useFeature(SETUP_FLOW_FLAG) === true

  // Org-wide onboarding facts in ONE request (WS2.4b, owner decision
  // 25-08-2026). The predecessor read sites[0]'s goals, so a goal on any
  // later site never completed the item — and per-site fetches from a hook
  // that mounts on every page would grow with the fleet. refreshInterval: 0 —
  // completion changes on user action, never in the background. `error`
  // matters for readiness: against a backend predating the endpoint (a
  // rollback), data stays undefined forever, and readiness gating on data
  // alone would hide the chip for good.
  const { data: onboarding, error: onboardingError } = useSWR<OnboardingStatus>(
    orgId ? ['onboarding-status', orgId] : null,
    () => apiRequest<OnboardingStatus>('/onboarding/status'),
    { refreshInterval: 0, revalidateOnFocus: false, dedupingInterval: 30_000 }
  )

  // Dismissal in SWR keyed by org: dismiss() in one mount mutates the shared
  // cache, so the other mount hides in the same render pass. `undefined` means
  // "not read yet" and keeps the chip hidden — no flash before hydration.
  const { data: dismissed, mutate: mutateDismissed } = useSWR(
    orgId ? ['onboarding-dismissed', orgId] : null,
    ([, id]: [string, string]) => localStorage.getItem(`${DISMISSED_PREFIX}${id}`) === 'true',
    { revalidateOnFocus: false }
  )

  const dismiss = useCallback(() => {
    if (!orgId) return
    localStorage.setItem(`${DISMISSED_PREFIX}${orgId}`, 'true')
    mutateDismissed(true, false)
  }, [orgId, mutateDismissed])

  // Before a site exists these steps have nowhere to go. They used to render
  // identically to the live one, so a new customer clicked them and nothing
  // happened; now they say what unlocks them.
  const needsSite = firstSiteId ? undefined : 'add a site first'

  const hasInvite = onboarding?.has_invite ?? false

  const items: OnboardingItem[] = [
    { key: 'site', label: 'Add your first site', href: '/sites/new', completed: sites.length > 0 },
    // Point directly at the settings tabs. The old `/sites/{id}/settings` /
    // `/sites/{id}/goals` targets were a deprecated redirect shim and a dead
    // 404 respectively. The site-settings page resolves the active site from
    // sessionStorage, falling back to the first site (firstSiteId here).
    // `is_verified` is only ever flipped by someone pressing a button, so a
    // correctly installed site read as incomplete forever (the old site card called it
    // "the known false green"). The server's derived install status is what
    // actually knows whether events arrived.
    { key: 'script', label: 'Install tracking script', href: firstSiteId ? (setupFlow ? addScriptHref(firstSiteId) : '/settings/site/general') : undefined, completed: sites.some(s => s.install_status && s.install_status !== 'never_installed'), lockedReason: needsSite },
    { key: 'goal', label: 'Name an event', href: firstSiteId ? '/settings/site/events' : undefined, completed: onboarding?.has_goal ?? false, lockedReason: needsSite },
    // Optional steps come after the ones that count, so the first open row is one that finishes the checklist. A
    // workspace that made an invite link has done this step before anyone joins; left open, the step kept drawing
    // clicks away from the one that closes the checklist.
    {
      key: 'teammate',
      label: 'Invite a teammate',
      href: '/settings/organization/members',
      completed: members.length > 1 || hasInvite,
      countsTowardCompletion: false,
      note: members.length <= 1 && hasInvite ? 'Invite sent' : undefined,
    },
  ]

  // Completion counts only the steps that gate it — see countsTowardCompletion.
  const counted = items.filter(i => i.countsTowardCompletion !== false)
  const completedCount = counted.filter(i => i.completed).length
  const total = counted.length
  const allDone = completedCount === total
  // The step that keeps the checklist open, named in the panel's header so the count says what to do next.
  const nextItem = counted.find(i => !i.completed) ?? null

  // Gate visibility on the data actually being there. The chip is top-bar
  // chrome: appearing with a provisional 0/5 and then settling (or vanishing
  // at allDone) would visibly shift the chip/avatar cluster on every load.
  // Members are part of "there": without them the teammate row flickered
  // unchecked→checked on every open.
  const dataReady =
    !sitesLoading &&
    !membersLoading &&
    (onboarding !== undefined || onboardingError !== undefined)
  const visible = Boolean(orgId) && dismissed === false && dataReady && !allDone

  return { items, completedCount, total, allDone, nextItem, visible, dismiss }
}
