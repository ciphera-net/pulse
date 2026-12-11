'use client'

// * The dashboard's parts that only some editions have: uptime monitoring, page speed, CDN monitoring, and Search Console
// * and Bing are paid in the self-hosted editions (Community Edition plan, D12; search since 10-12-2026). This file holds
// * Cloud's: their overview tiles, their gallery widgets and their set-up states. The Community Edition's build replaces
// * it with community/components/dashboard/edition.tsx, which has none, so none of this code reaches that build.
import type { ReactNode } from 'react'
import { Gauge } from '@phosphor-icons/react'
import { CloudUploadIcon, HeartbeatIcon, SearchIcon } from '@ciphera-net/facet'
import { CdnTile } from '@/components/cdn/CdnOverviewTile'
import { useInstallScriptAction } from '@/components/monitoring/StartsAtFirstEvent'
import { PerformanceTile } from '@/components/performance/PerformanceOverviewTile'
import { SearchTile } from '@/components/search/SearchOverviewTile'
import { UptimeTile } from '@/components/uptime/UptimeOverviewTile'
import { EmptyState } from '@/components/ui/EmptyState'
import { FRAME_SURFACE } from '@/lib/dashboard/frame'
import { useBunnyStatus, useGSCStatus, usePerformanceConfig, useSite, useUptimeStatus } from '@/lib/swr/dashboard'
import { useStartsAtFirstEvent } from '@/lib/swr/monitoring-default'
import type { FrameCtx, WidgetDef } from '@/components/dashboard/widgets/registry'
import type { SetupEntry, SetupRange } from '@/components/dashboard/widgets/setup'

/** The Search, Uptime and Performance overviews under the dashboard's blocks (components/dashboard/DashboardBottom.tsx). */
export { PerformanceTile, SearchTile, UptimeTile }

/** The paid features' gallery widgets, with the registry's own visibility rule (passed in: the registry imports this). */
export function paidWidgets(shown: (c: FrameCtx) => boolean): WidgetDef[] {
  return [
    {
      id: 'search', name: 'Search clicks', blurb: 'Clicks from Google, impressions and average position.', icon: SearchIcon, group: 'pages', sizes: ['s', 'm'], size: 's', shown,
      render: (c) => <SearchTile siteId={c.siteId} dateRange={c.dateRange} />,
    },
    {
      id: 'uptime', name: 'Uptime', blurb: 'Whether the site is up, and a bar for every day.', icon: HeartbeatIcon, group: 'pages', sizes: ['s', 'm'], size: 's', shown,
      render: (c) => <UptimeTile siteId={c.siteId} dateRange={c.dateRange} period={c.period} />,
    },
    {
      id: 'performance', name: 'Performance', blurb: 'The four scores of the last check on a phone.', icon: Gauge, group: 'pages', sizes: ['m'], size: 'm', shown,
      render: (c) => <PerformanceTile siteId={c.siteId} />,
    },
    {
      id: 'cdn', name: 'CDN', blurb: 'Bandwidth served, the share from cache, and requests.', icon: CloudUploadIcon, group: 'pages', sizes: ['s', 'm'], size: 's', shown,
      render: (c) => <CdnTile siteId={c.siteId} dateRange={c.dateRange} period={c.period} />,
    },
  ]
}

/** The paid pages' set-up steps (components/dashboard/widgets/setup.tsx). */
export const PAID_SETUP: Record<string, SetupEntry> = {
  search: { page: 'search', icon: <SearchIcon />, title: 'No Search Console yet', line: 'Connect it to see the clicks Google sends this site.', action: 'Connect Search Console', needs: 'This site has not connected Search Console yet. The widget shows how to connect it.' },
  uptime: { page: 'uptime', icon: <HeartbeatIcon />, title: 'No monitor yet', line: 'Add one to know the moment this site goes down.', action: 'Add a monitor', needs: 'This site has no uptime monitor yet. The widget shows how to add one.' },
  cdn: { page: 'cdn', icon: <CloudUploadIcon />, title: 'No CDN yet', line: 'Connect Bunny to see what its edge serves for this site.', action: 'Connect Bunny', needs: 'This site has not connected Bunny yet. The widget shows how to connect it.' },
  performance: { page: 'performance', icon: <Gauge />, title: 'Performance checks are off', line: "Turn them on to score this site's speed on a phone and a computer.", action: 'Turn on checks', needs: 'Performance checks are off for this site. The widget shows how to turn them on.' },
}

function useGsc(siteId: string) { const { data } = useGSCStatus(siteId); return data ? !data.connected : null }
function useBunny(siteId: string) { const { data } = useBunnyStatus(siteId); return data ? !data.connected : null }
// The same call as the Uptime tile's (OverviewTiles), so the two share one read.
function useUptime(siteId: string, range?: SetupRange) { const { data } = useUptimeStatus(siteId, range?.start, range?.end, range?.period === 'all' ? 'all' : undefined); return data ? data.total_monitors === 0 || !data.monitors?.length : null }
function usePerf(siteId: string) { const { data } = usePerformanceConfig(siteId); return data ? !data.enabled : null }

/** Whether each paid page is not set up for the site (true), is (false), or not known yet (null). */
export const PAID_SETUP_HOOKS: Record<string, (siteId: string, range?: SetupRange) => boolean | null> = { search: useGsc, cdn: useBunny, uptime: useUptime, performance: usePerf }

/**
 * The Uptime and Performance widgets of a site that has not sent its first event, in a team with the beta
 * monitoring-on-by-default (option A, picked 03-12-2026): the pages' own titles (StartsAtFirstEvent) and their one
 * action, with a line short enough for a tile. The gallery's preview is the tile itself, so it says the same.
 */
const STARTS_AT_FIRST_EVENT = {
  uptime: { title: 'Uptime monitoring turns on by itself', line: (domain: string) => `It starts as soon as ${domain} sends its first event.` },
  performance: { title: 'Performance checks turn on by themselves', line: (domain: string) => `They start as soon as ${domain} sends its first event.` },
} as const

/**
 * Uptime and Performance. In the beta, before the site's first event, each turns on by itself, so the tile says so and
 * offers the script's install (the pages' action, to the site's settings) instead of a step the site does not need.
 * While that is not known yet the tile holds its glass with nothing on it, so it never says "No monitor yet" and then
 * changes its mind. Anywhere else, and on a public page (useStartsAtFirstEvent answers "neither" there without a
 * read), it is the set-up tile above.
 */
function MonitoringSetupAction({ id, siteId, fallback }: { id: keyof typeof STARTS_AT_FIRST_EVENT; siteId: string; fallback: ReactNode }) {
  const { data: site } = useSite(siteId)
  const starts = useStartsAtFirstEvent(site)
  const action = useInstallScriptAction(siteId)
  if (starts === null) return <div className={`${FRAME_SURFACE} h-full overflow-hidden`} data-setup-action={id} aria-busy="true" />
  if (!starts[id] || !site) return <>{fallback}</>
  const words = STARTS_AT_FIRST_EVENT[id]
  return (
    <div className={`${FRAME_SURFACE} h-full overflow-hidden`} data-setup-action={id} data-starts-at-first-event="">
      <EmptyState icon={PAID_SETUP[id].icon} title={words.title} description={words.line(site.domain)} action={action} className="h-full gap-1.5 py-4" />
    </div>
  )
}

/** A paid page's own set-up action, or undefined to draw the common set-up tile (`fallback`). */
export function paidSetupAction(id: string, siteId: string, fallback: ReactNode): ReactNode | undefined {
  if (id === 'uptime' || id === 'performance') return <MonitoringSetupAction id={id} siteId={siteId} fallback={fallback} />
  return undefined
}
