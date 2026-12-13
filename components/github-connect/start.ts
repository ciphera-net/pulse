'use client'

// "Open a pull request", "Continue to GitHub", "Start again": 5.1 parks a request for the person and answers GitHub's
// authorise address, which the browser follows in the same tab (GitHub brings it back to Pulse's callback). An answer
// the screens can say (paused, a role without the permission, a limit) stands where the person pressed.
import { useCallback, useState } from 'react'
import { gitHubFailure, startGitHub, type GitHubFrom } from '@/lib/api/github-connect'
import { followGitHub } from './redirect'
import { writeFlow, type GitHubOutcome, type GitHubPlace } from './store'

/** The outcome a refused start shows. */
export function startOutcome(err: unknown): GitHubOutcome {
  const f = gitHubFailure(err)
  switch (f.kind) {
    case 'paused':
    case 'no_permission':
    case 'limited':
      return f.kind
    default:
      return 'unavailable'
  }
}

export function useStartGitHub(siteId: string, place: GitHubPlace) {
  const [starting, setStarting] = useState(false)
  const start = useCallback(async () => {
    setStarting(true)
    const from: GitHubFrom = place
    let redirect: string
    try {
      redirect = await startGitHub(siteId, from)
    } catch (err) {
      setStarting(false)
      writeFlow({ siteId, place, rid: null, from, outcome: startOutcome(err), opened: null })
      return
    }
    // Followed only when it is GitHub's own address (S11); the page then leaves, so the button stays busy.
    if (!followGitHub(redirect)) {
      setStarting(false)
      writeFlow({ siteId, place, rid: null, from, outcome: 'unavailable', opened: null })
    }
  }, [siteId, place])
  return { start, starting }
}
