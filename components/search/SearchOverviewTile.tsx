'use client'

// * The Search overview under the dashboard's blocks, and the Search widget (moved from
// * components/dashboard/bottom/OverviewTiles.tsx, whose tile frame it uses): Search Console and Bing are paid in the
// * self-hosted editions, so it lives with the feature and reaches the dashboard through its edition seam
// * (components/dashboard/edition.tsx).
import { SearchIcon } from '@ciphera-net/facet'
import { RailDelta } from '@/components/funnels/FunnelRail'
import { Sparkline } from '@/components/ui/sparkline'
import { Tile, blank, dash, loadingContext, loadingValue, type TileOwnProps } from '@/components/dashboard/bottom/OverviewTiles'
import { useGSCDailyTotals, useGSCOverview, useGSCStatus } from '@/lib/swr/dashboard'
import { formatCompactNumber } from '@/lib/utils/format'
import { pctChange } from '@/lib/utils/pctChange'

/** Search: clicks from Google against the range before, impressions and average position, and the daily trace. */
export function SearchTile({ siteId, dateRange }: TileOwnProps) {
  const { data: status, error: statusError } = useGSCStatus(siteId)
  const connected = status?.connected === true
  // Nothing is asked of a site with no connection: the read would only refuse.
  const { data: overview, error: overviewError } = useGSCOverview(connected ? siteId : '', dateRange.start, dateRange.end)
  const { data: daily } = useGSCDailyTotals(connected ? siteId : '', dateRange.start, dateRange.end)
  const series = (daily?.daily_totals ?? []).map((day) => day.clicks)
  const off = status !== undefined && !connected
  // On its way: the connection not known yet, or the range's figures not in, and nothing failed.
  const loading = !overview && !off && !statusError && !overviewError
  return (
    <Tile
      page="search"
      siteId={siteId}
      icon={SearchIcon}
      label="Search clicks"
      right={overview ? <RailDelta change={pctChange(overview.total_clicks, overview.prev_clicks)} /> : null}
      value={overview ? formatCompactNumber(overview.total_clicks) : loading ? loadingValue : dash}
      context={off
        ? 'Search Console is not connected.'
        : overview
          ? `${formatCompactNumber(overview.total_impressions)} impressions · position ${overview.avg_position.toFixed(1)}`
          : loading ? loadingContext : blank}
      floor={series.length > 1 ? (
        <Sparkline values={series} active={false} restHoverInk height={44} padBottom={2} className="absolute inset-x-0 bottom-0 z-0 h-12 w-full opacity-40 transition-opacity duration-base ease-apple group-hover:opacity-70" />
      ) : null}
    />
  )
}
