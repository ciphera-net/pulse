'use client'

/**
 * The new team's two screens in the app's own frame (R83 option 1, "Its own screen": drawn as part 5's add-site
 * screen is, with the app's sidebar and top bar). `/setup/org` and `/setup/site` are standalone routes, with no app
 * shell (lib/auth/appRoutes.ts isStandaloneRoute); app/layout-content.tsx hands them here, and for a team with the
 * setup flow's beta they get the frame every dashboard page gets (DashboardChrome, as `/sites/new` has it). Every
 * other team keeps them standalone, unchanged.
 *
 * Nothing is drawn until the beta is known, so a page never starts in one frame and moves to the other; and the
 * answer is held while /me is read again after "Create team" switches teams (useSettledFeature), so the frame stays.
 */
import type { ReactNode } from 'react'
import { LoadingOverlay } from '@ciphera-net/facet'
import DashboardChrome from '@/components/dashboard/DashboardChrome'
import { ActiveSiteProvider } from '@/components/settings/active-site'
import { PULSE_TITLE } from '@/components/PulseWordmark'
import { cdnUrl } from '@/lib/cdn'
import { useSettledFeature } from '@/lib/features'
import { SETUP_FLOW_FLAG } from './flag'

/** The setup routes that take the app's own frame for a team with the beta. */
export function inAppSetupRoute(pathname: string): boolean {
  return pathname === '/setup/org' || pathname === '/setup/site'
}

export function SetupInAppFrame({ children }: { children: ReactNode }) {
  const on = useSettledFeature(SETUP_FLOW_FLAG)
  if (on === null) return <LoadingOverlay logoSrc={cdnUrl('/pulse_icon_no_margins.png')} title={PULSE_TITLE} />
  if (!on) return <>{children}</>
  return (
    <ActiveSiteProvider>
      <DashboardChrome>{children}</DashboardChrome>
    </ActiveSiteProvider>
  )
}
