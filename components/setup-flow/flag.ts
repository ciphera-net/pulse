/**
 * The beta that turns the new setup flow on for a team (R3; pulse-backend's internal/features/betas.json names it):
 * the question and the setup screen on `/setup/install`, the setup inside a site's dashboard before its first visit,
 * and adding a site on `/sites/new`. Its own module, so the dashboard can read it without importing the setup pages.
 */
export const SETUP_FLOW_FLAG = 'setup-flow'

/**
 * Where every "add the script" pointer opens with the beta on (R156, 07-12-2026): the site's dashboard, which before
 * the first visit is the setup (the ways to add the script and Pulse watching the site) and turns into the dashboard
 * when the visit arrives. Without the beta each pointer keeps its own target.
 */
export function addScriptHref(siteId: string): string {
  return `/sites/${siteId}`
}
