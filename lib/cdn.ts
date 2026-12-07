// The CDN's addresses (cdn.ciphera.net). Its own module so the Community Edition, which serves its own copies of these
// images, replaces both answers in one place (community/lib/cdn.ts).
const CDN_BASE = process.env.NEXT_PUBLIC_CDN_URL || ''

export function cdnUrl(path: string): string {
  return `${CDN_BASE}${path}`
}

// Flags live at the CDN ORIGIN root, not the per-app prefix. Derive the origin from
// NEXT_PUBLIC_CDN_URL (e.g. https://cdn.ciphera.net/pulse -> https://cdn.ciphera.net);
// fall back to the known host so flags still load in local dev when the env is unset.
//
// Exported since 30-08-2026: the Visitors surface's brand marks live at
// /brands/ on the SAME origin root, for the same reason flags do — a finite,
// immutable, house-hosted asset set outside the app's cdnUrl() '/pulse' prefix.
// Two copies of this derivation would be two places to get the prefix wrong.
export function cdnOrigin(): string {
  const base = process.env.NEXT_PUBLIC_CDN_URL
  if (!base) return 'https://cdn.ciphera.net'
  try {
    return new URL(base).origin
  } catch {
    return 'https://cdn.ciphera.net'
  }
}
