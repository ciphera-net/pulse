'use client'

import { GlobeHemisphereWest, Monitor, Target } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import { CompactNumber } from '@/components/ui/compact-number'
import { alpha3CountryName, dimensionValueName } from '@/lib/dimensions/valueName'
import { useGSCTopCountries, useGSCTopDevices, useGSCOpportunities } from '@/lib/swr/dashboard'
import { EmptyState } from '@/components/ui/EmptyState'
import { TermInfoTip } from '@/components/dashboard/MetricInfoTip'
import {
  RowBar,
  StandardMetrics,
  StandardHeader,
  CountryFlag,
  deviceIcon,
  Pagination,
  useClampPage,
  ViewBody,
  sortRows,
  SortHorizonNote,
  SORT_FETCH,
  barShares,
  formatCTR,
  formatPosition,
  type SortCol,
  type SortState,
} from './rowPrimitives'

// ---------------------------------------------------------------------------
// The three non-expandable views: Countries and Opportunities (paged) and
// Devices (three rows at most). Same row grammar as the query and page views: a
// proportional bar behind the label and plain grey figures. Opportunities carries
// its own columns, ordered by the server, the most clicks to gain first.
// ---------------------------------------------------------------------------

// 25 a page, as the Visitors list (03-12-2026).
const PAGE_SIZE = 25

interface RangeProps {
  siteId: string
  dateRange: { start: string; end: string }
}
interface SortProps {
  sort: SortState | null
  onSort: (col: SortCol) => void
}
interface PagedProps extends RangeProps, SortProps {
  page: number
  setPage: (p: number) => void
}

// A non-interactive row (bar + hover highlight, consistent with the grammar).
function StaticRow({ children, share }: { children: React.ReactNode; share: number }) {
  return (
    <div className="relative flex h-9 items-center px-3 transition-colors duration-fast ease-apple hover:bg-neutral-800/60">
      <RowBar share={share} />
      {children}
    </div>
  )
}

export function CountriesView({ siteId, dateRange, page, setPage, sort, onSort }: PagedProps) {
  const sorted = sort != null
  const { data, error, isLoading, mutate } = useGSCTopCountries(
    siteId, dateRange.start, dateRange.end,
    sorted ? SORT_FETCH : PAGE_SIZE,
    sorted ? 0 : page * PAGE_SIZE,
  )
  const allRows = data?.countries ?? []
  const rows = sorted ? sortRows(allRows, sort).slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE) : allRows
  const total = data?.total ?? 0
  useClampPage(page, PAGE_SIZE, sorted ? Math.min(total, SORT_FETCH) : total, !!data && !error, setPage)
  const shareOf = barShares(rows, sort)
  return (
    <>
      <StandardHeader label="Country" sort={sort} onSort={onSort} term="search_row_tables" />
      <ViewBody
        isLoading={isLoading}
        hasData={!!data}
        error={error}
        isEmpty={rows.length === 0}
        emptyNode={<EmptyState icon={<GlobeHemisphereWest />} title="No country data in this period" description="Country breakdowns appear once Search Console reports impressions by region." className="py-10" />}
        footer={
          <>
            {sorted && <SortHorizonNote total={total} label="countries" />}
            <Pagination page={page} pageSize={PAGE_SIZE} total={sorted ? Math.min(total, SORT_FETCH) : total} onPage={setPage} label="countries" />
          </>
        }
        onRetry={() => { void mutate() }}
      >
        {rows.map((row) => {
          // Search Console's alpha-3 code, named as every page names the country (lib/dimensions/valueName).
          const name = alpha3CountryName(row.country)
          return (
            <StaticRow key={row.country} share={shareOf(row)}>
              <span className="relative flex min-w-0 flex-1 items-center gap-2 text-sm text-white" title={name}>
                <CountryFlag alpha3={row.country} />
                <span className="truncate">{name}</span>
              </span>
              <StandardMetrics clicks={row.clicks} impressions={row.impressions} ctr={row.ctr} position={row.position} />
            </StaticRow>
          )
        })}
      </ViewBody>
    </>
  )
}

export function DevicesView({ siteId, dateRange, sort, onSort }: RangeProps & SortProps) {
  const { data, error, isLoading, mutate } = useGSCTopDevices(siteId, dateRange.start, dateRange.end)
  // * Three rows at most — the sort is purely local.
  const rows = sortRows(data?.devices ?? [], sort)
  const shareOf = barShares(rows, sort)
  return (
    <>
      <StandardHeader label="Device" sort={sort} onSort={onSort} term="search_row_tables" />
      <ViewBody
        isLoading={isLoading}
        hasData={!!data}
        error={error}
        isEmpty={rows.length === 0}
        emptyNode={<EmptyState icon={<Monitor />} title="No device data in this period" description="Device breakdowns appear once Search Console reports impressions by device." className="py-10" />}
        onRetry={() => { void mutate() }}
      >
        {rows.map((row) => {
          const Icon = deviceIcon(row.device)
          // Search Console writes a device in capitals ("DESKTOP"): read as Pulse stores one, named as the dashboard names it.
          const label = dimensionValueName('device', row.device.toLowerCase())
          return (
            <StaticRow key={row.device} share={shareOf(row)}>
              <span className="relative flex min-w-0 flex-1 items-center gap-2 text-sm text-white">
                <Icon className="h-4 w-4 shrink-0 text-neutral-400" />
                <span className="truncate">{label}</span>
              </span>
              <StandardMetrics clicks={row.clicks} impressions={row.impressions} ctr={row.ctr} position={row.position} />
            </StaticRow>
          )
        })}
      </ViewBody>
    </>
  )
}

const OPP = { position: 'w-14', impressions: 'sm:w-24', clicks: 'w-16', gain: 'w-20' } as const

/**
 * Searches just off the first page, the most clicks to gain first (03-12-2026, R170). Could gain is the clicks a search
 * would get at the click rate this site gets in the top three places, less what it gets now, from the server, which
 * orders and pages the list by it. Without that rate (fewer than 100 impressions in the top three places) the server
 * sends no Could gain and orders by impressions, and the line above the list says why. It was "Potential", 8.5% of
 * impressions for every search, an orange "→ 53".
 */
export function OpportunitiesView({ siteId, dateRange, page, setPage }: RangeProps & { page: number; setPage: (p: number) => void }) {
  const { data, error, isLoading, mutate } = useGSCOpportunities(siteId, dateRange.start, dateRange.end, PAGE_SIZE, page * PAGE_SIZE)
  const rows = data?.opportunities ?? []
  const total = data?.total ?? 0
  useClampPage(page, PAGE_SIZE, total, !!data && !error, setPage)
  const rate = data?.top_click_rate ?? null
  // The bar follows the figure the list is ordered by, as on every other list.
  const barOf = (r: (typeof rows)[number]) => (rate != null ? r.could_gain ?? 0 : r.impressions)
  const maxBar = Math.max(...rows.map(barOf), 0)
  return (
    <>
      <p className="flex items-center gap-1 border-b border-border px-3 py-2.5 text-xs text-neutral-500">
        <span>
          {!data
            ? 'These searches rank just off the first page.'
            : rate != null
              ? `These searches rank just off the first page, the most clicks to gain first. Could gain uses this site's click rate in the top three places, ${formatCTR(rate)} in this period.`
              : 'These searches rank just off the first page, the most impressions first. Could gain needs at least 100 impressions in the top three places in the period, and this site has fewer.'}
        </span>
        <TermInfoTip term="search_opportunities" />
      </p>
      <div className="flex h-8 items-center border-b border-border px-3 text-xs text-neutral-500">
        <span className="min-w-0 flex-1">Query</span>
        <div className="ml-3 flex shrink-0 items-center gap-3">
          <span className={cn(OPP.position, 'text-right')}>Position</span>
          <span className={cn('hidden sm:inline-block', OPP.impressions, 'text-right')}>Impressions</span>
          <span className={cn(OPP.clicks, 'text-right')}>Clicks</span>
          <span className={cn(OPP.gain, 'text-right')}>Could gain</span>
        </div>
      </div>
      <ViewBody
        isLoading={isLoading}
        hasData={!!data}
        error={error}
        isEmpty={rows.length === 0}
        emptyNode={<EmptyState icon={<Target />} title="No searches just off the first page in this period" description="Searches show here when they rank between 4 and 20 with at least 10 impressions." className="py-10" />}
        footer={<Pagination page={page} pageSize={PAGE_SIZE} total={total} onPage={setPage} label="opportunities" />}
        onRetry={() => { void mutate() }}
      >
        {rows.map((row) => (
          <StaticRow key={row.query} share={maxBar > 0 ? barOf(row) / maxBar : 0}>
            <span className="relative min-w-0 flex-1 truncate text-sm text-white" title={row.query}>{row.query}</span>
            <div className="relative ml-3 flex shrink-0 items-center gap-3 text-sm tabular-nums">
              <span className={cn(OPP.position, 'text-right text-neutral-400')}>{formatPosition(row.position)}</span>
              <CompactNumber value={row.impressions} className={cn('hidden sm:inline-block', OPP.impressions, 'text-right text-neutral-400')} />
              <CompactNumber value={row.clicks} className={cn(OPP.clicks, 'text-right text-neutral-400')} />
              {row.could_gain == null ? (
                <span className={cn(OPP.gain, 'text-right text-neutral-600')}>&mdash;</span>
              ) : (
                <CompactNumber value={row.could_gain} className={cn(OPP.gain, 'text-right text-neutral-300')} />
              )}
            </div>
          </StaticRow>
        ))}
      </ViewBody>
    </>
  )
}
