'use client'

import { useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { claimSiteHandoff, type SiteHandoff } from '@/lib/setup/chosen-site'
import { AddSitePage } from '@/components/setup-flow/AddSite'
import { useOrganization } from '@/lib/swr/organizations'

/**
 * `/setup/site`: a team's first site, part 5's add-site screen in the app's own frame (components/setup-flow/AddSite.tsx,
 * R56), with the "is ready" line when the team was just made on "Create a team" (R83, R85).
 *
 * "Just made" is in the address (`?ready=1`, CreateTeam.tsx) and the name is the active team's own record: nothing kept in
 * React state has to live through the team switch, which it did not on production (06-12-2026: the setup context's team
 * was empty by the time this page drew, so the line never showed).
 *
 * The site a sign-up could not add, with the reason (lib/setup/chosen-site.ts), is claimed here, once, and handed to the
 * screen, which says why the site was not added.
 */
export default function SetupSitePage() {
  const searchParams = useSearchParams()
  const { organization } = useOrganization()
  // `undefined` until claimed. Claimed in an effect, after the first draw: the record is removed on read, so a render
  // React throws away must not be the one that read it. React's development double mount runs the effect twice, and
  // the second finds nothing and keeps what the first found.
  const [handoff, setHandoff] = useState<SiteHandoff | null | undefined>(undefined)
  useEffect(() => {
    const found = claimSiteHandoff()
    setHandoff((claimed) => claimed ?? found)
  }, [])
  if (handoff === undefined) return null
  return <AddSitePage handoff={handoff} teamReady={searchParams.get('ready') === '1' && organization ? organization.name : null} />
}
