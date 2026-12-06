/**
 * The single definition of "an authenticated app route" — a route whose content
 * is the app shell and must NEVER render marketing chrome.
 *
 * 🔴 The 25-08 incident's chrome half: a dead session on a site page fell
 * through to MarketingHeader stacked over the dashboard, because the takeover
 * hinged on a fragile in-memory flag instead of the route. The route IS the
 * durable signal: what a URL is for does not change when a session dies.
 *
 * Public dashboard-shell routes (/pricing, /integrations/*, /installation) are
 * deliberately NOT app routes — they server-render a marketing variant for
 * crawlers and anonymous visitors by design.
 * Audit: Infra/Auth/docs/audits/25-08-2026-lost-rotation-reuse-revocation-and-half-state-chrome.md §3, §5.2
 */
export function isAuthedAppRoute(pathname: string): boolean {
  if (pathname.startsWith('/sites/') && pathname !== '/sites/new') return true
  return (
    pathname === '/sites' ||
    pathname === '/sites/new' ||
    pathname.startsWith('/settings')
  )
}

/**
 * Pages that own their whole viewport: no dashboard shell, no marketing chrome.
 * The setup wizard, the workspace switch, an invite link, the MCP consent
 * page (/connect, PULSE-41), and the D43 plan-routing address (/start/plan) —
 * each reaches a verdict and leaves; none of them is a place to browse.
 *
 * 🔴 `/start/`, WITH THE TRAILING SLASH. `/startups` and `/startups/claim`
 * share the `/start` prefix and are ordinary marketing pages — a bare
 * `startsWith('/start')` would silently strip their header and footer.
 */
export function isStandaloneRoute(pathname: string): boolean {
  return (
    pathname.startsWith('/setup') ||
    pathname.startsWith('/switch') ||
    pathname.startsWith('/join') ||
    pathname.startsWith('/connect') ||
    pathname.startsWith('/start/')
  )
}

/**
 * A shared report, /r/<token> and its print page (PULSE-133). It owns its whole
 * viewport like a standalone route, but for EVERY visitor, signed in or not:
 * its reader is usually someone with no Pulse account, and a signed-in member
 * opening a colleague's link must see the report, not their app.
 */
export function isReportRoute(pathname: string): boolean {
  return pathname.startsWith('/r/')
}

/**
 * The install page behind a private link, /install/<token> (R12, R96): whoever adds a site's script opens it, usually
 * with no Pulse account. Like a shared report it owns its whole viewport for EVERY visitor, signed in or not.
 */
export function isInstallPageRoute(pathname: string | null | undefined): boolean {
  return !!pathname && pathname.startsWith('/install/')
}

/**
 * The PDF runner's page, /r/<token>/print. It sets its own theme class on
 * <html> (the PDF theme chosen per report, R3/R5), so ThemeSync must leave it
 * alone.
 */
export function isReportPrintRoute(pathname: string): boolean {
  return /^\/r\/[^/]+\/print\/?$/.test(pathname)
}

/**
 * A public view of one site: /demo (the sample site) and a share link,
 * /share/<id>, with every page under either (PUL-34). Anyone may open them,
 * signed in or not, and each mounts its own shell from its own layout, so
 * neither the marketing chrome nor the member shell may wrap them.
 *
 * `/share/` alone is not one (the page needs an id), and `/demonstration` is
 * not /demo: the match is on whole path segments.
 */
export function isPublicSiteRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return false
  return pathname === '/demo' || pathname.startsWith('/demo/') || /^\/share\/[^/]+(?:\/|$)/.test(pathname)
}

/**
 * Routes the onboarding wall never redirects away from. The wall sends an
 * owner of an unfinished workspace into the setup wizard; these are the pages
 * where that would destroy what the person came to do:
 *   - /setup is the wizard itself, /settings is the way out of it;
 *   - /join: someone deciding whether to accept a colleague's invite;
 *   - /connect: someone connecting an assistant. The natural first touch for
 *     an MCP user is a brand-new account with an empty workspace — exactly the
 *     population the wall exists to catch — and the wizard has no way back to
 *     the pending request the assistant is waiting on (m3-frontend survey §6).
 *   - /r: someone reading a report a colleague shared (PULSE-133).
 *   - /install: someone adding a site's script from the link its team sent (R96).
 *   - /demo and /share: a public view of a site (PUL-34). The marketing hero
 *     frames /demo, and a frame the wall sends into the setup wizard shows a
 *     blank page (the wizard answers X-Frame-Options: DENY).
 */
export function isExemptFromOnboardingWall(pathname: string | null | undefined): boolean {
  if (!pathname) return false
  return (
    pathname.startsWith('/setup') ||
    pathname.startsWith('/settings') ||
    pathname.startsWith('/join') ||
    pathname.startsWith('/connect') ||
    isReportRoute(pathname) ||
    isInstallPageRoute(pathname) ||
    isPublicSiteRoute(pathname)
  )
}

/**
 * Routes where the app-wide wall must NOT hand a signed-in person with no
 * workspace a default one in the background. Each of these decides the
 * workspace question itself:
 *   - /setup is where a workspace is created by hand;
 *   - /join: someone about to belong to somebody else's workspace must not be
 *     handed a stray one first (the rule `shouldProvisionWorkspace` keeps for
 *     the sign-in callback);
 *   - /connect (PULSE-41) provisions the workspace ITSELF, in the open, before
 *     it shows the consent (first-time users → (a), owner 24-09-2026). Left to
 *     the wall, the page read "no workspace" once, rendered the dead end, and
 *     never noticed the workspace the wall created a moment later (M3 frontend
 *     review, 24-09-2026).
 *   - /r: reading a shared report is not a reason to be handed a workspace
 *     (PULSE-133).
 *   - /install: adding a site's script from its link is not one either (R96).
 *   - /demo and /share: viewing a public site is not a reason to be handed a
 *     workspace (PUL-34).
 */
export function isExemptFromWorkspaceProvisioning(pathname: string | null | undefined): boolean {
  if (!pathname) return false
  return (
    pathname.startsWith('/setup') ||
    pathname.startsWith('/join') ||
    pathname.startsWith('/connect') ||
    isReportRoute(pathname) ||
    isInstallPageRoute(pathname) ||
    isPublicSiteRoute(pathname)
  )
}

/**
 * The signed-out pages that load the interaction-capture companion
 * (script.interactions.js). An ALLOW-list on purpose: it records the label of
 * whatever control is clicked, and inside the app those labels carry site and
 * team names. A route added later therefore does not load it until somebody
 * decides it should. A shared dashboard (/share), a shared report (/r) and the
 * claim pages are not here either: each shows or handles a customer's data.
 */
const INTERACTION_CAPTURE_ROUTES = new Set(['/', '/demo', '/login', '/signup'])

export function isInteractionCaptureRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return false
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  return INTERACTION_CAPTURE_ROUTES.has(path)
}
