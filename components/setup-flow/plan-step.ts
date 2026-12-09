'use client'

// When the plan step is due (R146): it is the last step of a team's onboarding, shown once, and only to the team's
// owner, when they open the dashboard after the site's first visit. Three ways lead to it: the
// setup screen's "Open the dashboard" (SetupFlowPage), the dashboard's own setup when the first visit arrives there
// (DashboardSetup), and the owner's next visit to the dashboard (useDashboardSetup). Any choice on the sheet finishes
// the onboarding on the server.
//
// 🔑 WHERE "SHOWN ONCE" LIVES. The team's `onboarding_completed_at` (pulse-backend's organizations table, on /me) cannot
// say it: the server stamps it on the team's first site, and the onboarding wall heals it forward for any team with a
// site, both before the first visit, because the wall's question is whether the team can receive data. The plan step
// needs its own fact, `setup_completed_at` on /me's team, not on the server yet (the change is described in
// Pulse/docs/plans/07-12-2026-plan-done-invitations-round.md, section 11). Until a server publishes it, the next visit
// never opens the sheet (nothing could say it was passed), while the two ways that answer the person's own press
// still lead to it.
//
// 🔑 WHO: THE OWNER, BY THE ROLE (R146). The gate is the JWT's role slug (useIsOwner, as the onboarding wall's
// isSubjectToOnboardingWall), never the `billing.manage` permission: that is the owner's by default, but the server's
// role answer could hand it to another role, while the write that finishes the step (`complete-setup`) is the owner's
// alone. Admins and members go straight to the dashboard.
import { useCallback } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { getMe, type MeResponse } from '@/lib/api/me'
import { completeOnboarding, completeSetup } from '@/lib/api/organization'
import { useAuth } from '@/lib/auth/context'
import { hasFeature } from '@/lib/edition'
import { useIsOwner } from '@/lib/auth/permissions'
import { useFeature } from '@/lib/features'
import { useOptionalSiteScope } from '@/lib/scope/SiteScope'
import { useSubscription } from '@/lib/swr/dashboard'
import { SETUP_FLOW_FLAG } from './flag'
import { paysNow } from './plan'

/** The key /me is cached under, lib/features.ts's ME_KEY (a test pins the two together): read here, never re-fetched. */
export const ME_CACHE_KEY = '/api/v1/me'

/** The team's setup as the server records it: `supported` once /me carries `setup_completed_at` for the team. */
export interface TeamSetup {
  supported: boolean
  /** The plan step was passed; null while it cannot be known (no answer, or a server that does not publish it). */
  done: boolean | null
}

/** Pure: the active team's setup from /me's answer. */
export function teamSetupOf(me: MeResponse | undefined, orgId: string | null | undefined): TeamSetup {
  const team = me?.teams.find((t) => t.id === orgId)
  if (!team || team.setup_completed_at === undefined) return { supported: false, done: null }
  return { supported: true, done: team.setup_completed_at !== null }
}

/**
 * Pure: whether the plan step is due for the person looking. Never for a person who is not the team's owner (admins
 * and members go straight to the dashboard), and never for a team that pays (a confirmed payment is one of the step's
 * choices: the server records the step at the first payment, and the sheet records it for a team the server missed):
 * both are known at once, so neither waits for the beta. Otherwise `null` while the beta is still on its way, and
 * then due until the server says the step was passed. A team whose plan is still on its way counts as not paying: the
 * sheet decides then, and sends a paying team on.
 */
export function planStepDue({ beta, owner, pays, setup }: { beta: boolean | null; owner: boolean; pays: boolean; setup: TeamSetup }): boolean | null {
  if (!owner || pays) return false
  if (beta === null) return null
  if (!beta) return false
  return setup.done !== true
}

/** The team's setup, read from /me, and the writes that finish it. */
export interface TeamSetupState {
  setup: TeamSetup
  /**
   * Record that the plan step was passed, once the server has the fact (a request to a server without the route is
   * never made), and carry it in the cached /me at once, so the dashboard does not send the person back to the sheet.
   */
  recordSetup: () => void
  /**
   * Finish the onboarding on the server, for any choice the sheet records: the existing write, only for a team with a
   * site (a site is what that flag waits for; idempotent, owner only, and a refusal or a failure changes nothing for
   * the person), then the plan step's own fact.
   */
  finishOnServer: (opts: { hasSite: boolean }) => void
}

export function useTeamSetup(): TeamSetupState {
  const { user } = useAuth()
  const isPublic = useOptionalSiteScope()?.mode === 'public'
  // /me as useFeature reads it (the same key and options): no request of its own.
  const { data: me } = useSWR(user && !isPublic ? ME_CACHE_KEY : null, () => getMe(), { revalidateOnFocus: false, dedupingInterval: 300_000 })
  const { mutate } = useSWRConfig()
  const orgId = user?.org_id ?? null
  const setup = teamSetupOf(me, orgId)
  const supported = setup.supported

  const recordSetup = useCallback(() => {
    if (!orgId || !supported) return
    completeSetup(orgId).catch(() => undefined)
    const now = new Date().toISOString()
    void mutate<MeResponse>(ME_CACHE_KEY, (cur) => cur && { ...cur, teams: cur.teams.map((t) => (t.id === orgId ? { ...t, setup_completed_at: t.setup_completed_at ?? now } : t)) }, { revalidate: false })
  }, [mutate, orgId, supported])

  const finishOnServer = useCallback(
    ({ hasSite }: { hasSite: boolean }) => {
      if (orgId && hasSite) completeOnboarding(orgId).catch(() => undefined)
      recordSetup()
    },
    [orgId, recordSetup],
  )

  return { setup, recordSetup, finishOnServer }
}

/** Whether the plan step is due for the person looking, with the team's setup and its writes. */
export interface PlanStep extends TeamSetupState {
  due: boolean | null
}

/**
 * A build without billing (the Community Edition) has no plan step: its plan page is not in the build, so the step is
 * never due there, and the setup and the dashboard go straight on as for a team that has chosen.
 */
export function usePlanStep(): PlanStep {
  const isPublic = useOptionalSiteScope()?.mode === 'public'
  const beta = useFeature(SETUP_FLOW_FLAG)
  const owner = useIsOwner()
  // The team's plan as the dashboard's sidebar reads it (the same key): no request of its own.
  const { data: subscription } = useSubscription()
  const team = useTeamSetup()
  const due = isPublic || !hasFeature('billing') ? false : planStepDue({ beta, owner, pays: paysNow(subscription), setup: team.setup })
  return { ...team, due }
}
