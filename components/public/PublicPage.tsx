'use client'

import DashboardSurface from '@/components/surfaces/DashboardSurface'
import FunnelDetailSurface from '@/components/surfaces/FunnelDetailSurface'
import FunnelsSurface from '@/components/surfaces/FunnelsSurface'
import JourneysSurface from '@/components/surfaces/JourneysSurface'
import PagesSurface from '@/components/surfaces/PagesSurface'
import SearchSurface from '@/components/surfaces/SearchSurface'
import { NotShared } from '@/components/public/states'
import { PaidSurface } from '@/components/public/edition'
import { resolvePublicRoute } from '@/components/public/routes'
import { useSiteScope } from '@/lib/scope/SiteScope'

/**
 * The page a public URL shows: the one place the segments under /demo and /share/<id> become
 * one of the product's page components (components/surfaces/*), the same ones /sites/<id>
 * renders. A page the scope does not share, an unknown address and every write route
 * (`funnels/new`, an edit) resolve to the not-shared state and never reach a surface.
 *
 * Every surface is imported here by name on purpose, or, for the paid pages, in this file's edition seam
 * (components/public/edition.tsx): __tests__/public-parity.test.ts fails when a component under
 * components/surfaces is rendered by neither, so a new surface cannot be added to the product and
 * forgotten by the demo.
 */
export default function PublicPage({ segments }: { segments: readonly string[] }) {
  const scope = useSiteScope()
  const route = resolvePublicRoute(segments)
  if (!route || !scope.pages.includes(route.page)) return <NotShared scope={scope} />

  switch (route.page) {
    case 'dashboard':
      return <DashboardSurface />
    case 'pages':
      return <PagesSurface />
    case 'journeys':
      return <JourneysSurface />
    case 'funnels':
      // Keyed by funnel: a different funnel is a different page, as it is under /sites/<id>.
      return route.funnelId ? <FunnelDetailSurface key={route.funnelId} funnelId={route.funnelId} /> : <FunnelsSurface />
    case 'performance':
    case 'uptime':
    case 'cdn':
      // The paid pages' surfaces, from the edition seam (components/public/edition.tsx): an edition without them never
      // lists their pages in a scope, so the not-shared state here is only a guard.
      return PaidSurface ? <PaidSurface page={route.page} /> : <NotShared scope={scope} />
    case 'search':
      return <SearchSurface />
    default: {
      const unreachable: never = route.page
      return unreachable
    }
  }
}
