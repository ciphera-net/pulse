import { setActiveTeamAction } from '@/app/actions/auth'
import { setActiveTeam } from '@/lib/api/client'

// Initial resolution, recovery and manual switches share a queue. A late
// cookie write cannot overtake the following activation.
let teamActivationChain: Promise<void> = Promise.resolve()

function enqueueTeamChange(change: () => Promise<void>): Promise<void> {
  const run = teamActivationChain.then(change)
  // * Whatever `run` does, the NEXT caller's turn must still arrive — a
  // * rejection here must never propagate into the chain itself, or every
  // * activateTeam call after a failed one would wait forever. `run` itself
  // * is returned to THIS caller unmodified, so its own rejection is still
  // * visible to whoever awaits it.
  teamActivationChain = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

// When resolving a team at sign-in, this tab needs to know the team even
// if the preference cannot be persisted. The auth provider handles that
// failure and still finishes initialising the tab.
export function activateTeam(teamId: string | null): Promise<void> {
  return enqueueTeamChange(async () => {
    setActiveTeam(teamId)
    await persistTeam(teamId)
  })
}

async function persistTeam(teamId: string | null): Promise<void> {
  const result = await setActiveTeamAction(teamId)
  if (!result.success) throw new Error('Could not save the active team')
}

/**
 * Switch an existing session without navigating. While the cookie write
 * is pending the tab can still issue requests from the previous team's
 * cache. Keep its request header on that same team until the write succeeds.
 * A failed write leaves both untouched. On success refresh clears the cache
 * and refetches mounted keys under the new team.
 *
 * 🔴 Nothing cache-wide may run after `refresh()` — see lib/swr/org-switch.ts
 * for why a second purge empties the app.
 *
 * Callers decide what happens next. The top bar's switcher goes home; the
 * MCP consent page (/connect, PULSE-41) must NOT leave the page, because the
 * pending connection request lives in its URL and a navigation would strand
 * the assistant that is waiting on it.
 */
export async function switchOrganizationSession(orgId: string, refresh: () => Promise<void>): Promise<void> {
  await enqueueTeamChange(async () => {
    await persistTeam(orgId)
    setActiveTeam(orgId)
  })
  await refresh()
}
