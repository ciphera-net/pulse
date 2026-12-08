// * The Community Edition's replacement for lib/favicon-edition.ts. An icon service is optional here (an operator may
// * point FAVICON_UPSTREAM_URL at their own Sigil): without one every site is drawn by its monogram, a quiet 404 per
// * icon, and a summary email gets the neutral glyph from the server's own /assets copies (community/lib/cdn.ts).
export const FAVICON_UPSTREAM_REQUIRED = false

export const EMAIL_FALLBACK_GLYPH = '/assets/email/summary-source-32x32.png'
