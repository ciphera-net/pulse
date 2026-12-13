'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { rememberLastSite, markSessionEntered } from '@/lib/last-site'
import { gitHubReturnWaitsFor } from '@/lib/github-return'
import { GitHubReturnHandler } from '@/components/sites/github-edition'
import { useSite } from '@/lib/swr/dashboard'
import { SiteInAnotherTeam } from '@/components/sites/SiteInAnotherTeam'
import { isOtherTeamError } from '@/lib/api/siteErrors'
import { SiteScopeProvider, memberScope } from '@/lib/scope/SiteScope'

/**
 * The sites layout's client half. It no longer mounts the dashboard shell —
 * app/layout-content.tsx mounts ONE DashboardShell for every dashboard route,
 * site pages included, so a site page → settings navigation keeps the same
 * shell and the sidebar's highlight glides across it (settings tail, item 10,
 * 17-09-2026; before that the shell lived here for site pages and in
 * layout-content for everything else, and the boundary remounted it).
 *
 * What stays is what was only ever this layout's: remembering the site — and,
 * since PULSE-87, the one place a site from ANOTHER of the reader's teams is
 * recognised. That site answers 403 to every request, and each page used to fail
 * its own way (a skeleton forever, empty data that was not true, a Retry that
 * could never work). Deciding it here, above every page, means no page mounts
 * against a site the session cannot read, and a page added later cannot forget.
 * The site request is the SAME SWR key the pages use, so it costs nothing extra.
 * Every other failure (404, 5xx, network, a coded 403) is left to the page, which
 * states it.
 *
 * It also provides the MEMBER scope (PUL-34 Phase 2): the page bodies are surface
 * components shared with /demo and /share/<id>, and they read the site from the
 * scope, never from the path.
 */
export default function SiteLayoutShell({
  siteId,
  children,
}: {
  siteId: string
  children: React.ReactNode
}) {
  const { data: site, error } = useSite(siteId)
  const scope = useMemo(() => memberScope(siteId), [siteId])
  // * Back from GitHub (the GitHub App connection): the head script moved GitHub's values out of the address before
  // * anything was drawn (lib/github-return.ts); the handler hands them to the page the request was started on. It is
  // * mounted only when values wait for this site, so no other visit asks for anything more.
  const [githubReturn] = useState(() => gitHubReturnWaitsFor(siteId))
  // A site from another of the reader's teams (lib/api/siteErrors.ts says how it is recognised).
  const otherTeam = !site && isOtherTeamError(error)

  useEffect(() => {
    if (siteId) {
      sessionStorage.setItem('pulse_active_site', siteId)
      // * Feed the entry redirect ("/" → last-visited site) and spend this
      // * session's redirect, so a deep link into a site doesn't bounce the
      // * next "Your Sites" click straight back here. Both readers validate the
      // * id against the team's own sites, so remembering a site this session
      // * cannot read is harmless.
      rememberLastSite(siteId)
      markSessionEntered()
    }
  }, [siteId])

  // * After an in-place team switch the state unmounts under the reader's focus
  // * (they had just pressed "Switch to …"), which would drop focus to <body> with
  // * nothing announced. When the state gives way to the page, focus moves to the
  // * page's main region instead (review, 26-09-2026).
  const wasOtherTeam = useRef(false)
  useEffect(() => {
    if (otherTeam) {
      wasOtherTeam.current = true
      return
    }
    if (wasOtherTeam.current && site) {
      wasOtherTeam.current = false
      const frame = requestAnimationFrame(() => {
        const main = document.querySelector('main')
        if (!main) return
        if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1')
        main.focus({ preventScroll: true })
      })
      return () => cancelAnimationFrame(frame)
    }
  }, [otherTeam, site])

  if (otherTeam) {
    return <SiteInAnotherTeam siteId={siteId} />
  }
  return (
    <SiteScopeProvider scope={scope}>
      {githubReturn && GitHubReturnHandler && <GitHubReturnHandler siteId={siteId} />}
      {children}
    </SiteScopeProvider>
  )
}
