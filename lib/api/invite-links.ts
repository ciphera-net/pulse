import { API_URL } from './client'
import type { InviteLinkInfo } from './organization'

/** Why a link no longer works, as the server names it (pulse-backend's 410 `reason`). */
export type InviteGoneReason = 'expired' | 'revoked' | 'exhausted'

/**
 * What the public look-up of an invite link says, told apart (finding 4 of the round "Plan, done, invitations"): the
 * link and its team, a link that no longer works and why, a link that does not exist, or no answer that can be read.
 * Only a 404 is "not found": a server error, the look-up's own limit (429) and a network failure leave the link
 * unchecked, and it may still work.
 */
export type InvitePreview =
  | { kind: 'ok'; info: InviteLinkInfo }
  | { kind: 'gone'; reason: InviteGoneReason }
  | { kind: 'missing' }
  | { kind: 'failed' }

const REASONS: readonly InviteGoneReason[] = ['expired', 'revoked', 'exhausted']

/** Pure: the reason a 410 names, or "expired" for one this page does not know (the link no longer works either way). */
export function goneReason(raw: unknown): InviteGoneReason {
  return REASONS.includes(raw as InviteGoneReason) ? (raw as InviteGoneReason) : 'expired'
}

/** Pure: a 200's body as an invite, or null when it lacks the team's id or name (an answer this page cannot show). */
export function inviteInfo(body: unknown): InviteLinkInfo | null {
  if (!body || typeof body !== 'object') return null
  const b = body as Record<string, unknown>
  if (typeof b.organization_id !== 'string' || b.organization_id === '') return null
  if (typeof b.organization_name !== 'string' || b.organization_name.trim() === '') return null
  return { ...(b as unknown as InviteLinkInfo), role: typeof b.role === 'string' ? b.role : 'member' }
}

/** Reads an invite link's public preview (no session needed) from Pulse's own route, and never throws. */
export async function getInviteLinkPreview(code: string): Promise<InvitePreview> {
  let res: Response
  try {
    res = await fetch(`${API_URL}/api/v1/invite-links/${encodeURIComponent(code)}`)
  } catch {
    return { kind: 'failed' }
  }
  if (res.status === 404) return { kind: 'missing' }
  if (res.status === 410) {
    const body: unknown = await res.json().catch(() => null)
    return { kind: 'gone', reason: goneReason((body as { reason?: unknown } | null)?.reason) }
  }
  if (!res.ok) return { kind: 'failed' }
  const info = inviteInfo(await res.json().catch(() => null))
  return info ? { kind: 'ok', info } : { kind: 'failed' }
}
