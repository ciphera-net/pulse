/**
 * HTTP client wrapper for API calls
 * Includes Request ID propagation for debugging across services
 */

import { authMessageFromStatus, AUTH_ERROR_MESSAGES, type SessionRefreshResult } from '@ciphera-net/facet'
import { generateRequestId, getRequestIdHeader, setLastRequestId } from '@/lib/utils/requestId'
import { env } from '@/lib/env'
import { READ_TRIES_MS } from '@/lib/edition'
import { logger } from '@/lib/utils/logger'

/** Request timeout in ms; network errors surface as user-facing "Network error, please try again." */
const FETCH_TIMEOUT_MS = 30_000

/**
 * A READ with no answer after this long is cancelled and sent once more (ruling R68, 16-11-2026). A read held on its
 * way to the API (measured that day: a realtime read reached the cluster 28 s after it was sent, while the same
 * browser's other reads got through, and the server then answered it in 0.7 s) otherwise ended in the error at 30 s.
 * The second try has the full FETCH_TIMEOUT_MS, so a read the server needs longer than 10 s for still lands; the
 * server stops the cancelled one with its request. A write is never sent twice.
 */
export const STALLED_READ_RETRY_MS = 10_000

/**
 * How long a READ that failed at once (no answer at all: the browser's TypeError) waits before its one more try
 * (18-11-2026). Measured that day: the edge answered 2.6 % of the API's requests with a 502 for an hour, every one a
 * failed CORS preflight the browser reports as a network error, and the dashboard showed "failed to load" for each.
 * A second try a moment later succeeds unless the next one fails too (0.07 % at that rate). A write is never sent twice.
 */
export const NETWORK_RETRY_DELAY_MS = 1_500

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** A failure with no answer at all: a refused connection, a failed preflight, a dropped network. Not an abort. */
function isNetworkFailure(e: unknown): boolean {
  return e instanceof TypeError
}

/**
 * One request with the client's timeouts. A GET the caller cannot cancel itself gets two tries: STALLED_READ_RETRY_MS,
 * then FETCH_TIMEOUT_MS, or the edition's own READ_TRIES_MS where it sets them (the Community Edition: one long try).
 * Anything else gets one try of FETCH_TIMEOUT_MS. A caller's own signal replaces the timeouts,
 * as it always has: that caller decides when the request ends.
 *
 * Any GET that fails AT ONCE with a network error is also sent once more after NETWORK_RETRY_DELAY_MS, with or
 * without a caller's signal (never once that signal has aborted). One such retry per request, on top of the stall
 * retry: a request that stalls and then fails at once still gets it, a request that keeps failing ends in the error.
 */
async function fetchWithTimeouts(url: string, init: RequestInit, method: string): Promise<Response> {
  const isRead = method === 'GET'
  let networkRetried = false
  const retryAfterNetworkFailure = async (e: unknown): Promise<boolean> => {
    if (!isRead || networkRetried || !isNetworkFailure(e) || init.signal?.aborted) return false
    networkRetried = true
    logger.warn(`pulse-api: a read failed with no answer and is sent again in ${NETWORK_RETRY_DELAY_MS / 1000}s`)
    await sleep(NETWORK_RETRY_DELAY_MS)
    return !init.signal?.aborted
  }

  if (init.signal) {
    for (;;) {
      try {
        return await fetch(url, init)
      } catch (e) {
        if (!(await retryAfterNetworkFailure(e))) throw e
      }
    }
  }

  const tries = isRead ? (READ_TRIES_MS ?? [STALLED_READ_RETRY_MS, FETCH_TIMEOUT_MS]) : [FETCH_TIMEOUT_MS]
  for (let i = 0; ; i++) {
    const controller = new AbortController()
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, tries[i])
    try {
      return await fetch(url, { ...init, signal: controller.signal })
    } catch (e) {
      clearTimeout(timer)
      if (timedOut && i < tries.length - 1) {
        logger.warn(`pulse-api: a read had no answer in ${tries[i] / 1000}s and is sent again`)
        continue
      }
      // A failure with no answer is sent once more with the same time budget, so the try index stays put.
      if (!timedOut && (await retryAfterNetworkFailure(e))) {
        i--
        continue
      }
      throw e
    } finally {
      clearTimeout(timer)
    }
  }
}

// Sourced from the Zod-validated env schema in lib/env.ts. The schema
// validates URL format at module load time and throws a structured error
// listing every problem if anything is missing or malformed. No runtime
// fallbacks — this replaces the 11-04-2026 outage-causing localhost
// fallbacks and the subsequent DIY requireEnv helper with the
// industry-standard @t3-oss/env-nextjs + Zod pattern.
export const API_URL = env.NEXT_PUBLIC_API_URL
export const ID_URL = env.NEXT_PUBLIC_ID_URL
export const APP_URL = env.NEXT_PUBLIC_APP_URL
export const ID_API_URL = env.NEXT_PUBLIC_ID_API_URL

export function getLoginUrl(redirectPath = '/auth/callback') {
  const redirectUri = encodeURIComponent(`${APP_URL}${redirectPath}`)
  return `${ID_URL}/login?client_id=pulse-app&redirect_uri=${redirectUri}&response_type=code`
}

export function getSignupUrl(redirectPath = '/auth/callback') {
  const redirectUri = encodeURIComponent(`${APP_URL}${redirectPath}`)
  return `${ID_URL}/signup?client_id=pulse-app&redirect_uri=${redirectUri}&response_type=code`
}

// * ============================================================================
// * CSRF Token Handling
// * ============================================================================

/**
 * Get CSRF token from the csrf_token cookie (non-httpOnly)
 * This is needed for state-changing requests to the Auth API
 */
function getCSRFToken(): string | null {
  if (typeof document === 'undefined') return null
  
  const cookies = document.cookie.split(';')
  for (const cookie of cookies) {
    const [name, value] = cookie.trim().split('=')
    if (name === 'csrf_token') {
      return decodeURIComponent(value)
    }
  }
  return null
}

/**
 * Check if a request method requires CSRF protection
 * State-changing methods (POST, PUT, DELETE, PATCH) need CSRF tokens
 */
function isStateChangingMethod(method: string): boolean {
  const stateChangingMethods = ['POST', 'PUT', 'DELETE', 'PATCH']
  return stateChangingMethods.includes(method.toUpperCase())
}

export class ApiError extends Error {
  status: number
  data?: Record<string, unknown>
  
  constructor(message: string, status: number, data?: Record<string, unknown>) {
    super(message)
    this.status = status
    this.data = data
  }
}

// * ============================================================================
// * The access token, held in memory (per-app sessions S3)
// * ============================================================================
// *
// * Pulse's session cookies are host-only on pulse.ciphera.net since S3, and the
// * API lives on a different host (pulse-api.ciphera.net), so no cookie can
// * carry the credential there any more. The browser holds the 15-minute access
// * token HERE — a module variable, never localStorage, never sessionStorage —
// * and sends it as `Authorization: Bearer`. It arrives from three places, all
// * same-origin: getSessionAction() on load (from the httpOnly pulse_access
// * cookie), the /api/auth/refresh route's body on every renewal, and the OAuth
// * exchange's return. A full page load starts empty and is re-primed by the
// * auth context before any data hook can fire.
// *
// * Stated trade, accepted by the owner 05-09-2026: a script injected into this
// * origin can read this value for its 15-minute life. It cannot read the
// * refresh token (httpOnly), and it cannot reach Warden or the ceremony.
let accessToken: string | null = null

/** Called by the auth context whenever a fresh token is known; null on sign-out. */
export function setAccessToken(token: string | null): void {
  accessToken = token && token.length > 0 ? token : null
}

/** Exposed for tests and the auth context; never persist what this returns. */
export function getAccessToken(): string | null {
  return accessToken
}

// * ============================================================================
// * The active team (Phase 2, PULSE-89), held in memory like the access token
// * ============================================================================
// *
// * Which team pulse-api answers a request for, sent as `X-Pulse-Team`. Never
// * persisted by this module — same rule as the access token above. The
// * durable copy is the `pulse_team` cookie (lib/auth/session-cookies.ts), a
// * PREFERENCE that survives a reload; this is what a running tab actually
// * sends. AuthProvider sets it from Pulse's own /me at init and after every
// * switch (lib/auth/switchOrganization.ts's activateTeam).
let activeTeam: string | null = null
const activeTeamListeners = new Set<() => void>()

/** Called by the auth context whenever the active team is known; null for none. */
export function setActiveTeam(id: string | null): void {
  const next = id && id.length > 0 ? id : null
  if (next === activeTeam) return
  activeTeam = next
  activeTeamListeners.forEach((listener) => listener())
}

/**
 * Be told when the team every request names changes (lib/hooks/useActiveTeam.ts). A team switch sets it before the
 * cache is cleared, so what is on screen can tell its own team's data from the next one's (01-12-2026).
 */
export function subscribeActiveTeam(listener: () => void): () => void {
  activeTeamListeners.add(listener)
  return () => { activeTeamListeners.delete(listener) }
}

/** Exposed for tests and the auth context; never persist what this returns. */
export function getActiveTeam(): string | null {
  return activeTeam
}

// * ============================================================================
// * Team recovery (Phase 2, PULSE-89)
// * ============================================================================
// *
// * pulse-api answers 403 { error, code } when a request's X-Pulse-Team names
// * a team the caller cannot use any more — missing header, not a member, or
// * the team was deleted. None of that is retryable on the SAME request (the
// * team named in the header is simply wrong), so the handler re-resolves the
// * active team for the NEXT one, fire-and-forget: it never blocks or changes
// * the outcome of the request that found the problem.
const TEAM_ERROR_CODES = new Set(['TEAM_REQUIRED', 'NOT_A_MEMBER', 'TEAM_DELETED'])
const TEAM_RECOVERY_THROTTLE_MS = 10_000

let teamRecoveryHandler: (() => Promise<void>) | null = null
let teamRecoveryInFlight: Promise<void> | null = null
let teamRecoveryLastRunAt = 0

/** Injected by the auth context; null on sign-out. */
export function setTeamRecoveryHandler(handler: (() => Promise<void>) | null): void {
  teamRecoveryHandler = handler
}

/** Single-flight and throttled to at most once per 10s — see the block comment above. */
function maybeRecoverTeam(): void {
  if (!teamRecoveryHandler || teamRecoveryInFlight) return
  const now = Date.now()
  if (now - teamRecoveryLastRunAt < TEAM_RECOVERY_THROTTLE_MS) return
  teamRecoveryLastRunAt = now
  const handler = teamRecoveryHandler
  teamRecoveryInFlight = handler()
    .catch(() => {
      // * Best-effort. A failed recovery leaves the active team as it was; the
      // * next team-shaped 403 tries again once the throttle window passes.
    })
    .finally(() => { teamRecoveryInFlight = null })
}

/** Fires team recovery when `body` is a team-shaped 403; never for `/auth/*`, which has no team at all. */
function maybeTriggerTeamRecovery(isAuthRequest: boolean, status: number, body: Record<string, unknown> | undefined): void {
  if (isAuthRequest || status !== 403) return
  const code = typeof body?.code === 'string' ? body.code : null
  if (code && TEAM_ERROR_CODES.has(code)) maybeRecoverTeam()
}

// * ============================================================================
// * Team readiness gate (Fix 1, PULSE-89 review)
// * ============================================================================
// *
// * On a full page load this module starts with NO active team — AuthProvider
// * resolves it only after loadSession()/getMe() finish, an async gap. A
// * component that fires a team-scoped pulse-api request into that gap sends
// * no `X-Pulse-Team`, gets back 403 TEAM_REQUIRED, and — unlike the recovery
// * handler above, which only fixes up the NEXT request — is never retried:
// * the request that hit the gap is already dead.
// *
// * This gate makes `apiRequest`'s first attempt (the 401 refresh-and-retry
// * inherits it for free: it runs later in the SAME call, after the first
// * attempt already waited) and `apiRequestBlob` wait for the team to be
// * KNOWN before dispatching anything, for every endpoint except the
// * user-scoped ones that must never wait on one — see isTeamGateExempt.
// *
// * Resolved by AuthProvider (lib/auth/context.tsx): the moment the team is
// * known, including "known to be none" for the zero-team provisioning flow,
// * and immediately when there is no session at all, so a marketing page or a
// * logged-out tab never waits on a team that will never arrive.
// * `markTeamResolved` is idempotent, so more than one resolution path may
// * call it without racing each other.
const TEAM_GATE_TIMEOUT_MS = 10_000

let teamGateResolved = false
let resolveTeamGate: (() => void) | null = null
let teamGatePromise: Promise<void> = new Promise<void>((resolve) => {
  resolveTeamGate = resolve
})
let teamGateTimeoutWarned = false

/** Resolves the gate. Idempotent — a second resolution path calling this is a no-op. */
export function markTeamResolved(): void {
  if (teamGateResolved) return
  teamGateResolved = true
  resolveTeamGate?.()
  resolveTeamGate = null
}

/** Test-only: re-arms the gate as if the module had just loaded. */
export function resetTeamGate(): void {
  teamGateResolved = false
  teamGateTimeoutWarned = false
  teamGatePromise = new Promise<void>((resolve) => {
    resolveTeamGate = resolve
  })
}

/**
 * `/me` and under it, `/notifications` and under it, `/public/*`, every
 * `/auth/*`, and Pulse's own `/organizations*`/`/invite-links*` (PULSE-92
 * Phase 5) — the endpoints that must never wait on a team. `/me` is what
 * RESOLVES the team, so making it wait on itself would deadlock every load;
 * `/notifications` and `/public/*` are user-scoped, not team-scoped; `/auth/*`
 * is id-backend, a different origin with no team concept at all.
 * `/organizations*`/`/invite-links*` name the team in the URL PATH and are
 * authorised from the caller's membership row there (build spec §3) — they
 * never read `X-Pulse-Team`, and several of them (creating a team, listing
 * the account's teams, accepting an invite to one it does not belong to yet)
 * run BEFORE any team is known at all.
 */
function isTeamGateExempt(endpoint: string): boolean {
  const path = endpoint.split('?')[0]
  return (
    path.startsWith('/auth') ||
    path === '/me' || path.startsWith('/me/') ||
    path === '/notifications' || path.startsWith('/notifications/') ||
    path.startsWith('/public/') ||
    path.startsWith('/organizations') ||
    path.startsWith('/invite-links')
  )
}

/**
 * Awaited once, near the top of `apiRequest`/`apiRequestBlob`, before either
 * touches a URL or a header. A gate may DELAY a request, never deadlock one:
 * past 10s it gives up, logs a warning once, and lets the request through
 * exactly as if no team were active — the same shape as any other missing-
 * team request, which the recovery handler above already knows how to heal
 * on the NEXT one.
 */
async function waitForTeamGate(): Promise<void> {
  if (teamGateResolved) return
  let timedOut = false
  await Promise.race([
    teamGatePromise,
    new Promise<void>((resolve) => {
      setTimeout(() => {
        timedOut = true
        resolve()
      }, TEAM_GATE_TIMEOUT_MS)
    }),
  ])
  if (timedOut && !teamGateResolved && !teamGateTimeoutWarned) {
    teamGateTimeoutWarned = true
    logger.warn('pulse-api: the active team did not resolve within 10s; proceeding without X-Pulse-Team')
  }
}

// * Shared refresh handler — injected by AuthProvider via setRefreshHandler().
// * Routes all 401 refresh attempts through useSessionRefresh's mutex,
// * preventing concurrent refresh calls that trigger token reuse detection.
// *
// * 🔴 It returns the DETAILED outcome, not a boolean. The distinction is
// * load-bearing here: a `{ transient: true }` refresh (network down, 5xx,
// * timeout) means the session MAY still be valid, so this path must not wipe
// * the cached user — collapsing it into `false` and clearing local state is
// * what logged users out on a wake-time blip. Only a definitive rejection
// * clears the cache. See @ciphera-net/facet refreshDetailed and
// * Infra/Auth/docs/audits/25-08-2026-lost-rotation-reuse-revocation-and-half-state-chrome.md §3.
let refreshHandler: (() => Promise<SessionRefreshResult>) | null = null

export function setRefreshHandler(handler: (() => Promise<SessionRefreshResult>) | null) {
  refreshHandler = handler
}

// * ============================================================================
// * Request Deduplication & Caching
// * ============================================================================

/** Cache TTL in milliseconds (2 seconds) */
const CACHE_TTL_MS = 2_000

/** Stores in-flight requests for deduplication */
interface PendingRequest {
  promise: Promise<unknown>
  timestamp: number
}
const pendingRequests = new Map<string, PendingRequest>()

/** Stores cached responses */
interface CachedResponse {
  data: unknown
  timestamp: number
}
const responseCache = new Map<string, CachedResponse>()

/**
 * Generate a unique key for a request based on endpoint and options
 *
 * 🔴 INCLUDES THE ACTIVE TEAM (Phase 2, PULSE-89) for anything that is not an
 * `/auth/*` request. X-Pulse-Team is now silently part of every pulse-api
 * request (see buildSessionHeaders below), so it must be part of the cache
 * key too — otherwise a team switch could be served the PREVIOUS team's GET
 * for up to CACHE_TTL_MS out of the 2s micro-cache, or dedupe against an
 * identical in-flight request that was actually answering for the old team.
 */
function getRequestKey(endpoint: string, options: RequestInit): string {
  const method = options.method || 'GET'
  const body = options.body || ''
  const team = endpoint.startsWith('/auth') || isPublicEndpoint(endpoint) ? '' : getActiveTeam() ?? ''
  return `${method}:${endpoint}:${body}:${team}`
}

/** `/public/*`: the anonymous surface, which no session header reaches (see buildSessionHeaders). */
function isPublicEndpoint(endpoint: string): boolean {
  return endpoint.startsWith('/public/')
}

/**
 * Clean up expired entries from pending requests and response cache
 */
function cleanupExpiredEntries(): void {
  const now = Date.now()

  // * Clean up stale pending requests (older than 30 seconds)
  for (const [key, pending] of pendingRequests.entries()) {
    if (now - pending.timestamp > 30_000) {
      pendingRequests.delete(key)
    }
  }

  // * Clean up stale cached responses (older than CACHE_TTL_MS)
  for (const [key, cached] of responseCache.entries()) {
    if (now - cached.timestamp > CACHE_TTL_MS) {
      responseCache.delete(key)
    }
  }
}

/**
 * Options for apiRequest. Extends the standard RequestInit with a skip-refresh
 * flag for OPAQUE endpoints: those are unauthenticated and a 401 means bad
 * password / require_2fa, NOT an expired access token — so the auto-refresh retry
 * must be skipped, otherwise it burns the single-use OPAQUE login state on a
 * pointless retry.
 */
/**
 * How a destructive action's request is sent (PUL-28). `keepalive: true` when
 * the Undo window is cut short by the page being hidden or left: the request
 * must reach fetch() in the same tick and survive the page (see apiRequest).
 */
export interface SendOptions {
  keepalive?: boolean
}

export interface ApiRequestOptions extends RequestInit {
  skipAuthRetry?: boolean // * Set to true to skip automatic refresh on 401
}

/**
 * Every header a session-authenticated request needs, layered onto whatever
 * the caller already set — the ONE place this is assembled, used by
 * `apiRequest`'s first attempt, its 401 refresh-and-retry, and
 * `apiRequestBlob` (previously three hand-written copies that could each
 * drift on their own).
 *
 * * `Authorization: Bearer` — the in-memory access token, unless the caller
 *   already set one (the OPAQUE transports pass their own).
 * * `X-CSRF-Token` on state-changing methods.
 * * `X-Pulse-Team` (Phase 2, PULSE-89) — the active team, ONLY for pulse-api
 *   requests. Never for `/auth/*`: id-backend's CORS does not allow this
 *   header, and sending it there would fail the preflight and break every ID
 *   call. Only when a team is actually active, and never overriding a
 *   caller-supplied `X-Pulse-Team`.
 */
function buildSessionHeaders(
  endpoint: string,
  method: string,
  base: Record<string, string>,
): Record<string, string> {
  const headers: Record<string, string> = { ...base }

  // * The public share surface takes no credential at all (PUL-34 Phase 2): /demo and
  // * /share/<id> read it whether or not the visitor is signed in, and a signed-in
  // * visitor's token and team must not travel with an anonymous read. A password
  // * unlock rides the share-session cookie, which `credentials: 'include'` still sends.
  if (isPublicEndpoint(endpoint)) return headers

  const bearer = getAccessToken()
  if (bearer && !headers['Authorization'] && !headers['authorization']) {
    headers['Authorization'] = `Bearer ${bearer}`
  }

  if (isStateChangingMethod(method)) {
    const csrfToken = getCSRFToken()
    if (csrfToken) headers['X-CSRF-Token'] = csrfToken
  }

  if (!endpoint.startsWith('/auth')) {
    const team = getActiveTeam()
    if (team && !headers['X-Pulse-Team'] && !headers['x-pulse-team']) {
      headers['X-Pulse-Team'] = team
    }
  }

  return headers
}

/**
 * Base API client with error handling, request deduplication, and short-term caching
 */
async function apiRequest<T>(
  endpoint: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  // * Team readiness gate (Fix 1, PULSE-89 review) — see waitForTeamGate. The
  // * 401 refresh-and-retry below runs later in this SAME call, so it inherits
  // * whatever this wait already resolved without waiting again.
  // *
  // * 🔴 A `keepalive` request is a confirmed action sent while the page is
  // * being hidden or left (the Undo window's commit, PUL-28). It must reach
  // * fetch() in THIS tick: any await in front of it, even on an
  // * already-resolved promise, yields to the browser, which may tear the page
  // * down before the request leaves. So once the gate has resolved (always,
  // * on a page where an action could be confirmed) it is skipped; the fetch
  // * below is the first expression of the request IIFE and runs synchronously.
  const sendInThisTick = options.keepalive === true && teamGateResolved
  if (!isTeamGateExempt(endpoint) && !sendInThisTick) {
    await waitForTeamGate()
  }

  // * Skip deduplication for non-GET requests (mutations should always execute),
  // * and for a GET that asked for `cache: 'no-store'`: its caller needs the server's
  // * answer now (a re-read after a 409), never one held for 2s or shared with a
  // * request that left before the change it is looking for.
  const method = options.method || 'GET'
  const shouldDedupe = method === 'GET' && options.cache !== 'no-store'

  if (shouldDedupe) {
    // * Clean up expired entries periodically
    if (pendingRequests.size > 100 || responseCache.size > 100) {
      cleanupExpiredEntries()
    }

    const requestKey = getRequestKey(endpoint, options)

    // * Check if we have a recent cached response (within 2 seconds)
    const cached = responseCache.get(requestKey)
    if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
      return cached.data as T
    }

    // * Check if there's an identical request in flight
    const pending = pendingRequests.get(requestKey)
    if (pending && Date.now() - pending.timestamp < 30000) {
      return pending.promise as Promise<T>
    }
  }

  // * Determine base URL
  const isAuthRequest = endpoint.startsWith('/auth')
  const baseUrl = isAuthRequest ? ID_API_URL : API_URL

  // * Handle legacy endpoints that already include /api/ prefix
  const url = endpoint.startsWith('/api/')
    ? `${baseUrl}${endpoint}`
    : `${baseUrl}/api/v1${endpoint}`

  // * Generate and store request ID for tracing
  const requestId = generateRequestId()
  setLastRequestId(requestId)

  const baseHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    [getRequestIdHeader()]: requestId,
  }

  // * Merge any additional headers from options
  if (options.headers) {
    const additionalHeaders = options.headers as Record<string, string>
    Object.entries(additionalHeaders).forEach(([key, value]) => {
      baseHeaders[key] = value
    })
  }

  // * Authorization, X-CSRF-Token, X-Pulse-Team — see buildSessionHeaders.
  // * `credentials: 'include'` stays for the transition: the ceremony's apex
  // * cookies still satisfy id-backend's CSRF pair on the /auth/* routes until
  // * S5 makes the ceremony host-only, and the browser still holds them.
  const headers = buildSessionHeaders(endpoint, method, baseHeaders)

  // * Create the request promise
  const requestPromise = (async (): Promise<T> => {
    let response: Response
    try {
      response = await fetchWithTimeouts(url, {
        ...options,
        headers,
        credentials: 'include', // * IMPORTANT: Send cookies
      }, method)
    } catch (e) {
      if (e instanceof Error && (e.name === 'AbortError' || e.name === 'TypeError')) {
        throw new ApiError(AUTH_ERROR_MESSAGES.NETWORK, 0)
      }
      throw e
    }

  if (!response.ok) {
    if (response.status === 401) {
      // * Attempt Token Refresh if 401
      if (typeof window !== 'undefined') {
        // * Skip token refresh for public endpoints (they use password auth, not session tokens)
        // * and for refresh requests themselves (prevent infinite loop). OPAQUE flows pass
        // * skipAuthRetry so a 401 never triggers a refresh that would burn single-use login state.
        if (!options.skipAuthRetry && !endpoint.includes('/auth/refresh') && !endpoint.includes('/public/') && refreshHandler) {
          const outcome = await refreshHandler()

          if (outcome.ok) {
            // * The renewal just primed a NEW access token; buildSessionHeaders
            // * reads getAccessToken() fresh, so the retry carries it automatically.
            const retryBase: Record<string, string> = {
              'Content-Type': 'application/json',
              [getRequestIdHeader()]: generateRequestId(),
            }
            if (options.headers) {
              Object.entries(options.headers as Record<string, string>).forEach(([key, value]) => {
                retryBase[key] = value
              })
            }
            const retryHeaders = buildSessionHeaders(endpoint, method, retryBase)
            const retryResponse = await fetch(url, {
              ...options,
              headers: retryHeaders,
              credentials: 'include',
            })

            if (retryResponse.ok) {
              // * Same 204 rule as the first attempt below: leave and
              // * remove-member answer with no body, and parsing it would
              // * report a change that happened as a failure.
              if (retryResponse.status === 204) {
                return undefined as T
              }
              return retryResponse.json()
            }
            const retryBody = await retryResponse.json().catch(() => ({}))
            maybeTriggerTeamRecovery(isAuthRequest, retryResponse.status, retryBody)
            throw new ApiError(authMessageFromStatus(retryResponse.status), retryResponse.status, retryBody)
          }

          // 🔴 Only a DEFINITIVE rejection clears the cached user. A transient
          // * refresh failure (network down, 5xx, timeout) is not a statement
          // * that the session is dead — wiping the cache on it is what turned a
          // * wake-time blip into a durable logged-out state that the auth
          // * context could never recover from. Leave the cache intact; the
          // * data fetch still fails now, but the session can come back.
          if (!outcome.transient) {
            localStorage.removeItem('user')
            setAccessToken(null)
            // * Fix 4 (PULSE-89 review): the active team must not survive the
            // * credential it was resolved for. Left set, the NEXT signed-in
            // * tab (or this one after a fresh login) could send a stale
            // * `X-Pulse-Team` for a team that belongs to nobody signed in now.
            setActiveTeam(null)
          }
          throw new ApiError(authMessageFromStatus(401), 401, { transient: outcome.transient })
        }
      }
    }

    const errorBody = await response.json().catch(() => ({}))

    // * Capture Retry-After header on 429 so callers can show precise timing, and on 503 so a read the server is not
    // * ready to answer yet (a range it is still preparing, lib/api/rangePreparing.ts) is asked again when it says.
    // * The API is on another origin in Cloud, where the header is readable only if the API exposes it.
    if (response.status === 429 || response.status === 503) {
      const retryAfter = response.headers.get('Retry-After')
      if (retryAfter) {
        errorBody.retryAfter = parseInt(retryAfter, 10)
      }
    }

    // * A team-shaped 403 (Phase 2, PULSE-89) triggers recovery for the NEXT
    // * request; this one still fails exactly as before.
    maybeTriggerTeamRecovery(isAuthRequest, response.status, errorBody)

    const message = authMessageFromStatus(response.status)
    throw new ApiError(message, response.status, errorBody)
  }

  if (response.status === 204) {
    return undefined as T
  }

  return response.json()
  })()

  // * Mutations invalidate the whole GET micro-cache once they land: an SWR
  // * revalidate fired right after a POST/PATCH could otherwise be served the
  // * pre-mutation body for up to CACHE_TTL_MS (the cancel/resume subscription
  // * flows hit exactly this window). The cache is a 2s dedupe aid, not state —
  // * dropping it wholesale on the rare mutation is free.
  if (method !== 'GET') {
    requestPromise
      .then((data) => {
        responseCache.clear()
        return data
      })
      .catch(() => {})
  }

  // * For GET requests, track the promise for deduplication and cache the result
  if (shouldDedupe) {
    const requestKey = getRequestKey(endpoint, options)

    // * Store in pending requests
    pendingRequests.set(requestKey, {
      promise: requestPromise as Promise<unknown>,
      timestamp: Date.now(),
    })

    // * Clean up pending request and cache the result when done
    requestPromise
      .then((data) => {
        // * Cache successful response
        responseCache.set(requestKey, {
          data,
          timestamp: Date.now(),
        })
        // * Remove from pending
        pendingRequests.delete(requestKey)
        return data
      })
      .catch(() => {
        // * Remove from pending on error too. Cleanup ONLY — callers hold
        // * requestPromise, not this bookkeeping chain, so re-throwing here
        // * minted a second, unawaited rejection that surfaced as a global
        // * "Uncaught (in promise)" the first time a routine GET 404'd
        // * (the page-preview absence path).
        pendingRequests.delete(requestKey)
      })
  }

  return requestPromise
}

/**
 * A binary download that carries the session, for endpoints that answer with a
 * file rather than JSON.
 *
 * 🔴 THIS EXISTS BECAUSE `fetch(url, { credentials: 'include' })` IS NOT
 * AUTHENTICATED ANY MORE. Since per-app sessions (S3) the credential is the
 * in-memory access token sent as a Bearer, and Pulse's cookies are host-only on
 * the app's own origin — so a hand-rolled fetch to pulse-api carries nothing the
 * API will accept. `downloadInvoicePDF` was written in April, when a cookie did
 * authenticate it, and returned 401 from the migration (05-09-2026) until this
 * was added on 14-09.
 *
 * It deliberately shares `apiRequest`'s rules — same base-URL resolution, same
 * Bearer, same ONE refresh-and-retry on a 401 — because a second, subtly
 * different auth path is how the first one rots. What it does NOT share is the
 * GET dedupe/cache (a download must always execute) and the JSON parse.
 *
 * The filename comes from the server's `Content-Disposition`, which it can only
 * read because the API sets `Access-Control-Expose-Headers` for it — the API is
 * a different origin, so without that the header is invisible here.
 */
export async function apiRequestBlob(
  endpoint: string,
  options: ApiRequestOptions = {},
): Promise<{ blob: Blob; filename: string | null }> {
  // * Team readiness gate (Fix 1, PULSE-89 review) — see waitForTeamGate.
  if (!isTeamGateExempt(endpoint)) {
    await waitForTeamGate()
  }

  const isAuthRequest = endpoint.startsWith('/auth')
  const baseUrl = isAuthRequest ? ID_API_URL : API_URL
  const url = endpoint.startsWith('/api/') ? `${baseUrl}${endpoint}` : `${baseUrl}/api/v1${endpoint}`
  const method = options.method || 'GET'

  const send = () => {
    // No Content-Type: this is a GET for bytes, and declaring JSON on it is a lie.
    const base: Record<string, string> = { [getRequestIdHeader()]: generateRequestId() }
    if (options.headers) {
      Object.entries(options.headers as Record<string, string>).forEach(([k, v]) => { base[k] = v })
    }
    // * buildSessionHeaders reads getAccessToken() itself, so the SECOND call
    // * (after a refresh) picks up the renewed token automatically.
    const headers = buildSessionHeaders(endpoint, method, base)
    return fetch(url, { ...options, headers, credentials: 'include' })
  }

  let response: Response
  try {
    response = await send()
  } catch {
    throw new ApiError(AUTH_ERROR_MESSAGES.NETWORK, 0)
  }

  if (response.status === 401 && typeof window !== 'undefined' && !options.skipAuthRetry && refreshHandler) {
    const outcome = await refreshHandler()
    if (outcome.ok) {
      try {
        response = await send()
      } catch {
        throw new ApiError(AUTH_ERROR_MESSAGES.NETWORK, 0)
      }
    }
  }

  if (!response.ok) {
    // The body is a file on success and JSON on failure — read the error, but
    // never let a non-JSON body turn a clean 4xx into a parse exception.
    const data = await response.json().catch(() => ({}))
    maybeTriggerTeamRecovery(isAuthRequest, response.status, data)
    const message = typeof data?.error === 'string' ? data.error : `Request failed (${response.status})`
    throw new ApiError(message, response.status, data)
  }

  const disposition = response.headers.get('Content-Disposition')
  const match = disposition?.match(/filename="?([^";]+)"?/i)
  return { blob: await response.blob(), filename: match?.[1] ?? null }
}

/**
 * A JSON request whose answer is read as it arrives (server-sent events: Analyst's streamed answers). It shares
 * `apiRequestBlob`'s rules: the same base URL, the same Bearer and team headers, the same ONE refresh-and-retry on a
 * 401, and no dedupe or cache. The caller reads the returned response's body; a failure before the stream starts
 * (any non-2xx) is read as JSON and thrown as an ApiError, so the caller's error sentences stay the same.
 */
export async function apiRequestStream(endpoint: string, options: ApiRequestOptions = {}): Promise<Response> {
  if (!isTeamGateExempt(endpoint)) {
    await waitForTeamGate()
  }

  const isAuthRequest = endpoint.startsWith('/auth')
  const baseUrl = isAuthRequest ? ID_API_URL : API_URL
  const url = endpoint.startsWith('/api/') ? `${baseUrl}${endpoint}` : `${baseUrl}/api/v1${endpoint}`
  const method = options.method || 'GET'

  const send = () => {
    const base: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      [getRequestIdHeader()]: generateRequestId(),
    }
    if (options.headers) {
      Object.entries(options.headers as Record<string, string>).forEach(([k, v]) => { base[k] = v })
    }
    // * buildSessionHeaders reads getAccessToken() itself, so the SECOND call
    // * (after a refresh) picks up the renewed token automatically.
    const headers = buildSessionHeaders(endpoint, method, base)
    return fetch(url, { ...options, headers, credentials: 'include' })
  }

  let response: Response
  try {
    response = await send()
  } catch (e) {
    if (options.signal?.aborted) throw e
    throw new ApiError(AUTH_ERROR_MESSAGES.NETWORK, 0)
  }

  if (response.status === 401 && typeof window !== 'undefined' && !options.skipAuthRetry && refreshHandler) {
    const outcome = await refreshHandler()
    if (outcome.ok) {
      try {
        response = await send()
      } catch (e) {
        if (options.signal?.aborted) throw e
        throw new ApiError(AUTH_ERROR_MESSAGES.NETWORK, 0)
      }
    }
  }

  if (!response.ok) {
    const data = await response.json().catch(() => ({}))
    maybeTriggerTeamRecovery(isAuthRequest, response.status, data)
    const message = typeof data?.error === 'string' ? data.error : `Request failed (${response.status})`
    throw new ApiError(message, response.status, data)
  }
  return response
}

export const authFetch = apiRequest
export default apiRequest
