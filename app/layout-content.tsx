'use client'

import { MotionConfig } from 'framer-motion'
import { OfflineBanner } from '@/components/OfflineBanner'
import { Footer } from '@/components/Footer'
import { Header as MarketingHeader } from '@/components/marketing/Header'
import { useAuth } from '@/lib/auth/context'
import { useOnlineStatus } from '@/lib/hooks/useOnlineStatus'
import { AppLink } from '@/components/AppLink'
import { usePathname } from 'next/navigation'
import DashboardChrome from '@/components/dashboard/DashboardChrome'
import { ErrorBoundary } from '@/components/error-boundary'
import VersionToast from '@/components/VersionToast'
import SessionTakeover from '@/components/auth/SessionTakeover'
import { isAuthedAppRoute, isInstallPageRoute, isPublicSiteRoute, isReportRoute, isStandaloneRoute } from '@/lib/auth/appRoutes'
import { ActiveSiteProvider } from '@/components/settings/active-site'
import ThemeSync from '@/components/theme/ThemeSync'
import { SetupInAppFrame, inAppSetupRoute } from '@/components/setup-flow/SetupInAppFrame'

function LayoutInner({ children }: { children: React.ReactNode }) {
  const auth = useAuth()
  const pathname = usePathname()
  const isOnline = useOnlineStatus()

  const isAuthenticated = !!auth.user
  const showOfflineBar = Boolean(auth.user && !isOnline)
  // Site pages use DashboardShell with full sidebar — no Header needed
  const isSitePage = pathname.startsWith('/sites/') && pathname !== '/sites/new'
  // Pages that use DashboardShell with home sidebar (no site context). `/sites`
  // is the authenticated home (middleware redirects a signed-in `/` here).
  // /pricing, /integrations and /installation left this list at B7 (06-10-2026):
  // they render in the marketing app, and the Ingress never sends them here.
  const isDashboardPage = pathname === '/sites' || pathname === '/sites/new' || pathname.startsWith('/settings')
  // Checkout page has its own minimal layout — no app header/footer
  const isCheckoutPage = pathname.startsWith('/checkout')
  // Auth callback is a transient route that only renders <LoadingOverlay> while
  // exchanging the OAuth code. The app shell must not mount here — it would
  // fire layout-level data hooks (sites via UnifiedSettingsModal,
  // organizations) using the stale pre-login session,
  // all of which 403 and create the post-login flicker / slow-load.
  const isAuthCallback = pathname.startsWith('/auth/callback')

  // * The chrome hinge, made route-derived (the D takeover, approved
  // * 26-08-2026). An app route with no session renders exactly ONE thing —
  // * the takeover — regardless of any in-memory flag. The old hinge was
  // * `hadPriorSession`, which a cross-tab logout cleared and a cache wipe
  // * destroyed, and every uncovered state fell through to MarketingHeader
  // * stacked over the app shell: the franken-state a customer screenshotted.
  // * Audit: 25-08-2026-lost-rotation-reuse-revocation-and-half-state-chrome.md §3, §5.2
  const isAppRoute = isAuthedAppRoute(pathname)

  if (isAuthCallback) {
    return <>{children}</>
  }

  // * /demo and a share link (/share/<id>) with every page under them (PUL-34): the
  // * public view of one site. Their own layouts mount the public shell (sidebar and
  // * top bar included), so neither the marketing header and footer nor the member
  // * shell wraps them, for a signed-in visitor as for an anonymous one. The branch is
  // * decided by the path alone, never by the session: the edge caches /demo* for 300 s
  // * under a key that ignores cookies, so the HTML must not depend on who is looking.
  if (isPublicSiteRoute(pathname)) {
    return <>{children}</>
  }

  // * The install page behind a private link (R96): its own ground for every visitor, signed in or not, decided by
  // * the path alone. Its reader usually has no account, and a member who opens a link must see the page, not the app.
  if (isInstallPageRoute(pathname)) {
    return <>{children}</>
  }

  // * Session being actively restored (transient-failure retry loop) on an app
  // * route: give the wait a face instead of a blank frame.
  if (isAppRoute && auth.loading && auth.recovering) {
    return <SessionTakeover state="restoring" />
  }

  // * Dead session on an app route → the takeover, always. First-time visitors
  // * deep-linking an app URL get the same room with sign-in-to-continue copy
  // * (the pulse_had_session cookie tells the two apart inside the component).
  if (isAppRoute && !isAuthenticated && !auth.loading) {
    return <SessionTakeover state="signed-out" />
  }

  // While auth is loading on an authed-only chrome page, render nothing to
  // prevent a flash of the public header.
  if (auth.loading && (isSitePage || isCheckoutPage || isDashboardPage)) {
    return null
  }

  // Authenticated dashboard pages (site pages, home, settings):
  // ONE DashboardShell, mounted here for all of them.
  //
  // Site pages used to take their shell from the sites layout instead
  // (SiteLayoutShell), which put it at a different tree position from the
  // settings shell: a site page → Site Settings navigation remounted the shell
  // and the sidebar's highlight reappeared instead of gliding (settings tail,
  // item 10, 17-09-2026). DashboardChrome reads the site from the path.
  //
  // ActiveSiteProvider sits ABOVE the shell, not inside SettingsShell where it
  // used to live: "which site are we configuring" is what decides whether the
  // outer sidebar renders in site mode on /settings/site/*, and a provider
  // mounted below the shell cannot be read by it. One provider only — a second
  // one nested underneath would shadow this, and the band's site switcher would
  // update a copy the sidebar never sees.
  if (isAuthenticated && (isSitePage || isDashboardPage)) {
    return (
      <>
        {showOfflineBar && <OfflineBanner isOnline={isOnline} />}
        <ActiveSiteProvider>
          <DashboardChrome>{children}</DashboardChrome>
        </ActiveSiteProvider>
      </>
    )
  }

  // Checkout page: render children only (has its own layout)
  if (isAuthenticated && isCheckoutPage) {
    return <>{children}</>
  }

  // Setup wizard, workspace switch, invite link, MCP consent: own layout — no app shell.
  // Except the new team's two screens for a team with the setup flow's beta (R83): the app's own frame.
  if (isAuthenticated && isStandaloneRoute(pathname)) {
    if (inAppSetupRoute(pathname)) return <SetupInAppFrame>{children}</SetupInAppFrame>
    return <>{children}</>
  }

  // Signed-in visitors on any remaining public route (the claim pages,
  // /login, …) get the same public chrome as anonymous visitors — the legacy
  // pre-Facet app Header that used to render here was removed 07-08-2026 (app
  // surfaces belong to the DashboardShell lists above). The marketing pages
  // themselves render in the marketing app since the split.

  // * The pre-26-08 "Session expired" card lived here, hinged on
  // * auth.hadPriorSession. Superseded by the SessionTakeover early-return
  // * above, which covers every dead-session state on app routes — including
  // * the ones the flag never did.

  // Join and consent pages: standalone, no app shell, signed in or not — each
  // renders its own "sign in to continue" state. A shared report (/r, PULSE-133)
  // is standalone for everyone too: it carries only the site's own mark.
  // /start/ (D43) is the same shape: an anonymous visitor reaching it from the
  // marketing app's /pricing buttons must not see a flash of public chrome
  // before it redirects into a signup.
  if (pathname.startsWith('/join') || pathname.startsWith('/connect') || pathname.startsWith('/start/') || isReportRoute(pathname)) {
    return <>{children}</>
  }

  // Public/marketing: sticky header + footer, all on the bordered rail.
  // The rail container (max-w-6xl + sm:border-x) is identical on the header,
  // this main, and the footer, so the two vertical lines run continuously top
  // to bottom. Sections/pages render inside it and supply their own px-6;
  // full-bleed border-b sections span the rail width. No horizontal padding
  // here so section hairlines reach the rail edges.
  return (
    <div className="flex flex-col min-h-screen">
      <MarketingHeader />
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl flex-1 sm:border-x sm:border-border"
      >
        {children}
      </main>
      <Footer LinkComponent={AppLink} />
    </div>
  )
}

export default function LayoutContent({ children }: { children: React.ReactNode }) {
  return (
    // One app-wide honour of `prefers-reduced-motion` — every framer-motion
    // consumer (settings bottom-sheet, accordions, the onboarding chip, …) drops
    // transform/opacity animation to an instant cut when the OS asks for it.
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <VersionToast />
        {/* Sole writer of <html>'s theme class after boot (PULSE-31). Outside
            LayoutInner, so it runs on every route, including the auth callback. */}
        <ThemeSync />
        <LayoutInner>{children}</LayoutInner>
      </ErrorBoundary>
    </MotionConfig>
  )
}
