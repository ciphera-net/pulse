'use client'

// * The CDN widget (moved from components/dashboard/widgets/tiles.tsx, whose tile frame it uses): CDN monitoring is
// * paid in the self-hosted editions, so it lives with the feature.
import { CloudUploadIcon } from '@ciphera-net/facet'
import { RailDelta } from '@/components/funnels/FunnelRail'
import { Sparkline } from '@/components/ui/sparkline'
import { fmtBytes, fmtHitRate } from '@/components/cdn/cdnMetrics'
import { useBunnyDailyStats, useBunnyOverview, useBunnyStatus } from '@/lib/swr/dashboard'
import { formatCompactNumber } from '@/lib/utils/format'
import { pctChange } from '@/lib/utils/pctChange'
import { Tile, dash, blank, loadingContext, loadingValue, type Own } from '@/components/dashboard/widgets/tiles'

/** CDN: what the edge served in the range against the range before, the share served from cache, the daily trace. */
export function CdnTile({ siteId, dateRange, period }: Own) {
  const { data: status, error: statusError } = useBunnyStatus(siteId)
  const connected = status?.connected === true
  const { data: overview, error: overviewError } = useBunnyOverview(connected ? siteId : '', dateRange.start, dateRange.end, period)
  const { data: daily } = useBunnyDailyStats(connected ? siteId : '', dateRange.start, dateRange.end, period)
  const series = (daily?.daily_stats ?? []).map((d) => d.bandwidth_used)
  const off = status !== undefined && !connected
  // On its way: the connection not known yet, or the range's figures not in, and nothing failed.
  const loading = !overview && !off && !statusError && !overviewError
  return (
    <Tile
      page="cdn"
      siteId={siteId}
      icon={CloudUploadIcon}
      label="CDN bandwidth"
      right={overview ? <RailDelta change={pctChange(overview.total_bandwidth, overview.prev_total_bandwidth)} /> : null}
      value={overview ? fmtBytes(overview.total_bandwidth) : loading ? loadingValue : dash}
      context={off ? 'Bunny is not connected.' : overview ? `${fmtHitRate(overview.cache_hit_rate)} from cache · ${formatCompactNumber(overview.total_requests)} requests` : loading ? loadingContext : blank}
      floor={series.length > 1 ? (
        <Sparkline values={series} active={false} restHoverInk height={44} padBottom={2} className="absolute inset-x-0 bottom-0 z-0 h-12 w-full opacity-40 transition-opacity duration-base ease-apple group-hover:opacity-70" />
      ) : null}
    />
  )
}
