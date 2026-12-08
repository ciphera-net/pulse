/**
 * The Community Edition's replacement for lib/env.ts (a file under community/ replaces the file at the same path in
 * the community build: next.config.ts, scripts/community-edition.mjs).
 *
 * One image serves every domain, so no address is baked in at build time. The keys are lib/env.ts's own, so its
 * importers read this unchanged:
 * - In the browser every address is the page's own origin: the dashboard, the API (`/api/v1/...`) and the account
 *   calls (`/api/v1/auth/...`, which the API client sends to the "ID" address) all share it.
 * - On the server, calls to the API go to PULSE_API_INTERNAL_URL (the API container's address, read at run time), and
 *   the app's own address is PUBLIC_URL, the one address an operator sets.
 * - There is no captcha service: the captcha address is never called in the community build.
 */

const inBrowser = typeof window !== 'undefined'

/** A server-side setting read at run time, without a trailing slash; `fallback` when it is not set. */
function serverSetting(name: 'PUBLIC_URL' | 'PULSE_API_INTERNAL_URL', fallback: string): string {
  const value = process.env[name]?.trim()
  return value ? value.replace(/\/+$/, '') : fallback
}

const appOrigin = inBrowser ? window.location.origin : serverSetting('PUBLIC_URL', 'http://localhost:3000')
const apiOrigin = inBrowser ? window.location.origin : serverSetting('PULSE_API_INTERNAL_URL', appOrigin)

export const env = {
  NEXT_PUBLIC_API_URL: apiOrigin,
  NEXT_PUBLIC_ID_URL: appOrigin,
  NEXT_PUBLIC_APP_URL: appOrigin,
  NEXT_PUBLIC_ID_API_URL: apiOrigin,
  NEXT_PUBLIC_CAPTCHA_API_URL: appOrigin,
} as const
