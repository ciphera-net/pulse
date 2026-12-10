'use client'

// * The Uptime overview under the dashboard's blocks (moved from components/dashboard/bottom/OverviewTiles.tsx, whose
// * tile frame it uses): uptime monitoring is paid in the self-hosted editions, so it lives with the feature.
import { HeartbeatIcon } from '@ciphera-net/facet'
import { bucketFill, bucketState, fmtUptimePct, rangeAvgResponseMs } from '@/components/uptime/uptimeMetrics'
import { useUptimeStatus } from '@/lib/swr/dashboard'
import { Tile, dash, blank, loadingContext, loadingValue, type TileOwnProps } from '@/components/dashboard/bottom/OverviewTiles'

const STATE: Record<string, { word: string; dot: string }> = {
  operational: { word: 'Operational', dot: 'bg-green-400' },
  degraded: { word: 'Degraded', dot: 'bg-brand-orange' },
  down: { word: 'Down', dot: 'bg-red-400' },
  // The monitor ran and could not see the site (a bot check, a refusal): neither good nor bad, so a neutral dot.
  inconclusive: { word: "Couldn't check", dot: 'bg-neutral-500' },
}

interface Day { date: string; total_checks: number; successful_checks: number; failed_checks: number; degraded_checks: number; inconclusive_checks?: number }

/**
 * The Uptime page's candles (components/uptime/UptimePanel.tsx, its availability strip): one state bar a day, all
 * one height, in the page's own colours and by its own rule (bucketState and bucketFill, shared with the page). A
 * day with an outage is red, a day the monitor mostly could not see the site a neutral grey, a day with no check
 * the grid's grey, and every other day green at three quarters, full while the pointer is on the tile. A bar is
 * 72% of its slot, as on the page.
 */
function Candles({ days }: { days: Day[] }) {
  return (
    <svg className="absolute inset-x-6 bottom-4 z-0 h-10 w-[calc(100%-3rem)]" viewBox={`0 0 ${days.length} 1`} preserveAspectRatio="none" aria-hidden="true" data-candles="">
      {days.map((day, i) => {
        const state = bucketState({
          samples: day.total_checks,
          up: day.successful_checks,
          failed: day.failed_checks,
          degraded: day.degraded_checks,
          unseen: day.inconclusive_checks ?? 0,
        })
        const fill = bucketFill(state)
        return (
          <rect
            key={day.date}
            x={i + 0.14}
            y={0}
            width={0.72}
            height={1}
            fill={fill}
            className={state === 'up' ? 'opacity-75 transition-opacity duration-base ease-apple group-hover:opacity-100' : undefined}
            data-candle={state}
          />
        )
      })}
    </svg>
  )
}

export function UptimeTile({ siteId, dateRange, period }: TileOwnProps) {
  // The uptime read resolves ONE period on the server, All time (its rollup's own span). Every other view goes as the
  // days the dashboard resolved. The dashboard's token for them ("30d", "today", "24h") is a period this read does
  // not know: sent in place of the dates, it left the server to answer its default of 90 days, so the tile drew
  // three months under a dashboard that said Today (until 23-11-2026).
  const { data: uptime, error: uptimeError } = useUptimeStatus(siteId, dateRange.start, dateRange.end, period === 'all' ? 'all' : undefined)
  // On its way (a first load, or a new period: no old answer is kept since 08-12-2026), and nothing failed.
  const loading = !uptime && !uptimeError
  const monitors = uptime?.monitors ?? []
  // No monitor is not 100%: the read answers 100 with nothing to check, and the tile says there is no monitor.
  const none = !!uptime && (uptime.total_monitors === 0 || monitors.length === 0)
  const days: Day[] = monitors[0]?.daily_stats ?? []
  // The range's average as the Uptime page states it: a day the monitor never timed the site weighs nothing.
  const average = rangeAvgResponseMs(monitors[0]?.daily_stats ?? [])
  const ms = average === null ? null : Math.round(average)
  const state = uptime ? STATE[uptime.status] : null
  return (
    <Tile
      page="uptime"
      siteId={siteId}
      icon={HeartbeatIcon}
      label="Uptime"
      right={uptime && !none && state ? (
        <span className="flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-neutral-300">
          <span className={`h-1.5 w-1.5 rounded-full ${state.dot}`} aria-hidden="true" />
          {state.word}
        </span>
      ) : null}
      // Written as the Uptime page writes it: cut at two decimals, never rounded up, so a range with an outage
      // cannot read 100.00% here beside 99.99% on the page.
      value={loading ? loadingValue : !uptime || none ? dash : fmtUptimePct(uptime.overall_uptime)}
      context={!uptime
        ? (loading ? loadingContext : blank)
        : none
          ? 'This site has no monitor yet.'
          : `${uptime.total_monitors} monitor${uptime.total_monitors === 1 ? '' : 's'}${ms !== null ? ` · ${ms} ms on average` : ''}`}
      floor={!none && days.length > 0 ? <Candles days={days} /> : null}
    />
  )
}
