'use client'

// When the plan sheet comes FIRST (R251, 10-12-2026: "when someone wants to pay - it should always be after signup -
// before install/configuring"). A person who chose a paid plan on the pricing page (the choice travels through sign-up
// in the address, `plan`, `interval` and `limit`, as parsePlanQuery reads it and the setup context keeps it) meets the
// plan sheet right after sign-up and the team's creation, before adding the site and the install, with that plan
// chosen. Where "How did you hear about Pulse?" is asked (the setup's first screen, for a team with a site), it comes
// first and the sheet right after it. Paying goes through Mollie's checkout and the return sheet (R132), whose one next
// step is the setup's; choosing Personal on the sheet goes on with the setup the same way (PlanSheet, setupAhead).
//
// It supersedes R130 for that person only. Everyone else meets the sheet after the site's first visit (plan-step.ts).
// The sheet stays one step (R146): any choice on it finishes the step on the server (`setup_completed_at`, written by
// "Continue for free", the header's way out or a confirmed payment), so the sheet after the first visit never comes
// again; and within the setup, the step passed in this visit keeps the plan the address still names from sending the
// person back to the sheet.
//
// 🔑 WHO: the team's owner, by the role (R146, as plan-step.ts), with the setup flow's beta. A team that pays already
// is sent on by the sheet itself (/switch with the plan it brought, R129). The guard (app/setup/layout-client.tsx)
// decides it where a person arrives and on the add-site step, so neither is drawn nor counted on the way; the setup
// screen (SetupFlowPage) decides it after the question about Pulse.
import { useIsOwner } from '@/lib/auth/permissions'
import { useFeature } from '@/lib/features'
import { useSetup } from '@/lib/setup/context'
import { SETUP_FLOW_FLAG } from './flag'
import { planSheetPath } from './plan'

/**
 * Pure: whether the plan sheet comes before the rest of the setup. Never for a person who is not the team's owner,
 * never without a paid plan brought, and never once the step was passed in this visit (a choice on the sheet, or a
 * confirmed payment). Otherwise `null` while the beta is on its way, then the beta's answer.
 */
export function payFirstDue({ beta, owner, plan, passed }: { beta: boolean | null; owner: boolean; plan: boolean; passed: boolean }): boolean | null {
  if (!owner || !plan || passed) return false
  if (beta === null) return null
  return beta
}

export interface PayFirst {
  due: boolean | null
  /** The plan sheet with the plan brought chosen (`/setup/plan?plan=…&interval=…&limit=…`), or null without a plan. */
  path: string | null
}

/** Whether the plan sheet comes first, inside the setup (its context holds the plan brought and the steps passed). */
export function usePayFirst(): PayFirst {
  const beta = useFeature(SETUP_FLOW_FLAG)
  const owner = useIsOwner()
  const { pendingPlan, completedSteps } = useSetup()
  return {
    due: payFirstDue({ beta, owner, plan: pendingPlan !== null, passed: completedSteps.has('plan') }),
    path: pendingPlan ? planSheetPath(pendingPlan) : null,
  }
}
