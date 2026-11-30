'use client'

import { ImportedCardNote } from '@/components/dashboard/ImportedCardNote'
import type { ImportedProvenance } from '@/lib/api/stats'
import type { ImportedDimension } from '@/lib/import/source-display'
import { useMemo, useState } from 'react'
import { getBrowserIcon, getOSIcon, getDeviceIcon } from '@/lib/utils/icons'
import { mergeSameRows } from '@/lib/dashboard/sameRows'
import { dimensionValueName } from '@/lib/dimensions/valueName'
import { Monitor } from '@phosphor-icons/react'
import { DeviceMobile } from '@phosphor-icons/react'
import CardEmptyState from '@/components/dashboard/CardEmptyState'
import { EmptyState } from '@/components/ui/EmptyState'
import { CardFooter, FRAME_CARD, FRAME_CARD_BODY, useDashboardFrame } from '@/lib/dashboard/frame'
import { useFullDimensionList, type FullListKind } from '@/lib/swr/dashboard'
import { type DimensionFilter } from '@/lib/filters'
import { DIMENSION_ROW, MetricRowStat, MetricUnitLabel, rowBarWidth } from '@/components/dashboard/MetricRowStat'
import { DimensionInfoTip } from '@/components/dashboard/MetricInfoTip'
import { CardPager, useCardPage } from '@/components/dashboard/CardPager'
import { CascadeGroup, CascadeRow, RowBar } from '@/components/dashboard/Cascade'
import { Switcher } from '@ciphera-net/facet'
import { SortHead, VISITORS_COLUMN, VISITORS_DESC, byVisitors, sortRows, type Sort } from '@/components/dashboard/SortHead'

interface TechSpecsProps {
  browsers: Array<{ browser: string; pageviews: number; visitors?: number; bounce_rate?: number | null; avg_duration?: number | null }>
  os: Array<{ os: string; pageviews: number; visitors?: number; bounce_rate?: number | null; avg_duration?: number | null }>
  devices: Array<{ device: string; pageviews: number; visitors?: number; bounce_rate?: number | null; avg_duration?: number | null }>
  screenResolutions: Array<{ screen_resolution: string; pageviews: number; visitors?: number; bounce_rate?: number | null; avg_duration?: number | null }>
  collectDeviceInfo?: boolean
  collectScreenResolution?: boolean
  siteId: string
  dateRange: { start: string, end: string }
  // True range totals — the F9 denominator; no totals → no percentages.
  totals?: { pageviews: number; visitors: number }
  // Active page filters, threaded into the full-list fetch (F14).
  filters?: string
  // False only on a customer's share link, whose public-scoped read is served no
  // full-list endpoints: the card paginates what its own payload carries. The demo
  // site is served them, so it keeps this on.
  memberFeatures?: boolean
  onFilter?: (filter: DimensionFilter) => void
  /** Realtime mode — an empty block reads the one realtime line (CardEmptyState). */
  live?: boolean
  /** Realtime mode's rolling window in minutes (PULSE-192): every list this card fetches on its own uses it instead of the dates. */
  liveMinutes?: number
  /** Each card's imported-history provenance, from the dashboard response (PULSE-118). */
  importedCards?: Record<string, ImportedProvenance>
}

type Tab = 'browsers' | 'os' | 'devices' | 'screens'

/** The dashboard's `imported_cards` key each tab reads (PULSE-118). */
const TAB_DIMENSION: Record<Tab, ImportedDimension> = { browsers: 'browser', os: 'os', devices: 'device', screens: 'screen_resolution' }

const TAB_TO_KIND: Record<Tab, FullListKind> = {
  browsers: 'browsers',
  os: 'os',
  devices: 'devices',
  screens: 'screen-resolutions',
}

// The full-list endpoints return rows keyed by their own dimension name; the
// card renders a unified { name, pageviews } shape.
type RawTechRow = { browser?: string; os?: string; device?: string; screen_resolution?: string; pageviews: number; visitors?: number; bounce_rate?: number | null; avg_duration?: number | null }
const RAW_NAME_KEY: Record<Tab, keyof RawTechRow> = {
  browsers: 'browser',
  os: 'os',
  devices: 'device',
  screens: 'screen_resolution',
}

const LIMIT = 7

const TAB_TO_DIMENSION: Record<string, string> = { browsers: 'browser', os: 'os', devices: 'device', screens: 'screen_resolution' }

/** What a row of a tab reads: its name with a capital, its own casing kept ("iOS"), as every page names it (lib/dimensions/valueName.ts). */
const rowName = (tab: Tab, name: string) => dimensionValueName(TAB_TO_DIMENSION[tab], name)

export default function TechSpecs({ browsers, os, devices, screenResolutions, collectDeviceInfo = true, collectScreenResolution = true, siteId, dateRange, totals, filters, memberFeatures = true, onFilter, live = false, liveMinutes, importedCards }: TechSpecsProps) {
  const frame = useDashboardFrame()
  const [activeTab, setActiveTab] = useState<Tab>('browsers')
  // In the frame the column's name sorts the rows, high to low and low to high (the Pages tab's device, R41).
  const [sort, setSort] = useState<Sort<'visitors'>>(VISITORS_DESC)
  // `names`: a row made of several stored names that read the same (lib/dashboard/sameRows.ts), what a press filters by.
  type TechItem = { name: string; names?: string[]; pageviews: number; visitors?: number; bounce_rate?: number | null; avg_duration?: number | null; icon: React.ReactNode }
  // A row reads its name with a capital (rowName). Stored names that read the same (`mobile` beside `Mobile`) are one row.
  const sameRows = (items: TechItem[], tab: Tab) => mergeSameRows(items, (item) => rowName(tab, item.name), (parts) => (parts.length > 1 ? { names: parts.map((part) => part.name) } : {}))


  // Filter out "Unknown" entries that result from disabled collection
  const filterUnknown = (items: Array<{ name: string; pageviews: number; icon: React.ReactNode }>) => {
    return items.filter(item => item.name && item.name !== 'Unknown' && item.name !== '')
  }

  const getRawData = () => {
    switch (activeTab) {
      case 'browsers':
        return browsers.map(b => ({ name: b.browser, pageviews: b.pageviews, visitors: b.visitors, bounce_rate: b.bounce_rate, avg_duration: b.avg_duration, icon: getBrowserIcon(b.browser) }))
      case 'os':
        return os.map(o => ({ name: o.os, pageviews: o.pageviews, visitors: o.visitors, bounce_rate: o.bounce_rate, avg_duration: o.avg_duration, icon: getOSIcon(o.os) }))
      case 'devices':
        return devices.map(d => ({ name: d.device, pageviews: d.pageviews, visitors: d.visitors, bounce_rate: d.bounce_rate, avg_duration: d.avg_duration, icon: getDeviceIcon(d.device) }))
      case 'screens':
        return screenResolutions.map(s => ({ name: s.screen_resolution, pageviews: s.pageviews, visitors: s.visitors, bounce_rate: s.bounce_rate, avg_duration: s.avg_duration, icon: <Monitor className="text-neutral-500" /> }))
      default:
        return []
    }
  }

  // Check if current tab is disabled by privacy settings
  const isTabDisabled = () => {
    if (!collectDeviceInfo && (activeTab === 'browsers' || activeTab === 'os' || activeTab === 'devices')) {
      return true
    }
    if (!collectScreenResolution && activeTab === 'screens') {
      return true
    }
    return false
  }

  // What is not collected for this site, in Pulse's one empty state (R57, 16-11-2026). The switches behind it left
  // settings by ruling (R2) and their stored values stay, so the block says what is off and offers no setting.
  const offState = (): { title: string; description: string } =>
    activeTab === 'screens'
      ? { title: 'Screen sizes are off', description: 'This site does not collect them.' }
      : { title: 'Browsers and devices are off', description: 'This site does not collect browsers, operating systems or devices.' }

  const rawData = getRawData()
  const data = sameRows(filterUnknown(rawData) as TechItem[], activeTab)
  const hasData = data && data.length > 0

  // The dashboard fan-out carries only the top 10 per dimension — when the
  // active tab overflows the card, fetch the full list once (same endpoint the
  // retired view-all modal used) and paginate it client-side.
  const wantsFullList = memberFeatures && !isTabDisabled() && data.length > LIMIT
  const { data: fullRaw } = useFullDimensionList<RawTechRow>(
    wantsFullList ? TAB_TO_KIND[activeTab] : null,
    siteId, dateRange?.start, dateRange?.end, 100, filters, liveMinutes,
  )

  const fullData: TechItem[] = useMemo(() => {
    const nameKey = RAW_NAME_KEY[activeTab]
    const iconFor = (name: string) =>
      activeTab === 'browsers' ? getBrowserIcon(name)
        : activeTab === 'os' ? getOSIcon(name)
          : activeTab === 'devices' ? getDeviceIcon(name)
            : <Monitor className="text-neutral-500" />
    return sameRows(filterUnknown((fullRaw ?? []).map(row => {
      const name = (row[nameKey] as string) ?? ''
      return { name, pageviews: row.pageviews, visitors: row.visitors, bounce_rate: row.bounce_rate, avg_duration: row.avg_duration, icon: iconFor(name) }
    })) as TechItem[], activeTab)
  }, [fullRaw, activeTab])

  // Gate on wantsFullList: stale hook-state from another range must never
  // outrank the fan-out rows (the frozen-blocks bug, 01-09-2026).
  const fetched = wantsFullList && fullRaw && fullData.length >= data.length ? fullData : data
  // Sorted before paging, so a page is a slice of the asked order. Ties keep the server's order; the bars still
  // measure against the largest row, whatever the order.
  const allData = frame ? sortRows(fetched, sort, byVisitors) : fetched
  const pageCount = Math.max(1, Math.ceil(allData.length / LIMIT))
  // Page state keys on the context: a tab/filter/range change reads as page 1,
  // and a shrinking list clamps at read time. In the frame a new order does too.
  const [page, setPage] = useCardPage(`${activeTab}|${filters ?? ''}|${dateRange?.start}|${dateRange?.end}|${liveMinutes ?? ''}${frame ? `|${sort.key}:${sort.dir}` : ''}`, pageCount)

  const displayedData = hasData ? allData.slice((page - 1) * LIMIT, page * LIMIT) : []
  const emptySlots = Math.max(0, LIMIT - displayedData.length)

  return (
    <div data-tour="dimension-card" data-tour-card="tech" className={frame ? FRAME_CARD : 'bg-card rounded-none p-6 h-full flex flex-col border border-border min-w-0'}>
      <div className="flex items-center justify-between mb-4">
        {/* One Facet Switcher for every dimension card (owner pick C0, 06-09-2026);
            the overflow wrapper keeps a narrow card scrollable, as the tab row was. */}
        <div className="min-w-0 overflow-x-auto scrollbar-hide pb-1">
          <Switcher
            size="sm"
            tone="solid"
            aria-label="Technology view"
            options={[
              { value: 'browsers', label: 'Browsers' },
              { value: 'os', label: 'OS' },
              { value: 'devices', label: 'Devices' },
              { value: 'screens', label: 'Screens' },
            ]}
            value={activeTab}
            onChange={(v) => setActiveTab(v as Tab)}
          />
        </div>
        <DimensionInfoTip tab={activeTab} className="ms-2 me-auto" />
        <div className="flex min-w-0 shrink items-center gap-1.5">
          {frame ? <SortHead columns={VISITORS_COLUMN} sort={sort} onSort={setSort} /> : <MetricUnitLabel />}
        </div>
      </div>

      <div className={frame ? FRAME_CARD_BODY : 'flex-1 min-h-[270px]'}>
        {isTabDisabled() ? (
          <EmptyState icon={<DeviceMobile />} {...offState()} className="h-full py-6" />
        ) : hasData ? (
          <CascadeGroup flipKey={`${activeTab}-${page}`} className="space-y-2">
            {displayedData.map((item, i) => {
              const dim = TAB_TO_DIMENSION[activeTab]
              const canFilter = onFilter && dim
              const barWidth = rowBarWidth(item, allData)
              const Row = canFilter ? 'button' : 'div'
              return (
                <CascadeRow key={item.name} index={i}>
                  <Row
                    {...(canFilter ? { type: 'button' as const, onClick: () => canFilter && onFilter({ dimension: dim, operator: 'is', values: item.names ?? [item.name] }) } : {})}
                    className={`interactive-row ${DIMENSION_ROW}${canFilter ? ' cursor-pointer' : ''}`}
                  >
                    <RowBar width={barWidth} index={i} />
                    <div className="relative flex-1 truncate text-white flex items-center gap-3">
                      {item.icon && <span className="text-lg">{item.icon}</span>}
                      <span className="truncate">{rowName(activeTab, item.name)}</span>
                    </div>
                    <MetricRowStat row={item} totals={totals} />
                  </Row>
                </CascadeRow>
              )
            })}
            {Array.from({ length: emptySlots }).map((_, i) => (
              <div key={`empty-${i}`} className="h-9 px-2 -mx-2" aria-hidden="true" />
            ))}
          </CascadeGroup>
        ) : (
          <CardEmptyState
            live={live}
            icon={<DeviceMobile />}
            kind="visits"
            fresh="Your visitors' browsers and devices are listed here."
          />
        )}
      </div>

      <CardFooter>
        <ImportedCardNote card={importedCards?.[TAB_DIMENSION[activeTab]]} dimension={TAB_DIMENSION[activeTab]} />
        <CardPager page={page} pageCount={pageCount} onPageChange={setPage} label={activeTab} />
      </CardFooter>
    </div>
  )
}
