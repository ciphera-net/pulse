import { authFetch } from './client'

/**
 * GET /api/v1/me (Phase 2, PULSE-89) — pulse-backend's own answer to "who is
 * this and which teams do they belong to". This is the membership TRUTH:
 * Ciphera ID still mints the org_id/role claims in the access token (it stays
 * the writer of teams and memberships until Phase 5), but the dashboard's
 * active team is decided here, not by decoding that token.
 *
 * `name`/`slug` may be null — a membership that healed in from the token's
 * own claim (see the backend's tombstone-gated UpsertOrgMemberBySlug) can
 * arrive before the async push from Ciphera ID has filled them in.
 */
export interface MeTeam {
  id: string
  name: string | null
  slug: string | null
  role: string
  onboarding_completed_at: string | null
  /**
   * When the team's owner passed the plan step, the last step of a team's onboarding (R146): null until then. Not the
   * same fact as `onboarding_completed_at`, which the server stamps on the team's first site. Optional because no
   * server publishes it yet: absent reads as "not known", never as "not done" (components/setup-flow/plan-step.ts).
   */
  setup_completed_at?: string | null
  /**
   * Whether this person has been asked how the team heard about Pulse (R166): false only for the team's owner while the
   * team has no answer and was created after the question shipped, true for everyone else. Optional because an older
   * server does not send it: absent reads as "not known", and the setup then never asks
   * (components/setup-flow/heard-from.ts).
   */
  heard_from_asked?: boolean
  last_active_at: string | null
  joined_at: string
  /**
   * The feature flags that are ON for this person in this team (OPS-27): betas switched on per
   * team or per person, evaluated by pulse-backend. Read it through `useFeature` (lib/features.ts),
   * which picks the active team. Optional only so a response from an older backend reads as "no
   * betas" instead of crashing.
   */
  features?: string[]
}

/** One Pulse feature in beta, as pulse-backend lists it in internal/features/betas.json. */
export interface MeBeta {
  /** The Unleash flag, exactly as pulse-backend names it. */
  flag: string
  /** The feature as a person knows it. */
  name: string
}

export interface MeResponse {
  user_id: string
  teams: MeTeam[]
  default_team_id: string | null
  /**
   * Every Pulse feature in beta, in pulse-backend's order: its internal/features/betas.json, the one list of betas.
   * The same for every caller; whether a team HAS a beta is that team's `features`, which Unleash decides. Read it
   * through `useBetas` (lib/features.ts). Optional only so an answer from an older backend reads as "not known"
   * instead of crashing.
   */
  betas?: MeBeta[]
}

export async function getMe(): Promise<MeResponse> {
  return await authFetch<MeResponse>('/me')
}

/**
 * Pure: which team should be active, given what the browser already
 * preferred. `preferred` wins when it is still a real membership — a stale
 * cookie or an org_id from a token that has since lost its seat must not
 * outrank the server's own list. Falls back to the account's default team,
 * then to `null` when there is genuinely nothing (the zero-teams case the
 * auth context provisions a workspace for).
 */
export function pickActiveTeam(me: MeResponse, preferred: string | null | undefined): string | null {
  if (preferred && me.teams.some((t) => t.id === preferred)) return preferred
  return me.default_team_id ?? null
}

/** Pure: this account's role in `teamId`, or `null` when it is not a member. */
export function teamRole(me: MeResponse, teamId: string): string | null {
  return me.teams.find((t) => t.id === teamId)?.role ?? null
}
