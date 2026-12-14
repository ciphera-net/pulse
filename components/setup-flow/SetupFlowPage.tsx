'use client'

// The setup flow in the app (the flow plan, section 7.1): `/setup/install` asks the question and shows the setup
// screen (R3). Everything a screen shows comes from the app's own reads (site-wiring.ts): the site from the setup
// context, its install status (polled while the first visit is awaited), its install check, its page preview and its
// platform. Before the setup's first screen, a team's owner who has not been asked yet meets "How did you hear about
// Pulse?" once (HeardFrom.tsx, R172), and a team's owner who brought a paid plan meets the plan sheet right after it
// (R251, pay-first.ts).
import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { LoadingOverlay } from '@ciphera-net/facet'
import { useAuth } from '@/lib/auth/context'
import { cdnUrl } from '@/lib/cdn'
import { PULSE_TITLE } from '@/components/PulseWordmark'
import { completeOnboarding, type HeardFromAnswer } from '@/lib/api/organization'
import { riseToDashboard } from '@/lib/dashboard-rise'
import { useSetup } from '@/lib/setup/context'
import { preservePlanParams } from '@/lib/setup/utils'
import { SETUP_COPY } from '@/lib/setup/copy'
import type { Site } from '@/lib/api/sites'
import { useSites } from '@/lib/swr/sites'
import {
  trackWelcomeCompleted,
  trackWelcomeHeardFromAnswered,
  trackWelcomeHeardFromShown,
  trackWelcomeHeardFromSkipped,
  trackWelcomeInstallContinued,
  trackWelcomeScriptCopied,
  trackWelcomeSetupLinkEmailed,
} from '@/lib/welcomeAnalytics'
import { HeardFromScreen } from './HeardFrom'
import { useHeardFrom } from './heard-from'
import { usePayFirst } from './pay-first'
import { planSheetAt } from './plan'
import { usePlanStep } from './plan-step'
import { QuestionScreen, SetupScreen } from './screens'
import { useFlowSite } from './site-wiring'

export function SetupFlowPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { site } = useSetup()
  const { sites, isLoading } = useSites()
  // A team with no site belongs on the site step: the setup layout sends it there when its own reads succeed, and
  // leaves the person here when they fail. So once this page's read is done with no site (an empty list, or a read
  // that failed), it does the same, with the plan kept, where the old install page offered "Back to site setup".
  // Never a blank page.
  const noSite = !site && !isLoading && sites.length === 0
  useEffect(() => {
    if (noSite) router.replace('/setup/site' + preservePlanParams(searchParams))
  }, [noSite, router, searchParams])
  if (site) return <Flow site={site} />
  // The loading screen until the setup has its site: the sites still on their way, the newest one about to be
  // adopted (lib/setup/context.tsx), or the moment before the site step opens.
  return <LoadingOverlay logoSrc={cdnUrl('/pulse_icon_no_margins.png')} title={PULSE_TITLE} />
}

function Flow({ site }: { site: Site }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { setSite, pendingPlan, completeStep, completedSteps } = useSetup()
  const wiring = useFlowSite(site, { onSiteChanged: setSite })
  const { flow, firstVisitSeen } = wiring
  // The plan step was passed in this visit (a choice on the sheet, or a confirmed payment): the plan the address may
  // still name is answered, so nothing here leads to the sheet again (R146, R251).
  const planPassed = completedSteps.has('plan')
  const planWaiting = pendingPlan !== null && !planPassed

  // Leaving is today's Continue: the dashboard, or the checkout a person who picked a plan before sign-up came for.
  const leave = useCallback(() => {
    trackWelcomeInstallContinued(firstVisitSeen())
    completeStep('install')
    router.push(planWaiting ? `/setup/plan${preservePlanParams(searchParams)}` : '/setup/done')
  }, [completeStep, firstVisitSeen, planWaiting, router, searchParams])

  // "Open the dashboard" once the first visit is in leads to the plan step, the last step of a team's onboarding, and
  // only then to the dashboard, which rises from under the plan sheet (R129, R130, R145, R146), with Personal chosen.
  // (An owner who brought a plan from the pricing page met the sheet before the setup, R251.) While the step's facts
  // are on their way the sheet decides. An admin or a member, and a team that has chosen already (it pays, or passed
  // the step, on the server or in this visit), have no step left (plan-step.ts): the setup ends here and the dashboard
  // waiting at the foot rises into the real one, as it always did (R55), doing what /setup/done does: the step, the
  // welcome counted as completed, and the team's onboarding written. The next page's code is fetched as soon as the
  // first visit is in.
  const orgId = useAuth().user?.org_id ?? null
  const planStep = usePlanStep()
  const toPlan = planStep.due !== false && !planPassed
  const peekRef = useRef<HTMLDivElement | null>(null)
  const live = flow.live
  useEffect(() => {
    if (live) router.prefetch(toPlan ? '/setup/plan' : `/sites/${site.id}`)
  }, [live, toPlan, router, site.id])
  const open = useCallback(() => {
    trackWelcomeInstallContinued(firstVisitSeen())
    completeStep('install')
    if (toPlan) {
      // The sheet leads back to this site's dashboard, with the plan the person brought, if any.
      router.push(planSheetAt(site.id, preservePlanParams(searchParams)))
      return
    }
    completeStep('done')
    trackWelcomeCompleted(true)
    // Idempotent, and no longer the write that matters: the flag is written when the site is created. A refusal (a
    // member who is not the owner) or a failure changes nothing for the person.
    if (orgId) completeOnboarding(orgId).catch(() => undefined)
    const frame = peekRef.current?.getBoundingClientRect()
    void riseToDashboard(
      () => router.push(`/sites/${site.id}`),
      frame ? { top: frame.top, left: frame.left, width: frame.width } : null,
    )
  }, [completeStep, firstVisitSeen, orgId, router, searchParams, site.id, toPlan])

  // "How did you hear about Pulse?" (R166, R172 to R176): one screen before the setup's first, for the team's owner the
  // server says has not been asked (heard-from.ts). Decided once, as the setup opens: /me is in hand by then (the beta
  // came from it), so the screen is there from the first frame, and a /me read again later can never put it in front
  // of a screen the person has started on. An answer or "Skip" passes it in this page whatever the server answers:
  // the write is never waited for, and a refusal or a failure only reports itself.
  const heardFrom = useHeardFrom()
  const record = heardFrom.record
  const [askHeard] = useState(heardFrom.due)
  const [heardPassed, setHeardPassed] = useState(false)
  const showHeard = askHeard && !heardPassed
  const heardCounted = useRef(false)
  useEffect(() => {
    if (!showHeard || heardCounted.current) return
    heardCounted.current = true
    trackWelcomeHeardFromShown()
  }, [showHeard])
  const answerHeard = useCallback(
    (answer: HeardFromAnswer, other?: string) => {
      record(answer, other)
      trackWelcomeHeardFromAnswered()
    },
    [record],
  )
  const skipHeard = useCallback(() => {
    record('skipped')
    trackWelcomeHeardFromSkipped()
    setHeardPassed(true)
  }, [record])
  const passHeard = useCallback(() => setHeardPassed(true), [])

  // R251: the team's owner who brought a paid plan pays before the setup's first screen, right after the question about
  // Pulse (the guard sends every other arrival straight to the sheet). A replace, so Back from the sheet does not land
  // here and come straight back. The sheet sends a team that pays already on to /switch.
  const payFirst = usePayFirst()
  const sheetNow = payFirst.due === true && !showHeard ? payFirst.path : null
  useEffect(() => {
    if (sheetNow) router.replace(sheetNow)
  }, [sheetNow, router])

  const leaveLabel = planWaiting ? SETUP_COPY.installContinueToCheckout : 'Go to the dashboard'
  if (showHeard) {
    return <HeardFromScreen site={wiring.site} onAnswer={answerHeard} onSkip={skipHeard} onDone={passHeard} />
  }
  if (sheetNow) return <LoadingOverlay logoSrc={cdnUrl('/pulse_icon_no_margins.png')} title="Pulse" />
  if (!flow.route) {
    return <QuestionScreen site={wiring.site} flow={flow} leave={leave} leaveLabel={leaveLabel} onLinkEmailed={trackWelcomeSetupLinkEmailed} />
  }
  return (
    <SetupScreen
      site={wiring.site}
      flow={flow}
      canEdit={wiring.canEdit}
      preview={wiring.preview}
      lookFailed={wiring.lookFailed}
      leave={leave}
      leaveLabel={leaveLabel}
      openLabel={planWaiting ? SETUP_COPY.installContinueToCheckout : 'Open the dashboard'}
      open={open}
      peekRef={peekRef}
      onCopy={trackWelcomeScriptCopied}
      onAddressChanged={wiring.onAddressChanged}
    />
  )
}
