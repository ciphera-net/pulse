'use client'

// The setup flow in the app (the flow plan, section 7.1): `/setup/install` asks the question and shows the setup
// screen when the team has the beta `setup-flow` (R3). Everything a screen shows comes from the app's own reads: the
// site from the setup context, its install status (polled while the first visit is awaited), its install check, its
// page preview and its platform. With the flag off the page is today's.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import useSWR, { useSWRConfig } from 'swr'
import { toast } from '@ciphera-net/facet'
import { useSetup } from '@/lib/setup/context'
import { preservePlanParams } from '@/lib/setup/utils'
import { SETUP_COPY } from '@/lib/setup/copy'
import { detectFramework, getSiteFresh, setSiteFramework, verifySite, type Site } from '@/lib/api/sites'
import { startInstallCheck } from '@/lib/api/install-check'
import { useFeature } from '@/lib/features'
import { useCan } from '@/lib/auth/permissions'
import { useInstallStatus, usePagePreview } from '@/lib/swr/dashboard'
import { useInstallCheck } from '@/lib/swr/install-check'
import { useSites, useSitesCache } from '@/lib/swr/sites'
import { trackWelcomeInstallContinued, trackWelcomePlatformPicked, trackWelcomeScriptCopied } from '@/lib/welcomeAnalytics'
import type { FlowSite } from './data'
import { QuestionScreen, SetupScreen } from './screens'
import { useSetupFlow } from './state'

/** The beta that turns the new flow on for a team (R3; pulse-backend's internal/features/betas.json names it). */
export const SETUP_FLOW_FLAG = 'setup-flow'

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

const flowSite = (site: Site): FlowSite => ({ id: site.id, domain: site.domain, name: site.name, siteKey: site.site_key ?? null })

function Flow({ site }: { site: Site }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { setSite, pendingPlan, completeStep } = useSetup()
  const { addSite } = useSitesCache()
  const { mutate } = useSWRConfig()
  const canEdit = useCan('sites.edit')

  const status = useInstallStatus(site.id, { poll: true })
  const install = useInstallCheck(site.id, canEdit)
  const preview = usePagePreview(site.id)

  // The platform Pulse found: stored on the site once detection found one, else asked once here (detection started
  // at sign-up may have outlived its wait there; a found platform is stored by the server).
  const stored = site.detected_framework ?? null
  const detection = useSWR(stored ? null : ['detect-framework', site.domain], () => detectFramework(site.domain), {
    revalidateOnFocus: false,
    shouldRetryOnError: false,
    dedupingInterval: 10 * 60 * 1000,
  })
  const detectedId = stored ?? detection.data?.framework ?? null

  // The looks by themselves start the check without a toast: a look that cannot start says so in the check's own
  // panel and is tried again a minute later. The check's state is the one SWR key the banner and Settings share.
  const [starting, setStarting] = useState(false)
  const [lookFailed, setLookFailed] = useState(false)
  const run = useCallback(async () => {
    setStarting(true)
    try {
      const st = await startInstallCheck(site.id)
      await mutate(['install-check', site.id], st, { revalidate: false })
      setLookFailed(false)
    } catch {
      setLookFailed(true)
    } finally {
      setStarting(false)
    }
  }, [site.id, mutate])

  // A pick is the site's platform from now on, as the script panel in Settings keeps it: the install page and the
  // dashboard then show the same steps. The context's site keeps what was found, so the screen can still say which.
  const onPlatform = useCallback(
    (id: string) => {
      trackWelcomePlatformPicked(id)
      if (!canEdit) return
      setSiteFramework(site.id, id)
        .then((r) => void addSite({ ...site, detected_framework: r.detected_framework }))
        .catch(() => toast.error('Could not save your platform'))
    },
    [canEdit, site, addSite],
  )

  const flow = useSetupFlow({
    status: status.data,
    check: install.check,
    checking: starting || install.check?.status === 'running',
    run,
    detectedId,
    canCheck: canEdit,
    onPlatform,
  })

  // The first visit is the verification a person used to give by pressing "Verify installation": the site's mark
  // follows by itself, as on today's install step.
  const firstEventSeen = useRef(false)
  const verified = useRef(false)
  useEffect(() => {
    if (!flow.live) return
    firstEventSeen.current = true
    if (!canEdit || verified.current) return
    verified.current = true
    void verifySite(site.id).catch(() => {
      // Non-fatal: the screen already says the first visit is in, and the mark is set again by the next one.
      verified.current = false
    })
  }, [flow.live, canEdit, site.id])

  // Leaving is today's Continue: the dashboard, or the checkout a person who picked a plan before sign-up came for.
  const leave = useCallback(() => {
    trackWelcomeInstallContinued(firstEventSeen.current)
    completeStep('install')
    router.push(pendingPlan ? `/setup/plan${preservePlanParams(searchParams)}` : '/setup/done')
  }, [completeStep, pendingPlan, router, searchParams])

  // After a change of address: the site as the server has it now (renamed with its address when it was named after
  // it, its platform cleared), and the reads that depend on the address asked again.
  const refreshStatus = status.mutate
  const onAddressChanged = useCallback(async () => {
    const fresh = await getSiteFresh(site.id)
    void addSite(fresh)
    setSite(fresh)
    void refreshStatus()
    void mutate(['install-check', site.id])
  }, [site.id, addSite, setSite, refreshStatus, mutate])

  const fs = useMemo(() => flowSite(site), [site])
  const leaveLabel = pendingPlan ? SETUP_COPY.installContinueToCheckout : 'Go to the dashboard'
  if (!flow.route) return <QuestionScreen site={fs} flow={flow} leave={leave} leaveLabel={leaveLabel} />
  return (
    <SetupScreen
      site={fs}
      flow={flow}
      canEdit={canEdit}
      preview={preview.data?.screenshot ?? null}
      lookFailed={lookFailed}
      leave={leave}
      leaveLabel={leaveLabel}
      openLabel={pendingPlan ? SETUP_COPY.installContinueToCheckout : 'Open the dashboard'}
      onCopy={trackWelcomeScriptCopied}
      onAddressChanged={onAddressChanged}
    />
  )
}
