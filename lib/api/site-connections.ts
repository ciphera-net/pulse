// A site's live plugin connections (pulse-backend `GET /api/v1/sites/:id/connections` and
// `DELETE /api/v1/sites/:id/connections/:connection_id`): each is a WordPress install that connected through the plugin's
// "Connect to Pulse" and holds a status token. Both routes need `integrations.manage` and a site of the session's team.
// Ending one revokes its token; the plugin keeps the Pulse script on the site's pages, so counting goes on (R212, R217).
//
// The list is parsed, never cast. A shape this file does not know is an error the caller shows, not rows drawn from
// fields that are not there.
import apiRequest, { ApiError, type SendOptions } from './client'

/** The platforms a connection can come from. The server's list only grows, and each new one needs its own words. */
export type SiteConnectionPlatform = 'wordpress'

/** One live connection, as the server lists it. */
export interface SiteConnection {
  id: string
  platform: SiteConnectionPlatform
  /** The address that connected, in the form Pulse registers it. */
  host: string
  /** When the plugin connected (RFC 3339). */
  created_at: string
  /** When the plugin last asked for its status; null before it first did. */
  last_used_at: string | null
  /** The plugin's version when it connected, when it sent one. */
  plugin_version: string | null
}

/** What a revoke did: ended the connection, or found it already ended (by the plugin itself, or in another tab). */
export type SiteConnectionRevoke = 'ended' | 'already_ended'

const PLATFORMS: readonly SiteConnectionPlatform[] = ['wordpress']

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const absent = (v: unknown): boolean => v === null || v === undefined
const text = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)
const instant = (v: unknown): string | null => {
  const s = text(v)
  return s !== null && !Number.isNaN(Date.parse(s)) ? s : null
}

function unknownShape(what: string): never {
  throw new Error(`The site connections answer came in a shape this app does not know (${what}).`)
}

function parseConnection(raw: unknown): SiteConnection {
  if (!isRecord(raw)) return unknownShape('a connection that is not an object')
  const id = text(raw.id)
  const host = text(raw.host)
  const createdAt = instant(raw.created_at)
  if (!id || !host || !createdAt) return unknownShape('a connection without its id, host or date')
  if (!PLATFORMS.includes(raw.platform as SiteConnectionPlatform)) return unknownShape('an unknown platform')
  // These two are null (or left out) when there is nothing to say; a value of another kind is a shape this file does
  // not know.
  const lastUsedAt = absent(raw.last_used_at) ? null : instant(raw.last_used_at)
  if (lastUsedAt === null && !absent(raw.last_used_at)) return unknownShape('a last use that is not a date')
  const pluginVersion = absent(raw.plugin_version) ? null : text(raw.plugin_version)
  if (pluginVersion === null && !absent(raw.plugin_version)) return unknownShape('a plugin version that is not text')
  return {
    id,
    platform: raw.platform as SiteConnectionPlatform,
    host,
    created_at: createdAt,
    last_used_at: lastUsedAt,
    plugin_version: pluginVersion,
  }
}

/** Reads the list's answer, `{"connections": [...]}`, keeping the server's order (newest first). */
export function parseSiteConnections(raw: unknown): SiteConnection[] {
  if (!isRecord(raw) || !Array.isArray(raw.connections)) return unknownShape('no list of connections')
  return raw.connections.map(parseConnection)
}

/**
 * The site's live connections, newest first. Always the server's answer of now, past the client's two-second answer
 * cache: the list is read again right after a connection ends, and must not be the one read before it ended.
 */
export async function listSiteConnections(siteId: string): Promise<SiteConnection[]> {
  const raw = await apiRequest<unknown>(`/sites/${encodeURIComponent(siteId)}/connections`, { cache: 'no-store' })
  return parseSiteConnections(raw)
}

/**
 * Ends one connection (pass the Undo window's `keepalive` straight through: the request starts in this tick). The
 * server answers 404 `not_found` for a connection that has already ended, which leaves the site as the person wanted
 * it, so that answer is `already_ended` and not an error. Any other failure rejects.
 */
export function revokeSiteConnection(siteId: string, connectionId: string, send: SendOptions = {}): Promise<SiteConnectionRevoke> {
  return apiRequest<unknown>(`/sites/${encodeURIComponent(siteId)}/connections/${encodeURIComponent(connectionId)}`, {
    method: 'DELETE',
    keepalive: send.keepalive,
  }).then(
    () => 'ended' as const,
    (err: unknown) => {
      if (err instanceof ApiError && err.status === 404 && err.data?.error === 'not_found') return 'already_ended' as const
      throw err
    },
  )
}
