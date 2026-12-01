'use client'

import { useSyncExternalStore } from 'react'
import { getActiveTeam, subscribeActiveTeam } from '@/lib/api/client'

/**
 * The team every pulse-api request names right now (`X-Pulse-Team`), re-rendering when it changes. It changes at the
 * START of a team switch, before the cache is cleared and the user record follows, so a component still showing the
 * previous team's data can tell (`useAuth().user.org_id` moves only at the end). null before the team is resolved.
 */
export function useActiveTeam(): string | null {
  return useSyncExternalStore(subscribeActiveTeam, getActiveTeam, () => null)
}
