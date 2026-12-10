/**
 * The Community Edition's stand-in for the `@ciphera-net/pulse-oauth` package (Cloud's sign-in through Ciphera ID),
 * which the community build loads in its place (next.config.ts, scripts/community-edition.mjs).
 *
 * A Community Edition server signs people in on its own `/login` page, so every "start a sign-in" or "start a sign-up"
 * goes there, and the pending-sign-in store (PKCE state for the round trip to Ciphera ID) holds nothing.
 * `isSiteHost` is the package's own rule, copied as it is: edition-neutral code (lib/setup/chosen-site.ts) uses it.
 */

import { peekReturnTarget } from '@/lib/auth/return-target'

/** A bare host name of at least two labels, lowercase, as the package defines it. */
const SITE_HOST = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/

export function isSiteHost(value: unknown): value is string {
  return typeof value === 'string' && SITE_HOST.test(value)
}

export const PENDING_MAX_AGE_MS = 0

export type PendingAuthAttempt = { state: string; codeVerifier: string; redirectUri: string }

export function rememberPendingAuth(_state: string, _codeVerifier: string, _redirectUri: string): void {}

export function claimPendingAuth(_state: string): PendingAuthAttempt | null {
  return null
}

export function forgetAllPendingAuth(): void {}

export function prunePendingAuth(): void {}

/** The package's PKCE parameters, re-exported by lib/api/oauth.ts. The shim never makes any. */
export interface OAuthParams {
  state: string
  codeVerifier: string
  codeChallenge: string
}

export async function generateOAuthParams(): Promise<never> {
  throw new Error('This server signs people in on its own sign-in page: there is no OAuth round trip.')
}

/** Sends the person to this server's sign-in page. */
export async function initiateOAuthFlow(_opts?: unknown): Promise<void> {
  if (typeof window === 'undefined') return
  window.location.href = '/login'
}

/**
 * A server is joined by invite. A "sign up" started from an invite's page (which remembers itself as the place to come
 * back to, app/join/[code]/page.tsx) opens the sign-in page on that invite's own one-step sign-up; any other goes to
 * the sign-in page.
 */
export async function initiateSignupFlow(_opts?: unknown): Promise<void> {
  if (typeof window === 'undefined') return
  const code = /^\/join\/([A-Za-z0-9]{12})$/.exec(peekReturnTarget() ?? '')?.[1]
  window.location.href = code ? `/login?invite=${code}` : '/login'
}
