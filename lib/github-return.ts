/**
 * GitHub's way back to a site's page (the GitHub App connection, design section 5.2; security review S1 and S20).
 *
 * pulse-backend's public callback swaps no code: it sends the browser to `/sites/<site id>#github=<request>&code=...`,
 * with GitHub's values in the address's FRAGMENT, so they reach neither this app's server, nor an edge log, nor a
 * referrer. The page hands them to the verification in the person's own session and must not leave them in the
 * address: the code would then be in a history entry, in a copied link, and in the page address Pulse's own tracking
 * tag sends with its first page view (components/PulseOwnTracker.tsx sends `location.href`, fragment included).
 *
 * So the root layout runs this script in the page's head, before the body is parsed and before the first paint: it
 * moves a `#github=` fragment out of the address into the page's memory (`window.__pulseGitHubReturn`), and the page
 * takes it from there (components/github-connect, Cloud only). It acts on nothing else. Every edition carries it: the
 * Community Edition holds no App, so no address of its own ever has such a fragment, and one typed by hand is only
 * taken out of the address.
 */

/** The page-memory slot the script fills: the path it was on and the fragment without its `#`. */
export const GITHUB_RETURN_SLOT = '__pulseGitHubReturn'

export interface GitHubReturnCapture {
  path: string
  fragment: string
}

/**
 * The script itself. `history.replaceState` keeps the entry's own state and changes only its address; it runs before
 * Next.js starts, so the router reads the clean address from the start.
 */
export function githubReturnBootScript(): string {
  return `(function(){try{var h=location.hash;if(h.indexOf('#github=')!==0)return;window.${GITHUB_RETURN_SLOT}={path:location.pathname,fragment:h.slice(1)};history.replaceState(history.state,'',location.pathname+location.search)}catch(e){}})();`
}

/** What the script moved out of the address, still unread, or null. Reads, and changes nothing. */
export function peekGitHubReturn(): GitHubReturnCapture | null {
  if (typeof window === 'undefined') return null
  const v = (window as unknown as Record<string, unknown>)[GITHUB_RETURN_SLOT]
  if (typeof v !== 'object' || v === null) return null
  const { path, fragment } = v as Record<string, unknown>
  return typeof path === 'string' && typeof fragment === 'string' ? { path, fragment } : null
}

/** Whether a return waits for the site page `/sites/<siteId>`. */
export function gitHubReturnWaitsFor(siteId: string): boolean {
  const capture = peekGitHubReturn()
  return capture !== null && capture.path.replace(/\/$/, '') === `/sites/${siteId}`
}

/** Empties the slot: the values are in the hands of whoever read them. */
export function clearGitHubReturn() {
  if (typeof window !== 'undefined') delete (window as unknown as Record<string, unknown>)[GITHUB_RETURN_SLOT]
}
