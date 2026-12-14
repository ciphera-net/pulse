/**
 * Where every "add the script" pointer opens (R156, 07-12-2026): the site's dashboard, which before the first visit is
 * the setup (the ways to add the script and Pulse watching the site) and turns into the dashboard when the visit
 * arrives. Its own module, so a page can point there without importing the setup's screens.
 */
export function addScriptHref(siteId: string): string {
  return `/sites/${siteId}`
}
