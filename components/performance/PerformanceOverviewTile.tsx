'use client'

// * The Performance overview under the dashboard's blocks (moved from components/dashboard/bottom/OverviewTiles.tsx,
// * whose tile frame it uses): page speed is paid in the self-hosted editions, so it lives with the feature.
import { useEffect, useRef, useState } from 'react'
import { Gauge } from '@phosphor-icons/react'
import ScoreGauge from '@/components/performance/ScoreGauge'
import { usePerformanceConfig, usePerformanceLatest } from '@/lib/swr/dashboard'
import { Tile, type TileOwnProps } from '@/components/dashboard/bottom/OverviewTiles'

function ago(iso: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`
}

const DIAL = 80
const DIAL_GAP = 8
/**
 * The Performance page's four dials, as wide as the tile lets them be. A dial is the page's own at 80 px (forty
 * notches, the score in its band's colour), and four of them with their names need about 330 px. A tile is a third
 * of the page, which leaves a member on a laptop about 290 px, so the row measures itself and draws the same dial
 * smaller: scaled, not redrawn, so it is the page's dial at every width. The names are plain small text: spaced
 * like the page's own label, "Performance" and "Accessibility" ran into each other under dials of 61 px. Under
 * 1,280 px three tiles across leave no room for four named dials, so there the tile takes a row of its own
 * (DashboardBottom) and the dials keep to its left.
 */
function Dials({ dials }: { dials: [string, number | null][] }) {
  const row = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  useEffect(() => {
    const el = row.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const fit = () => setScale(Math.max(0.5, Math.min(1, (el.clientWidth - 3 * DIAL_GAP) / 4 / DIAL)))
    fit()
    const watch = new ResizeObserver(fit)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  return (
    <div ref={row} className="relative z-10 mt-2 grid max-w-[440px] grid-cols-4" style={{ columnGap: DIAL_GAP }} data-dials="">
      {dials.map(([name, score]) => (
        <div key={name} className="flex min-w-0 flex-col items-center gap-1" data-dial={name}>
          <div style={{ width: DIAL * scale, height: DIAL * scale }}>
            <div style={{ width: DIAL, height: DIAL, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
              <ScoreGauge score={score} label="" size={DIAL} />
            </div>
          </div>
          <span className="max-w-full text-center text-[11px] font-medium leading-[14px] text-neutral-400">{name}</span>
        </div>
      ))}
    </div>
  )
}

export function PerformanceTile({ siteId }: Pick<TileOwnProps, 'siteId'>) {
  const { data: latest } = usePerformanceLatest(siteId)
  const { data: config } = usePerformanceConfig(siteId)
  // The phone's check, as the Performance page opens on; a site checked on a desktop alone shows that one.
  const phone = latest?.checks.find((check) => check.strategy === 'mobile')
  const check = phone ?? latest?.checks.find((c) => c.strategy === 'desktop')
  const none = !!latest && !check
  // The page's four category scores, by its names and in its order.
  const dials: [string, number | null][] = [
    ['Performance', check?.performance_score ?? null],
    ['Accessibility', check?.accessibility_score ?? null],
    ['Best Practices', check?.best_practices_score ?? null],
    ['SEO', check?.seo_score ?? null],
  ]
  return (
    <Tile
      page="performance"
      siteId={siteId}
      className="sm:col-span-2 xl:col-span-1"
      icon={Gauge}
      label="Performance"
      right={check ? (
        <span className="shrink-0 text-[11px] text-neutral-500">checked {ago(check.checked_at)}</span>
      ) : null}
      floor={!latest ? null : none ? (
        <div className="relative z-10 flex flex-1 items-center pb-5 text-sm text-neutral-500" data-tile-context="">
          {config && !config.enabled ? 'Performance checks are off for this site.' : 'No check has run yet.'}
        </div>
      ) : (
        <Dials dials={dials} />
      )}
    />
  )
}
