'use client'

// The setup flow in the app (the flow plan, section 7.1): `/setup/install` asks the question and shows the setup
// screen when the team has the beta `setup-flow` (R3). Everything a screen shows comes from the app's own reads
// (site-wiring.ts): the site from the setup context, its install status (polled while the first visit is awaited), its
// install check, its page preview and its platform. With the flag off the page is today's.
import { useCallback, useEffect, useRef } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useAuth } from '@/lib/auth/context'
import { completeOnboarding } from '@/lib/api/organization'
import { riseToDashboard } from '@/lib/dashboard-rise'
import { useSetup } from '@/lib/setup/context'
import { preservePlanParams } from '@/lib/setup/utils'
import { SETUP_COPY } from '@/lib/setup/copy'
import type { Site } from '@/lib/api/sites'
import { useFeature } from '@/lib/features'
import { useSites } from '@/lib/swr/sites'
import { trackWelcomeCompleted, trackWelcomeInstallContinued, trackWelcomeScriptCopied, trackWelcomeSetupLinkEmailed } from '@/lib/welcomeAnalytics'
import { SETUP_FLOW_FLAG } from './flag'
import { QuestionScreen, SetupScreen } from './screens'
import { useFlowSite } from './site-wiring'

export { SETUP_FLOW_FLAG }

/**
 * Whether `/setup/install` draws the new flow: `loading` until the flag and the site are known, `on` with the flag and
 * a site, `off` otherwise (today's page, which also says when no site is attached). The setup layout reads it too, to
 * leave its rail and its narrow column out for the flow's own scene.
 */
export function useSetupFlowOn(): 'loading' | 'on' | 'off' {
  const flag = useFeature(SETUP_FLOW_FLAG)
  const { site } = useSetup()
  const { isLoading } = useSites()
  if (flag === null) return 'loading'
  if (!flag) return 'off'
  if (site) return 'on'
  return isLoading ? 'loading' : 'off'
}

export function SetupFlowPage() {
  const { site } = useSetup()
  // The layout draws this page only when useSetupFlowOn says `on`, which needs a site.
  if (!site) return null
  return <Flow site={site} />
}

function Flow({ site }: { site: Site }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { setSite, pendingPlan, completeStep } = useSetup()
  const wiring = useFlowSite(site, { onSiteChanged: setSite })
  const { flow, firstVisitSeen } = wiring

  // Leaving is today's Continue: the dashboard, or the checkout a person who picked a plan before sign-up came for.
  const leave = useCallback(() => {
    trackWelcomeInstallContinued(firstVisitSeen())
    completeStep('install')
    router.push(pendingPlan ? `/setup/plan${preservePlanParams(searchParams)}` : '/setup/done')
  }, [completeStep, firstVisitSeen, pendingPlan, router, searchParams])

  // "Open the dashboard" once the first visit is in (R55): the dashboard waiting at the foot rises into the real one
  // (lib/dashboard-rise.ts), and the rise ends the setup itself, doing what /setup/done does for a person who picked no
  // plan: the step, the welcome counted as completed, and the workspace's onboarding written. /setup/done stays for
  // the checkout's return. The dashboard's code is fetched as soon as the first visit is in, so the rise does not wait.
  const { user } = useAuth()
  const peekRef = useRef<HTMLDivElement | null>(null)
  const live = flow.live
  useEffect(() => {
    if (live && !pendingPlan) router.prefetch(`/sites/${site.id}`)
  }, [live, pendingPlan, router, site.id])
  const open = useCallback(() => {
    if (pendingPlan) {
      leave()
      return
    }
    trackWelcomeInstallContinued(firstVisitSeen())
    completeStep('install')
    completeStep('done')
    trackWelcomeCompleted(true)
    // Idempotent, and no longer the write that matters: the flag is written when the site is created (11-09-2026).
    // /setup/done keeps it for flows that started before that; a refusal here (a member who is not the owner) or a
    // failure changes nothing for the person, whose workspace was opened by the site's creation.
    if (user?.org_id) completeOnboarding(user.org_id).catch(() => undefined)
    const frame = peekRef.current?.getBoundingClientRect()
    void riseToDashboard(
      () => router.push(`/sites/${site.id}`),
      frame ? { top: frame.top, left: frame.left, width: frame.width } : null,
    )
  }, [completeStep, firstVisitSeen, leave, pendingPlan, router, site.id, user?.org_id])

  const leaveLabel = pendingPlan ? SETUP_COPY.installContinueToCheckout : 'Go to the dashboard'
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
      openLabel={pendingPlan ? SETUP_COPY.installContinueToCheckout : 'Open the dashboard'}
      open={open}
      peekRef={peekRef}
      onCopy={trackWelcomeScriptCopied}
      onAddressChanged={wiring.onAddressChanged}
    />
  )
}
