'use client'

import dynamic from 'next/dynamic'
import { useSite } from '@/lib/swr/dashboard'
import { displayDomain } from '@/lib/utils/displayDomain'
import { noVisitsNote, useFirstVisitGate } from '@/components/setup-flow/first-visit'
import AnalystEmpty from './AnalystEmpty'

// * The page and assistant-ui load with this route only: the rest of the dashboard never downloads them.
const AnalystPage = dynamic(() => import('./AnalystPage'), { ssr: false })

/**
 * Analyst (PUL-78), for every team since 16-11-2026. With the setup flow's beta, before the site's first visit the
 * route draws the page as a skeleton with the note every such page has (look E1, components/setup-flow/first-visit.tsx)
 * in place of the page: there is nothing to ask about yet, and the page is not even downloaded. It mounts fresh when
 * the first visit arrives.
 */
export default function AnalystRoute({ siteId }: { siteId: string }) {
  const { data: site } = useSite(siteId)
  const gate = useFirstVisitGate(siteId, site?.install_status)
  if (gate.before && site) {
    return <AnalystEmpty note={noVisitsNote('analyst', { siteId, domain: displayDomain(site), member: gate.member })} />
  }
  // Not known yet whether the site has had a visit: the page waits rather than draw a welcome it may take back.
  if (gate.pending) return null
  return <AnalystPage siteId={siteId} />
}
