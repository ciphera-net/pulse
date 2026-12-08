'use client'
// What a widget of a page shows when that page is not set up for the site, and how the gallery says so.
//   * In the widget: the tile keeps its sentence ("Search Console is not connected.") and gains ONE action at its foot,
//     drawn as the dashboard's chrome button, naming the step ("Connect Search Console"). The whole tile is already a
//     link to the page where that step is taken, so the action is part of that link, never a second control.
//   * In the gallery: the widget's row says "Not set up", and its preview says what the site needs first. It can
//     still be added.

import type { ReactNode } from 'react'
import { FunnelIcon, SearchIcon } from '@ciphera-net/facet'
import { EmptyState } from '@/components/ui/EmptyState'
import { FRAME_SURFACE } from '@/lib/dashboard/frame'
import { memberScope, scopeHref, useOptionalSiteScope, type SitePage } from '@/lib/scope/SiteScope'
import { useFunnels, useGSCStatus } from '@/lib/swr/dashboard'
import { PAID_SETUP, PAID_SETUP_HOOKS, paidSetupAction } from '@/components/dashboard/edition'

/** A widget's set-up step: the page it is taken on, and the words the tile and the gallery say. */
export interface SetupEntry { page: SitePage; icon: ReactNode; title: string; line: string; action: string; needs: string }

// * The paid pages' entries (uptime, CDN, page speed) come from the dashboard's edition seam: the Community Edition has
// * none.
export const SETUP: Record<string, SetupEntry> = {
  search: { page: 'search', icon: <SearchIcon />, title: 'No Search Console yet', line: 'Connect it to see the clicks Google sends this site.', action: 'Connect Search Console', needs: 'This site has not connected Search Console yet. The widget shows how to connect it.' },
  funnels: { page: 'funnels', icon: <FunnelIcon />, title: 'No funnels yet', line: 'A funnel shows how many visitors get from one step to the next.', action: 'Create a funnel', needs: 'This site has no funnel yet. The widget shows how to create one.' },
  ...PAID_SETUP,
}

/** True when the widget's page is not set up, false when it is, null while that is not known yet. */
function useGsc(siteId: string) { const { data } = useGSCStatus(siteId); return data ? !data.connected : null }
function useFun(siteId: string) { const { data } = useFunnels(siteId); return data ? data.length === 0 : null }
export type SetupRange = { start: string; end: string; period?: string }
type Range = SetupRange
const HOOKS: Record<string, (siteId: string, range?: Range) => boolean | null> = { search: useGsc, funnels: useFun, ...PAID_SETUP_HOOKS }

/** Renders `children(unset)` for a widget that has a setup step; nothing for one that has none. */
export function SetupState({ id, siteId, range, children }: { id: string; siteId: string; range?: Range; children: (unset: boolean) => React.ReactNode }) {
  const hook = HOOKS[id]
  if (!hook) return <>{children(false)}</>
  return <SetupProbe hook={hook} siteId={siteId} range={range}>{children}</SetupProbe>
}
function SetupProbe({ hook, siteId, range, children }: { hook: (siteId: string, range?: Range) => boolean | null; siteId: string; range?: Range; children: (unset: boolean) => React.ReactNode }) {
  const unset = hook(siteId, range)
  // Not known yet: the widget as it is (it draws its own loading state).
  return <>{children(unset === true)}</>
}

/**
 * The widget of a page the site has not set up: the ONE empty state Pulse has (ruling R57, components/ui/EmptyState:
 * the orange icon, a title, one line, the chrome action), as the Funnels and Journeys block draws "No funnels yet",
 * over the tile's own glass and fitted to a tile's height.
 */
export function SetupAction({ id, siteId }: { id: string; siteId: string }) {
  // A paid page's own action where this edition has one (Uptime and Performance before a site's first event).
  const tile = <SetupTile id={id} siteId={siteId} />
  return paidSetupAction(id, siteId, tile) ?? tile
}

/** The step the site has not taken, and the page where it is taken. */
function SetupTile({ id, siteId }: { id: string; siteId: string }) {
  const setup = SETUP[id]
  const scope = useOptionalSiteScope() ?? memberScope(siteId)
  if (!setup) return null
  return (
    <div className={`${FRAME_SURFACE} h-full overflow-hidden`} data-setup-action={id}>
      <EmptyState icon={setup.icon} title={setup.title} description={setup.line} action={{ label: setup.action, href: scopeHref(scope, setup.page) }} className="h-full gap-1.5 py-4" />
    </div>
  )
}

