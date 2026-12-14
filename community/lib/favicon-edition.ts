// * The Community Edition's replacement for lib/favicon-edition.ts. An icon service is optional here (an operator may
// * point FAVICON_UPSTREAM_URL at their own Sigil): without one every site is drawn by its monogram, a quiet 404 per
// * icon.
export const FAVICON_UPSTREAM_REQUIRED = false

// * No glyph: the free edition sends no email, so `fallback=email` gets the dashboard's 404 (and the export ships no
// * email images).
export const EMAIL_FALLBACK_GLYPH: string | null = null
