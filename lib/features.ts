'use client'

import { useState } from 'react'
import useSWR, { type useSWRConfig } from 'swr'
import { getMe, type MeBeta, type MeResponse } from '@/lib/api/me'
import { useAuth } from '@/lib/auth/context'
import { useOptionalSiteScope } from '@/lib/scope/SiteScope'

/** The SWR key /me is cached under: useFeature reads it, setTeamFeatures writes it. */
export const ME_KEY = '/api/v1/me'
/**
 * Betas released to every team (Monday 07-12-2026) whose flag-out has not landed yet. Each is on everywhere, a public
 * page (the demo, a share link) included, without asking /me: the flag is on for everyone in Unleash, so /me would say
 * so for any team, and a public page has no team to ask about. A feature's flag-out removes its reads of the flag and
 * its name here, in the same change.
 */
export const RELEASED_FLAGS: ReadonlySet<string> = new Set([
  // The setup flow (Monday 14-12-2026, R3, R301). Merged only after Unleash has it on for everyone: before that the
  // server's setup routes answer 404 for a team without the flag, while this list would show it the new screens.
  'setup-flow',
  'new-search',
  'new-funnels',
  'bots-widget',
  'barry-watchers',
  'banner-install-check',
  'summary-lines',
  'send-to-developer',
  'monitoring-on-by-default',
  'daily-summary',
  'site-moments',
  // The Uptime module (Monday 14-12-2026, R56). Merged only after Unleash has it on for everyone: before that the
  // server's module routes answer 404 for a team without the flag, while this list would show it the module.
  'uptime-module',
])

// Feature flags for the ACTIVE team (OPS-27): the betas a team or a person has been given, switched
// on and off without a deploy. pulse-backend evaluates them and lists each team's on-flags in
// GET /api/v1/me (`teams[].features`); the browser never asks anything else.
//
// 🔴 THIS DECIDES WHAT THE SCREEN SHOWS, NOT WHAT IS ALLOWED. This repository is public, so a beta's
// screens are readable by anyone. Its API routes are closed on the server (pulse-backend's
// RequireFeature answers 404 while the flag is off). Gate the screen here AND the route there.
//
// Returns `null` until /me has answered, and stays `null` if it fails: render nothing for a gated
// screen until it is `true`, so a beta never flashes on and off and an error keeps it closed. A
// team switch needs no new request, because /me lists every team. A flag switched on while the
// page is open shows within 5 minutes (the dedupe window) or on the next load. A public page
// (/demo, a share link) offers no beta and asks nothing.
export function useFeature(flag: string): boolean | null {
  const { user } = useAuth()
  const isPublic = useOptionalSiteScope()?.mode === 'public'
  const released = RELEASED_FLAGS.has(flag)
  const { data } = useSWR(user && !isPublic && !released ? ME_KEY : null, () => getMe(), {
    revalidateOnFocus: false,
    dedupingInterval: 300_000,
  })
  if (released) return true
  if (isPublic || !user) return false
  if (!data) return null
  const team = data.teams.find((t) => t.id === user.org_id)
  return Boolean(team?.features?.includes(flag))
}

/**
 * `useFeature`, holding its last answer while /me is read again: `null` only before the first answer. A team switch
 * empties every cached read (lib/swr/org-switch.ts), so `useFeature` goes back to `null` for a moment, and a frame
 * chosen by a beta (the new team's screens in the app's own frame, R83) would unmount the page under it and flash.
 * The answer for the team switched to replaces the held one as soon as /me brings it.
 */
export function useSettledFeature(flag: string): boolean | null {
  const now = useFeature(flag)
  const [held, setHeld] = useState<boolean | null>(now)
  if (now !== null && now !== held) setHeld(now)
  return now ?? held
}

/**
 * Every Pulse feature in beta, in pulse-backend's order (/me's `betas`, from its internal/features/betas.json). The
 * list is the same for every team; whether the active team HAS a beta is useFeature. Read from the same cached /me,
 * so it asks nothing more, and a public page asks nothing.
 *
 * Returns `null` until /me has answered, when it fails, and when the answer carries no list it can read (betasOf): a
 * screen that names the betas leaves them out while it is `null`, so it never shows a list of its own making.
 */
export function useBetas(): readonly MeBeta[] | null {
  const { user } = useAuth()
  const isPublic = useOptionalSiteScope()?.mode === 'public'
  const { data } = useSWR(user && !isPublic ? ME_KEY : null, () => getMe(), {
    revalidateOnFocus: false,
    dedupingInterval: 300_000,
  })
  return data ? betasOf(data) : null
}

/**
 * Pure: /me's list of betas in its order, or `null` when it is not known: an answer from a backend older than the
 * list, or one whose list is not an array of `{ flag, name }` with both non-empty strings. One bad entry makes the
 * whole list unknown, so a screen leaves it out instead of naming part of it or printing "undefined".
 */
export function betasOf(me: MeResponse): readonly MeBeta[] | null {
  const list: unknown = me.betas
  return Array.isArray(list) && list.every(isBeta) ? list : null
}

function isBeta(entry: unknown): entry is MeBeta {
  if (typeof entry !== 'object' || entry === null) return false
  const { flag, name } = entry as Record<string, unknown>
  return typeof flag === 'string' && flag.trim() !== '' && typeof name === 'string' && name.trim() !== ''
}

/**
 * Writes one team's betas into the cached /me, as the server just answered them (the beta-features
 * switch, Settings → Beta), so every useFeature follows at once. Nothing is fetched: a /me read
 * straight after the switch can reach a server whose list is up to 15 s old. Before /me has
 * loaded there is nothing to update, and its first read brings the list.
 */
export function setTeamFeatures(mutate: ReturnType<typeof useSWRConfig>['mutate'], teamId: string, features: string[]) {
  void mutate<MeResponse>(
    ME_KEY,
    (me) => me && { ...me, teams: me.teams.map((t) => (t.id === teamId ? { ...t, features } : t)) },
    { revalidate: false },
  )
}
