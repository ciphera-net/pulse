'use client'

/**
 * The Community Edition's replacement for lib/team-names/provider.tsx.
 *
 * Cloud's provider opens names and addresses that each person's browser sealed for the others. A Community Edition
 * server keeps them readable (plan §9), so this provider reads the active team's plain directory
 * (lib/ce/team-people.ts) and hands lib/team-names/hooks.ts the same context: a snapshot that is `ready` as soon as the
 * directory answers, `myId`, `activeTeamId`, and the three actions (there is no key to reset; a retry and a name change
 * read the directory again). The hooks and their 12 consumers are unchanged.
 */

import { createContext, useCallback, useMemo, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import useSWR from 'swr'
import { useAuth } from '@/lib/auth/context'
import { isAuthedAppRoute } from '@/lib/auth/appRoutes'
import { fetchTeamPeople, plainTeamState } from '@/lib/ce/team-people'
import type { TeamNamesSnapshot } from '@/lib/team-names/session'

export interface TeamNamesContextValue {
  /** Null when no session runs: signed out, or not an app route. */
  snapshot: TeamNamesSnapshot | null
  myId: string | null
  activeTeamId: string | null
  reset(password: string): Promise<void>
  retry(): Promise<void>
  nameChanged(name: string): Promise<void>
}

export const TeamNamesContext = createContext<TeamNamesContextValue | null>(null)

export function TeamNamesProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const pathname = usePathname()
  const userId = user?.id ?? null
  const activeTeamId = user?.org_id ?? null
  const runs = !!userId && !!activeTeamId && !!pathname && isAuthedAppRoute(pathname)
  const { data, error, mutate } = useSWR(runs ? ['ce-team-people', activeTeamId] : null, () => fetchTeamPeople(activeTeamId as string), {
    revalidateOnFocus: false,
  })

  const snapshot = useMemo<TeamNamesSnapshot | null>(() => {
    if (!runs || !userId || !activeTeamId) return null
    if (error) return { status: 'error', share: null, teams: new Map() }
    if (!data) return { status: 'loading', share: null, teams: new Map() }
    const me = { userId, name: user?.display_name?.trim() || null, email: user?.email ?? null }
    return { status: 'ready', share: null, teams: new Map([[activeTeamId, plainTeamState(data, me)]]) }
  }, [runs, userId, activeTeamId, error, data, user?.display_name, user?.email])

  const reread = useCallback(async () => {
    await mutate()
  }, [mutate])

  const value = useMemo<TeamNamesContextValue>(
    () => ({
      snapshot,
      myId: userId,
      activeTeamId,
      reset: async () => {},
      retry: reread,
      nameChanged: async () => reread(),
    }),
    [snapshot, userId, activeTeamId, reread],
  )

  return <TeamNamesContext.Provider value={value}>{children}</TeamNamesContext.Provider>
}
