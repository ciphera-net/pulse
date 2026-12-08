/**
 * The Community Edition's directory of a team's people (Community Edition plan §19): every member's name, and their
 * addresses for the team's owners and admins, read plainly from the server. Cloud seals the same facts browser to
 * browser (lib/team-names); the Community Edition keeps names and addresses readable on its own server (plan §9), so
 * the team-names hooks are fed from this instead (community/lib/team-names/provider.tsx).
 *
 * The duplicate rules are Cloud's own (lib/team-names/reconcile.ts, R65 and design §16.6), copied here because
 * reconcile.ts imports the sealing code, which the Community Edition does not carry.
 *
 * Server: GET /api/v1/organizations/:id/people (community build). `addresses` says whether the caller is an owner or
 * admin of the team right now, and only then does a person carry `email`; `former` marks a person who left within the
 * last twelve months (R75).
 */
import apiRequest from '@/lib/api/client'

export interface TeamPerson {
  user_id: string
  display_name: string
  email?: string
  former: boolean
}

export interface TeamPeople {
  people: TeamPerson[]
  addresses: boolean
}

export interface OpenedName {
  name: string
  former: boolean
}

export interface OpenedEmail {
  email: string
  former: boolean
}

/** Cloud's team state, field for field (lib/team-names/session.ts), filled from the plain directory. */
export interface PlainTeamState {
  status: 'ready'
  names: ReadonlyMap<string, OpenedName>
  memberIds: ReadonlySet<string>
  duplicates: ReadonlySet<string>
  emailStatus: 'ready' | 'unavailable'
  emails: ReadonlyMap<string, OpenedEmail>
  emailDuplicates: ReadonlySet<string>
}

export function fetchTeamPeople(teamId: string): Promise<TeamPeople> {
  return apiRequest<TeamPeople>(`/organizations/${encodeURIComponent(teamId)}/people`)
}

/** Cloud's key for comparing names (lib/crypto/team-names.ts `nameFoldKey`), as it is. */
export function nameFoldKey(name: string): string {
  return name.normalize('NFKC').toUpperCase().toLowerCase().normalize('NFKC').replace(/\s+/gu, ' ').trim()
}

/** The words Pulse writes itself where a person would go (R65); a name equal to one shows its id. */
export const PULSE_WORDS: ReadonlySet<string> = new Set(['You', 'Pulse', 'Teammate', 'Former teammate'].map(nameFoldKey))

/** People whose name equals someone else's, or one of Pulse's own words (R65); the person's own name counts. */
export function duplicateIds(names: ReadonlyMap<string, OpenedName>, own: { userId: string; name: string } | null): Set<string> {
  const byKey = new Map<string, string[]>()
  const add = (userId: string, name: string) => {
    const key = nameFoldKey(name)
    byKey.set(key, [...(byKey.get(key) ?? []), userId])
  }
  for (const [userId, opened] of names) add(userId, opened.name)
  if (own) add(own.userId, own.name)
  const out = new Set<string>()
  for (const [key, ids] of byKey) if (ids.length > 1 || PULSE_WORDS.has(key)) for (const id of ids) out.add(id)
  return out
}

/** People whose address equals another shown address, or this person's own (design §16.6). */
export function emailDuplicateIds(emails: ReadonlyMap<string, OpenedEmail>, own: { userId: string; email: string } | null): Set<string> {
  const byKey = new Map<string, string[]>()
  const add = (userId: string, email: string) => {
    const key = nameFoldKey(email)
    byKey.set(key, [...(byKey.get(key) ?? []), userId])
  }
  for (const [userId, opened] of emails) add(userId, opened.email)
  if (own) add(own.userId, own.email)
  const out = new Set<string>()
  for (const ids of byKey.values()) if (ids.length > 1) for (const id of ids) out.add(id)
  return out
}

/**
 * A team's state for the hooks: the signed-in person is left out (the surfaces say "You"), a person with no name is
 * left out of the names (shown by id, as in Cloud), and addresses appear only when the server sent them.
 */
export function plainTeamState(
  answer: TeamPeople,
  me: { userId: string; name: string | null; email: string | null },
): PlainTeamState {
  const names = new Map<string, OpenedName>()
  const emails = new Map<string, OpenedEmail>()
  const memberIds = new Set<string>()
  for (const p of answer.people) {
    if (!p.former) memberIds.add(p.user_id)
    if (p.user_id === me.userId) continue
    const name = p.display_name.trim()
    if (name) names.set(p.user_id, { name, former: p.former })
    if (answer.addresses && typeof p.email === 'string') emails.set(p.user_id, { email: p.email, former: p.former })
  }
  return {
    status: 'ready',
    names,
    memberIds,
    duplicates: duplicateIds(names, me.name ? { userId: me.userId, name: me.name } : null),
    emailStatus: answer.addresses ? 'ready' : 'unavailable',
    emails,
    emailDuplicates: emailDuplicateIds(emails, me.email ? { userId: me.userId, email: me.email } : null),
  }
}
