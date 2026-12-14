// * The favicon route's edition-bound parts (app/api/favicon/route.ts). In the Community Edition's build
// * community/lib/favicon-edition.ts replaces this file.

/**
 * Whether FAVICON_UPSTREAM_URL must be set. In Cloud a missing value is a broken deployment: the route answers 503
 * and says so in the log, because a quiet 404 is how the old Google default hid for three weeks.
 */
export const FAVICON_UPSTREAM_REQUIRED = true

/**
 * The neutral glyph an email gets for a site with no icon (`fallback=email`). Fixed here, never from a request. Null
 * where no email is sent (the Community Edition's copy): the route then answers that case with its 404.
 */
export const EMAIL_FALLBACK_GLYPH: string | null = 'https://cdn.ciphera.net/email/summary-source-32x32.png'
