'use client'

// Back from GitHub on a site's page (`/sites/<id>`, the only page the callback sends a request to): the values the
// head script moved out of the address (lib/github-return.ts) go to the screens of the page the request was started
// on (R309). The request answers where (5.3's `from`, which needs no call to GitHub): Site settings for a request
// started there, the setup for one started in the setup while the setup is still this page. A site whose first visit
// came while the person was on GitHub has no setup on this page any more, so its screens move to Site settings too.
//
// Nothing is verified here: the screens send the verification in the person's own session (S1), from the page's
// memory, once (S17). Without the beta the values are dropped and nothing is sent.
import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { neverVisitedFrom } from '@/components/setup-flow/first-visit'
import { SETUP_FLOW_FLAG } from '@/components/setup-flow/flag'
import { readGitHubRequest, type GitHubFrom } from '@/lib/api/github-connect'
import { useFeature } from '@/lib/features'
import { useDataWindowRead, useInstallStatus, useSite } from '@/lib/swr/dashboard'
import { GITHUB_CONNECT_FLAG } from './flag'
import { takeGitHubReturn } from './return'
import { holdReturnValues, writeFlow, type GitHubPlace } from './store'

export function GitHubReturnHandler({ siteId }: { siteId: string }) {
  const beta = useFeature(GITHUB_CONNECT_FLAG)
  useEffect(() => {
    if (beta === false) takeGitHubReturn(siteId)
  }, [beta, siteId])
  if (beta !== true) return null
  return <ReturnRouter siteId={siteId} />
}

/** Pure: where the screens of a request that came back stand. */
export function placeFor(from: GitHubFrom | null, setupShown: boolean): GitHubPlace {
  return from === 'settings' || !setupShown ? 'settings' : 'setup'
}

function ReturnRouter({ siteId }: { siteId: string }) {
  const router = useRouter()
  // The setup stands on this page by the dashboard's own rule (components/setup-flow/first-visit.tsx): the setup
  // flow's beta, and no visit yet. The same reads as the page's, so nothing more is asked.
  const setupFlow = useFeature(SETUP_FLOW_FLAG)
  const { data: site } = useSite(siteId)
  const { data: install } = useInstallStatus(siteId)
  const history = useDataWindowRead(siteId, 'dashboard')
  const never = neverVisitedFrom(install?.install_status ?? site?.install_status, history.window, history.failed)
  const decided = setupFlow === false || (setupFlow === true && never !== null)
  const setupShown = setupFlow === true && never === true
  const done = useRef(false)

  useEffect(() => {
    if (!decided || done.current) return
    done.current = true
    const back = takeGitHubReturn(siteId)
    if (!back) return
    holdReturnValues(back.rid, back.values)
    void readGitHubRequest(siteId, back.rid)
      .then(
        (view) => view.from,
        () => null,
      )
      .then((from) => {
        const place = placeFor(from, setupShown)
        writeFlow({ siteId, place, rid: back.rid, from, outcome: null, opened: null })
        if (place === 'settings') {
          // Site settings opens on the site it is handed (components/settings/active-site.tsx).
          try {
            sessionStorage.setItem('pulse_active_site', siteId)
          } catch {
            // The settings page then opens on the team's first site, and the screens wait for this one.
          }
          router.push('/settings/site/general')
        }
      })
  }, [decided, setupShown, siteId, router])

  return null
}
