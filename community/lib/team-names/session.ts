/**
 * The Community Edition's replacement for lib/team-names/session.ts: its types only.
 *
 * Cloud's session opens sealed names with the sign-in vault and loads Ciphera ID's packages; the Community Edition's
 * provider (community/lib/team-names/provider.tsx) reads a plain directory instead and needs no session. What stays is
 * the shape lib/team-names/hooks.ts reads, defined here without the sealing code, so the Community Edition's tree type-
 * checks with Cloud's file left out.
 */

import type { OpenedEmail, OpenedName } from '@/lib/ce/team-people'

export type TeamNamesStatus = 'loading' | 'locked' | 'cannot_open' | 'key_mismatch' | 'ready' | 'error'

export type TeamReadStatus = 'loading' | 'ready' | 'too_large' | 'unavailable' | 'error'

export interface TeamState {
  status: TeamReadStatus
  names: ReadonlyMap<string, OpenedName>
  memberIds: ReadonlySet<string> | null
  duplicates: ReadonlySet<string>
  emailStatus: TeamReadStatus
  emails: ReadonlyMap<string, OpenedEmail>
  emailDuplicates: ReadonlySet<string>
}

export interface TeamNamesSnapshot {
  status: TeamNamesStatus
  share: 'name' | 'none' | 'too_long' | null
  firstKey?: boolean
  teams: ReadonlyMap<string, TeamState>
}
