import type { Metadata } from 'next'

// * The Community Edition's replacement for lib/og.ts: no share cards. Cloud's cards are drawn by its marketing app and
// * served from its CDN; a self-hosted server has neither, so a shared link shows the page's title and description
// * alone, as a summary card. The same names as lib/og.ts, so every page's metadata reads this unchanged.

export type ShareCardKey = 'home' | 'demo' | 'share' | 'report'

/** A page's `openGraph.images`: none. */
export function shareCardImages(_key: ShareCardKey): NonNullable<NonNullable<Metadata['openGraph']>['images']> {
  return []
}

/** A page's `twitter` block: a summary card with the page's own words, and no account handle (the server's own). */
export function shareCardTwitter(
  _key: ShareCardKey,
  text: { title?: string; description?: string } = {}
): NonNullable<Metadata['twitter']> {
  return { card: 'summary', ...text }
}
