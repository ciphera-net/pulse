// The invitation's rules (R133, J1 "The sheet"; words R140): which role, which words for a link that no longer works,
// what a refused join means, and the team switch after joining, tried again before the page leaves (finding 5 of the
// round "Plan, done, invitations"). Pure but for `switchIntoTeam`, whose waits are passed in.
import type { InviteGoneReason } from '@/lib/api/invite-links'

export type InviteRole = 'member' | 'admin'

/** An invite link carries "admin" or "member" (pulse-backend's binding and its table's CHECK): anything else reads as a member. */
export function inviteRole(raw: string | null | undefined): InviteRole {
  return raw?.toLowerCase() === 'admin' ? 'admin' : 'member'
}

/** The role in full sentences, from the Team page's role lines (the round's section 5). */
export const ROLE_WORDS: Record<InviteRole, string> = {
  member: "As a member you see every site's stats and billing, and you can export stats. You can't change settings.",
  admin: 'As an admin you change sites, event names and connected services, and invite and remove people. You can see billing but not change it.',
}

/** The title of a link that no longer works (R140's "no uses left"). */
export const GONE_WORDS: Record<InviteGoneReason, string> = {
  expired: 'This invite link has expired',
  revoked: 'An admin turned this invite link off',
  exhausted: 'This invite link has no uses left',
}

/** What a refused join means for the sheet: the server's status read, never its words. */
export type JoinRefusal =
  | { kind: 'signin' }
  | { kind: 'member' }
  | { kind: 'gone'; reason: InviteGoneReason }
  | { kind: 'missing' }
  | { kind: 'refused' }

/**
 * Pure: a failed accept, by its status. A dead session (401) signs in and comes back; "already on this team" (409) is
 * the member's sheet; a link that stopped working meanwhile (410, 404) says so. Anything else (a server error, a
 * network failure, a deleted account) keeps the invite and its button, and says the join did not go through.
 */
export function joinRefusal(status: number | undefined, data: unknown, reasonOf: (raw: unknown) => InviteGoneReason): JoinRefusal {
  if (status === 401) return { kind: 'signin' }
  if (status === 409) return { kind: 'member' }
  if (status === 410) return { kind: 'gone', reason: reasonOf((data as { reason?: unknown } | null | undefined)?.reason) }
  if (status === 404) return { kind: 'missing' }
  return { kind: 'refused' }
}

/** The waits before the second and third try of a team switch that failed. */
export const SWITCH_RETRY_WAITS_MS = [400, 1200] as const

/**
 * Makes `teamId` this browser's team, trying again after each wait when the switch fails (its cookie write is a call to
 * the server). Answers whether it took; it never throws, and the last failure goes to `onFail`.
 */
export async function switchIntoTeam(
  activate: (teamId: string) => Promise<void>,
  teamId: string,
  { waits = SWITCH_RETRY_WAITS_MS, sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)), onFail }: { waits?: readonly number[]; sleep?: (ms: number) => Promise<void>; onFail?: (e: unknown) => void } = {},
): Promise<boolean> {
  let last: unknown
  for (let attempt = 0; attempt <= waits.length; attempt++) {
    if (attempt > 0) await sleep(waits[attempt - 1])
    try {
      await activate(teamId)
      return true
    } catch (e) {
      last = e
    }
  }
  onFail?.(last)
  return false
}
