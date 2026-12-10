'use client'

import { Suspense, useEffect, useState } from 'react'
import { useRouter, usePathname, useSearchParams } from 'next/navigation'
import { useAuth } from '@/lib/auth/context'
import { getUserOrganizations } from '@/lib/api/organization'
import { listSites } from '@/lib/api/sites'
import { SetupProvider } from '@/lib/setup/context'
import SetupRail from '@/components/setup/SetupRail'
import { useSetupFlowOn } from '@/components/setup-flow/SetupFlowPage'
import { SETUP_FLOW_FLAG } from '@/components/setup-flow/flag'
import { useHeardFrom } from '@/components/setup-flow/heard-from'
import { usePayFirst } from '@/components/setup-flow/pay-first'
import { doneOnSheet } from '@/components/setup-flow/plan'
import { useSettledFeature } from '@/lib/features'
import { trackWelcomeStepView } from '@/lib/welcomeAnalytics'
import { preservePlanParams } from '@/lib/setup/utils'
import { LoadingOverlay } from '@ciphera-net/facet'
import { cdnUrl } from '@/lib/cdn'
import { PULSE_TITLE } from '@/components/PulseWordmark'

// Funnel step numbers per /setup segment. Fixed per page — the guard can
// route around steps (site-skip lands on plan, an existing site skips org),
// so these are identities, not a strict order. Numbering MATCHES the stepper
// (org→site→install→plan→done): it used to emit plan=3/install=4 while the
// stepper showed install=③/plan=④, so /setup/plan told the user "Step 4"
// while recording step 3 and every funnel drop-off read one step early.
// (Analytics note, 25-08-2026: welcome_step_view rows before this date carry
// the OLD numbering for steps 3/4.)
// 🔴 THE NUMBERS DO NOT MOVE, and /setup/org simply leaves.
//
// Renumbering is the landmine this map already carries a scar from (25-08-2026:
// the stepper and the events disagreed, and every funnel drop-off read one step
// early). So when the workspace step stopped being a step a person takes
// (08-09-2026, it is provisioned before they arrive), its ROW was deleted and
// site/install/plan/done kept 2/3/4/5. Historical rows keep meaning exactly what
// they meant; step 1 simply stops occurring, which is the true statement.
const SETUP_STEPS: Record<string, number> = {
  '/setup/site': 2,
  '/setup/install': 3,
  '/setup/plan': 4,
  '/setup/done': 5,
}

function SetupGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { user, loading: authLoading } = useAuth()
  const [resolved, setResolved] = useState(false)
  const isNewOrg = searchParams.get('new') === '1'
  // * A plan picked on the pricing page (plan, interval, limit) rides along on every move the guard makes, or it is
  // * lost: after sign-up the callback creates the team, then sends the person to /setup/org?plan=…, and the guard
  // * moved them on without it, so they ended on the free plan and never reached the checkout (billing audit
  // * 06-12-2026, fault 1). Every later step reads the plan from its own address.
  const plan = preservePlanParams(searchParams)
  // The new setup flow (beta `setup-flow`) brings its own scene: no rail, no narrow column.
  const flowOn = useSetupFlowOn()
  const flowPage = pathname === '/setup/install'
  // The new team's two screens (R83: "Create a team", then its "Add a site") stand in the app's own frame for a team
  // with the beta (app/layout-content.tsx draws it, components/setup-flow/SetupInAppFrame.tsx): no rail, no column.
  const inAppPage = pathname === '/setup/site' || (pathname === '/setup/org' && isNewOrg)
  const inAppOn = useSettledFeature(SETUP_FLOW_FLAG)
  // With the beta, the plan step (R131, P1) and the payment's return (R132, D1) stand on their own sheet, so they get
  // neither the rail nor the narrow column either; both wait for the beta, so a page never moves from one look to the
  // other. The done page draws the sheet for a return from the checkout, and for a person who is not the team's owner
  // (finding 9); an owner's last page without a checkout stays today's. Once the payment is confirmed the page's
  // address says `?from=paid` (a reload shows the confirmed sheet and confirms nothing twice), or nothing without the
  // beta, so the return is also remembered for as long as the page is open.
  const sheetPage = pathname === '/setup/plan' || pathname === '/setup/done'
  const fromCheckoutNow = pathname === '/setup/done' && (searchParams.get('from') === 'checkout' || searchParams.get('from') === 'paid')
  const [checkoutSeen, setCheckoutSeen] = useState(false)
  if (fromCheckoutNow && !checkoutSeen) setCheckoutSeen(true)
  if (pathname !== '/setup/done' && checkoutSeen) setCheckoutSeen(false)
  const checkoutReturn = fromCheckoutNow || (pathname === '/setup/done' && checkoutSeen)
  const doneSheet = pathname === '/setup/done' && doneOnSheet(inAppOn, checkoutReturn, user?.role)
  // A return from the checkout is shown wherever the person lands, with a site or without one (finding 3): with the
  // beta the guard waits for it, then keeps such a return on /setup/done instead of sending it to add a site.
  const waitForBeta = pathname === '/setup/done' && inAppOn === null
  const keepDoneWithoutSite = checkoutReturn && inAppOn === true
  // R251: the team's owner who brought a paid plan meets the plan sheet first, before adding the site and the install
  // (components/setup-flow/pay-first.ts). The guard decides it where a person arrives (/setup/org) and on the add-site
  // step, before either is drawn, so neither counts as a step seen; it waits for the beta to decide. A team with a site
  // whose owner is asked "How did you hear about Pulse?" goes to the setup screen as today, which asks the question and
  // then sends the person on to the sheet.
  const payFirst = usePayFirst()
  const heardFrom = useHeardFrom()
  const arriving = (pathname === '/setup/org' && !isNewOrg) || pathname === '/setup/site'
  const sheetFirst = arriving ? payFirst.due : false
  const sheetPath = sheetFirst ? payFirst.path : null
  // Read only with the sheet ahead, so an arrival without a plan runs the guard exactly as before.
  const askFirst = sheetPath !== null && pathname === '/setup/org' && heardFrom.due

  useEffect(() => {
    if (authLoading || !user) return
    if (waitForBeta || sheetFirst === null) return

    const guard = async () => {
      try {
        const orgs = await getUserOrganizations()
        const hasOrg = orgs.length > 0
        let hasSites = false

        if (hasOrg) {
          const sites = await listSites()
          hasSites = sites.length > 0

          // Already has org — skip past org creation (unless creating a new one)
          if (pathname === '/setup/org' && !isNewOrg) {
            // R251: the plan sheet first, unless the question about Pulse stands before it (a team with a site).
            if (sheetPath && !(hasSites && askFirst)) {
              router.replace(sheetPath)
              return
            }
            router.replace((hasSites ? '/setup/install' : '/setup/site') + plan)
            return
          }

          // R251: no site is added before the plan sheet.
          if (pathname === '/setup/site' && sheetPath) {
            router.replace(sheetPath)
            return
          }

          // best-way-B hard gate: a workspace cannot finish setup without a
          // site. Any step that requires one — install, or the terminal
          // /setup/done — reached without a site returns to /setup/site, the
          // one place a site is created. /setup/plan is deliberately NOT gated:
          // a purchase before a site exists is legitimate, and /setup/done then
          // catches the completion. This replaces the old redirect that routed
          // a site-less user AROUND install to /setup/plan (further from a site).
          if (!hasSites && (pathname === '/setup/install' || (pathname === '/setup/done' && !keepDoneWithoutSite))) {
            router.replace('/setup/site' + plan)
            return
          }
        } else {
          if (pathname !== '/setup/org') {
            router.replace('/setup/org' + plan)
            return
          }
        }
      } catch {
        // API error — stay on current page
      }

      setResolved(true)
    }

    guard()
  }, [authLoading, user, pathname, router, plan, waitForBeta, keepDoneWithoutSite, sheetFirst, sheetPath, askFirst])

  // Step views only AFTER the guard resolves: an arrival it redirects away
  // (e.g. /setup/org with an existing org) was never shown and must not count.
  useEffect(() => {
    if (!resolved) return
    const step = SETUP_STEPS[pathname]
    if (step) trackWelcomeStepView(step, pathname.replace('/setup/', ''))
  }, [resolved, pathname])

  if (authLoading || !resolved || (flowPage && flowOn === 'loading') || ((inAppPage || sheetPage) && inAppOn === null)) {
    return <LoadingOverlay logoSrc={cdnUrl('/pulse_icon_no_margins.png')} title={PULSE_TITLE} />
  }

  if (flowPage && flowOn === 'on') return <>{children}</>
  if (inAppPage && inAppOn) return <>{children}</>
  if (pathname === '/setup/plan' && inAppOn) return <>{children}</>
  if (doneSheet) return <>{children}</>

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4 py-12 sm:px-6 lg:px-10">
      {/* The progress rail (direction B, 11-09-2026) replaced the five-square
          stepper: three steps, plus the plan step only when the person brought a
          plan with them from the pricing page. See SetupRail. */}
      <SetupRail />
      <div className="w-full max-w-lg">
        {children}
      </div>
    </div>
  )
}

export default function SetupLayoutClient({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<LoadingOverlay logoSrc={cdnUrl('/pulse_icon_no_margins.png')} title={PULSE_TITLE} />}>
      <SetupProvider>
        <SetupGuard>{children}</SetupGuard>
      </SetupProvider>
    </Suspense>
  )
}
