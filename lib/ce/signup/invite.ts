/**
 * An invite link's code and its team's name, for joining a Community Edition server by invite: the code rule and the
 * team look-up of the Pulse sign-up page (id-frontend lib/pulse-signup/invite.ts), asked of this server.
 *
 * The code is text in a URL, which anybody can write, so only a value that is exactly a code is ever used. The team's
 * name is the server's answer for that code (`GET /api/v1/invite-links/<code>`, the invitation page's own read), drawn
 * as text, never a value from the address. Every fault is "no name": the line under the title stays the step's own.
 */

const INVITE_CODE = /^[A-Za-z0-9]{12}$/

export function isInviteCode(value: unknown): value is string {
  return typeof value === 'string' && INVITE_CODE.test(value)
}

export const INVITE_LOOKUP_URL = '/api/v1/invite-links/'
export const INVITE_LOOKUP_TIMEOUT_MS = 3000
const TEAM_MAX = 120

export interface TeamLookupDeps {
  fetch: typeof fetch
  timeoutMs?: number
}

export async function lookUpTeam(code: string, deps: TeamLookupDeps): Promise<string | null> {
  if (!isInviteCode(code)) return null
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), deps.timeoutMs ?? INVITE_LOOKUP_TIMEOUT_MS)
  try {
    const res = await deps.fetch(`${INVITE_LOOKUP_URL}${encodeURIComponent(code)}`, {
      credentials: 'omit',
      signal: abort.signal,
    })
    if (!res.ok) return null
    const data = (await res.json()) as { organization_name?: unknown } | null
    const name = data && typeof data === 'object' ? data.organization_name : null
    if (typeof name !== 'string') return null
    const team = name.trim()
    return team && team.length <= TEAM_MAX ? team : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}
