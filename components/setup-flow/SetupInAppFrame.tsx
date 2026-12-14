'use client'

/**
 * The new team's two screens in the app's own frame (R83 option 1, "Its own screen": drawn as part 5's add-site
 * screen is, with the app's sidebar and top bar). `/setup/org` and `/setup/site` are standalone routes, with no app
 * shell (lib/auth/appRoutes.ts isStandaloneRoute); app/layout-content.tsx hands them here, and they get the frame every
 * dashboard page gets (DashboardChrome, as `/sites/new` has it).
 */
import type { ReactNode } from 'react'
import DashboardChrome from '@/components/dashboard/DashboardChrome'
import { ActiveSiteProvider } from '@/components/settings/active-site'

/** The setup routes that take the app's own frame. */
export function inAppSetupRoute(pathname: string): boolean {
  return pathname === '/setup/org' || pathname === '/setup/site'
}

export function SetupInAppFrame({ children }: { children: ReactNode }) {
  return (
    <ActiveSiteProvider>
      <DashboardChrome>{children}</DashboardChrome>
    </ActiveSiteProvider>
  )
}
