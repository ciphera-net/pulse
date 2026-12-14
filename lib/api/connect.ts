import { AUTH_ERROR_MESSAGES, authMessageFromStatus } from '@ciphera-net/facet'
import apiRequest, { API_URL, ApiError, type SendOptions } from '@/lib/api/client'

/**
 * The Pulse Analytics MCP consent API and Settings → Connected apps
 * (PULSE-41). pulse-backend is the OAuth authorization server for its own MCP
 * resource: an assistant sends the browser to `/connect?request=<id>`, and
 * this page approves or denies that request for ONE workspace and some of its
 * sites. Design: Pulse/docs/plans/24-09-2026-pulse-mcp-design.md §3.
 *
 * Every call here is Bearer-only on the server (threat model D-TM10): the
 * in-memory access token apiRequest attaches is what authorises it, so a
 * cross-site form cannot ride the session cookie into an approval.
 */

/**
 * A verified app's brand. pulse-backend names it ONLY from an identity it
 * checked (the CIMD host it fetched from, or a client registered in code) —
 * never from what an app says about itself, and never from the redirect host.
 */
export type ClientBrand = 'claude' | 'chatgpt' | 'cursor' | 'vscode'

/** What the consent screen may show about a pending request, and nothing about who started it. */
export interface ConnectRequest {
  client_name: string
  /**
   * true only for an app Pulse checked: a CIMD document fetched from its own
   * domain (claude.ai, chatgpt.com) or a client registered in code (Cursor).
   * false = it named itself when it registered (DCR).
   */
  client_verified: boolean
  /** The verified app's mark, derived server-side from its verified identity; null = draw a monogram. */
  client_brand: ClientBrand | null
  client_kind: 'cimd' | 'dcr' | 'preregistered'
  /** Where the approval is sent. Always shown: it is the one fact an app cannot fake. */
  redirect_host: string
  /** Every redirect is on this computer (127.0.0.1 / localhost): show the local-program warning. */
  loopback_only: boolean
  scope: string[]
  expires_at: string
}

export interface ConnectDecision {
  /** The assistant's redirect, built server-side with code (or error), state and iss. */
  redirect: string
}

/** The site scope a connection is approved for; mirrors api_keys' CHECK. */
export type ConnectScope =
  | { scope_all_sites: true; site_ids: [] }
  | { scope_all_sites: false; site_ids: string[] }

export const getConnectRequest = (requestId: string) =>
  apiRequest<ConnectRequest>(`/connect/requests/${encodeURIComponent(requestId)}`)

export const approveConnectRequest = (requestId: string, scope: ConnectScope) =>
  apiRequest<ConnectDecision>(`/connect/requests/${encodeURIComponent(requestId)}/approve`, {
    method: 'POST',
    body: JSON.stringify(scope),
  })

export const denyConnectRequest = (requestId: string) =>
  apiRequest<ConnectDecision>(`/connect/requests/${encodeURIComponent(requestId)}/deny`, {
    method: 'POST',
    body: '{}',
  })

export type ConnectionStatus = 'connected' | 'disconnected' | 'lapsed'

/** One connection, as Settings → Connected apps lists it. */
export interface Connection {
  id: string
  client_name: string
  client_verified: boolean
  client_brand: ClientBrand | null
  redirect_host: string
  /** Who connected it. Names come from the members list: pulse-backend holds ids only. */
  user_id: string
  scope_all_sites: boolean
  site_ids: string[]
  created_at: string
  /** null means never used — set only by an /mcp call, never by a token refresh. */
  last_used_at: string | null
  expires_at: string
  revoked_at: string | null
  revoked_reason: string | null
  status: ConnectionStatus
}

export const listConnectedApps = () =>
  // avatar_seeds (PUL-21): the stored avatar seeds of the people who connected
  // these apps, including anyone who has since left the team.
  apiRequest<{ connections: Connection[]; avatar_seeds?: Record<string, string> }>('/connected-apps')

export const disconnectApp = (connectionId: string, send: SendOptions = {}) =>
  apiRequest<unknown>(`/connected-apps/${encodeURIComponent(connectionId)}`, { method: 'DELETE', keepalive: send.keepalive })

/**
 * The server's refusal codes on approve, so the page can say what went wrong
 * in words rather than echo a status. `request_expired` is also what an
 * already-used or unknown request answers (T2: one answer for all three).
 */
export type ApproveError =
  | 'request_expired'
  | 'no_workspace'
  | 'no_sites'
  | 'invalid_scope'
  | 'invalid_site'
  | 'not_a_member'
  | 'site_scoped_role'
  | 'credential_limit_reached'
  | 'unavailable'
  | 'server_error'

// ─── A WordPress site's connection (the plugin's "Connect to Pulse") ──────────────────────────────────────────────
//
// The Pulse Analytics plugin for WordPress sends its administrator to pulse-api's /oauth/wordpress/authorize, which
// checks the request, parks it for 30 minutes and sends the browser to /connect?wordpress=<id>. The card there reads
// the request and either approves it or sends it back; the server builds the address the browser leaves for (the
// plugin's own admin page, with a one-time code or a reason). Contract: section 2 of
// Pulse/docs/plans/08-12-2026-wordpress-connect-build-design.md.
//
// Two of the four calls read no session at all (the preview and the way back): the id is the capability, so they
// send no credential of any kind. The other two are the session's, Bearer-only like the assistants' consent above,
// and the team they act for is the session's, never a field of the request.

/** What connecting would do for the session's team: the first of these that applies (the server decides). */
export type WordPressOutcome =
  | 'not_available'
  | 'not_public'
  | 'no_team'
  | 'pending_deletion'
  | 'taken'
  | 'yours'
  | 'new'
  | 'limit'
  | 'no_permission'

/** What the signed-out card may show: the address the plugin sent, and where the answer goes. */
export interface WordPressPreview {
  /** The site's address in the form Pulse registers it, or the address as sent when it is not public. */
  host: string
  /** The host of the plugin's admin page, where the answer goes, with its port when it has one. */
  return_host: string
  /** False for an address visitors cannot reach (a single name, localhost, an internal name, an IP address). */
  public: boolean
}

/** The request as the signed-in card reads it, for the session's team. */
export interface WordPressRequest {
  host: string
  return_host: string
  /** The session's team; null when the session has none (and for the two outcomes that need none). */
  team: { id: string; name: string } | null
  outcome: WordPressOutcome
  /** The team's own site at the address: only with `yours`. */
  site_id: string | null
  /** The plan's site limit: only with `limit`. */
  limit: { sites: number; agreed: boolean } | null
}

/** Why the browser goes back to WordPress without a connection: the plugin says it in its own words. */
export type WordPressCancelReason = 'cancelled' | 'taken' | 'limit' | 'pending_deletion' | 'no_permission' | 'not_public'

/** What Connect sends: the outcome the card showed, so the server refuses one that changed since (409). */
export type WordPressApproval =
  | { expect: 'new'; timezone: string }
  | { expect: 'yours'; site_id: string; timezone: string }

const OUTCOMES: readonly WordPressOutcome[] = ['not_available', 'not_public', 'no_team', 'pending_deletion', 'taken', 'yours', 'new', 'limit', 'no_permission']
/** The outcomes the server can reach without a team: the beta's check and the address's come before the team's. */
const TEAMLESS: readonly WordPressOutcome[] = ['not_available', 'not_public', 'no_team']

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)

function unknownShape(what: string): never {
  throw new Error(`The WordPress connect request answered in a shape this app does not know (${what}).`)
}

/** Reads a preview, or throws when it is not one. The answer is parsed, never cast. */
export function parseWordPressPreview(raw: unknown): WordPressPreview {
  if (!isRecord(raw)) return unknownShape('not an object')
  const host = text(raw.host)
  const returnHost = text(raw.return_host)
  if (!host || !returnHost) return unknownShape('no host')
  if (typeof raw.public !== 'boolean') return unknownShape('no public')
  return { host, return_host: returnHost, public: raw.public }
}

/** Reads the signed-in request, or throws when it is not one of its shapes. */
export function parseWordPressRequest(raw: unknown): WordPressRequest {
  if (!isRecord(raw)) return unknownShape('not an object')
  const host = text(raw.host)
  const returnHost = text(raw.return_host)
  if (!host || !returnHost) return unknownShape('no host')
  const outcome = raw.outcome
  if (typeof outcome !== 'string' || !OUTCOMES.includes(outcome as WordPressOutcome)) return unknownShape('an unknown outcome')
  const o = outcome as WordPressOutcome
  let team: WordPressRequest['team'] = null
  if (raw.team !== null && raw.team !== undefined) {
    const t = raw.team
    if (!isRecord(t) || !text(t.id) || typeof t.name !== 'string') return unknownShape('a team without its id')
    team = { id: t.id as string, name: t.name }
  }
  if (!team && !TEAMLESS.includes(o)) return unknownShape('an outcome that needs a team, without one')
  if (o === 'no_team' && team) return unknownShape('no team, with a team')
  let siteId: string | null = null
  if (o === 'yours') {
    siteId = text(raw.site_id)
    if (!siteId) return unknownShape('a site of yours without its id')
  }
  let limit: WordPressRequest['limit'] = null
  if (o === 'limit') {
    const l = raw.limit
    if (!isRecord(l) || typeof l.sites !== 'number' || !Number.isInteger(l.sites) || l.sites < 0 || typeof l.agreed !== 'boolean') {
      return unknownShape('a limit without its number')
    }
    limit = { sites: l.sites, agreed: l.agreed }
  }
  return { host, return_host: returnHost, team, outcome: o, site_id: siteId, limit }
}

function parseRedirect(raw: unknown): string {
  if (!isRecord(raw) || !text(raw.redirect)) return unknownShape('no address to go back to')
  return raw.redirect as string
}

/**
 * A call that carries no credential at all: no Bearer, no cookie, no team. Rejects as `apiRequest` does (an
 * `ApiError` with the status and the answer's body, status 0 when nothing answered), so a caller reads both alike.
 */
async function anonymousRequest(path: string, body?: unknown): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(`${API_URL}/api/v1${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      credentials: 'omit',
      cache: 'no-store',
      headers: body === undefined ? { Accept: 'application/json' } : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(AUTH_ERROR_MESSAGES.NETWORK, 0)
  }
  const parsed: unknown = await response.json().catch(() => null)
  if (!response.ok) throw new ApiError(authMessageFromStatus(response.status), response.status, isRecord(parsed) ? parsed : {})
  return parsed
}

const wordpressPath = (requestId: string) => `/connect/wordpress/requests/${encodeURIComponent(requestId)}`

/** The request as a signed-out visitor may see it (no credential). 404 `request_expired` for unknown, used or expired. */
export async function getWordPressPreview(requestId: string): Promise<WordPressPreview> {
  return parseWordPressPreview(await anonymousRequest(`${wordpressPath(requestId)}/preview`))
}

/** The request for the session's team, with what connecting would do there. */
export async function getWordPressRequest(requestId: string): Promise<WordPressRequest> {
  // * no-store: a re-read after a team switch or a 409 needs the server's answer now, never the client's 2 s copy.
  return parseWordPressRequest(await apiRequest<unknown>(wordpressPath(requestId), { cache: 'no-store' }))
}

/**
 * Connect. Answers the address to leave for (the plugin's page with a one-time code) and whether a site was created.
 * A `409 outcome_changed` carries the request as it reads now under `request` (see `outcomeChangedRequest`).
 */
export async function approveWordPressRequest(requestId: string, approval: WordPressApproval): Promise<{ redirect: string; created: boolean }> {
  const raw = await apiRequest<unknown>(`${wordpressPath(requestId)}/approve`, { method: 'POST', body: JSON.stringify(approval) })
  const redirect = parseRedirect(raw)
  if (!isRecord(raw) || typeof raw.created !== 'boolean') return unknownShape('no created')
  return { redirect, created: raw.created }
}

/** Send the request back to WordPress with a reason (no credential). Answers the address to leave for. */
export async function cancelWordPressRequest(requestId: string, reason: WordPressCancelReason): Promise<{ redirect: string }> {
  return { redirect: parseRedirect(await anonymousRequest(`${wordpressPath(requestId)}/cancel`, { reason })) }
}

/** The request a `409 outcome_changed` carries, or null when the error is not one. */
export function outcomeChangedRequest(err: unknown): WordPressRequest | null {
  if (!(err instanceof ApiError) || err.status !== 409 || err.data?.error !== 'outcome_changed') return null
  try {
    return parseWordPressRequest(err.data.request)
  } catch {
    return null
  }
}
