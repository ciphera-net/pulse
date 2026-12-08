/**
 * The Community Edition's replacement for lib/cdn.ts. Pulse Cloud loads its images (the logo, the sign-up page's
 * horizon, brand and browser marks, country flags, setup art) from cdn.ciphera.net; a Community Edition server serves
 * its own copies under /assets/, laid out as the CDN is (Pulse's folder at /assets/pulse, the flags at /assets/flags),
 * so no page asks another host for anything (Community Edition plan §19, "Hosts"). The CE image carries the copies.
 */

export function cdnUrl(path: string): string {
  return `/assets/pulse${path}`
}

/** The CDN's root, for the sets outside Pulse's folder (flags, brands). */
export function cdnOrigin(): string {
  return '/assets'
}
