/**
 * Routes of this app whose ADDRESS is a secret: whoever holds the address holds the right it names. A report
 * link's token is the whole right to read the report and an invite's code is the right to join a team.
 *
 * Pulse counts its own dashboard with its own tracking tag, and the tag sends the page's address. On these routes
 * the tag must not load (components/PulseOwnTracker.tsx), or the secret is stored as a page of Pulse's own site,
 * where everyone with a seat on that site can read it.
 *
 * The list is by the first segment of the path. A page with a token or a code in its address that is missing here
 * is caught by lib/__tests__/secret-routes.test.ts, which walks app/ and asks for a decision on every page with a
 * variable segment.
 *
 * This is the first of two fences. A move inside the app, without a fresh load, reaches such a page with the tag
 * already running, and a script cannot be taken back out of a page. The page rules of the site pulse.ciphera.net
 * (`exclude /r/*`, `exclude /r/**`, and the same for `/join/` and `/install/`) keep that page view from being stored.
 * A root added here needs its two rules there as well, before its page can be reached.
 *
 * `install` has no page any more (the private install link was removed). It stays on purpose: a link already sent may
 * still be opened, and Pulse's own tag must stay off any /install/ address.
 */
export const SECRET_ROUTE_ROOTS = ['r', 'join', 'install'] as const

/** The first segment of a path, decoded and in lower case, so `/R/…` and `/%72/…` are read as `/r/…` is. */
function firstSegment(pathname: string): string {
  const raw = pathname.split('/')[1] ?? ''
  try {
    return decodeURIComponent(raw).toLowerCase()
  } catch {
    return raw.toLowerCase()
  }
}

/** Whether a path of this app carries a secret in its address. Everything under a secret root counts, also an
 *  address no page answers: a mistyped report link still holds its token. */
export function isSecretPath(pathname: string): boolean {
  return (SECRET_ROUTE_ROOTS as readonly string[]).includes(firstSegment(pathname))
}
