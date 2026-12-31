'use client'

import { ImportedCardNote } from '@/components/dashboard/ImportedCardNote'
import type { ImportedProvenance } from '@/lib/api/stats'
import type { ImportedDimension } from '@/lib/import/source-display'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import { getOpenHostname, getReferrerDisplayName, getReferrerFavicon, getReferrerIcon, mergeReferrersByDisplayName } from '@/lib/utils/icons'
import { Megaphone, Globe, ArrowSquareOut } from '@phosphor-icons/react'
import { getChannelIcon } from '@/components/dashboard/channelIcon'
import CardEmptyState from '@/components/dashboard/CardEmptyState'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorCard } from '@/components/ui/ErrorCard'
import { ListSkeleton } from '@/components/skeletons'
import { type CampaignStat, type TopReferrer } from '@/lib/api/stats'
import { useCampaignsList, useFullDimensionList } from '@/lib/swr/dashboard'
import { type DimensionFilter } from '@/lib/filters'
import { DIMENSION_ROW, MetricRowStat, MetricUnitLabel, rowBarWidth } from '@/components/dashboard/MetricRowStat'
import { DimensionInfoTip } from '@/components/dashboard/MetricInfoTip'
import { CardPager, useCardPage } from '@/components/dashboard/CardPager'
import { usePreloadImages } from '@/lib/hooks/usePreloadImages'
import { CascadeGroup, CascadeRow, RowBar } from '@/components/dashboard/Cascade'
import { Select } from '@ciphera-net/facet'
import { docsUrl } from '@/lib/docs'
import { CardFooter, FRAME_CARD, FRAME_CARD_BODY, useDashboardFrame } from '@/lib/dashboard/frame'
import { TabMenu, TabMenuLabel } from '@/components/dashboard/TabMenu'
import { BlockTabs } from '@/components/dashboard/BlockTabs'
import { campaignViewReader, readCampaignView, writeCampaignView } from '@/lib/dashboard/campaignView'
import { campaignRowLabel, campaignViewRows, type UtmDimension } from '@/lib/dashboard/campaignRows'
import { useOptionalSiteScope } from '@/lib/scope/SiteScope'
import { SortHead, VISITORS_COLUMN, VISITORS_DESC, byVisitors, sortRows, type Sort } from '@/components/dashboard/SortHead'
import { ownWords } from '@/lib/own-words'

/**
 * Sources — where visitors came from, in ONE card.
 *
 * Ruling 06-09-2026 (round "Acquisition, One Card", pick BH): the
 * separate Campaigns card is gone; its five UTM views live behind a third
 * view of the Referrers/Channels card, chosen with a Select so the Switcher
 * stays three wide and the card keeps its half-width slot (seven views at
 * half width measurably clipped). The Locations card moved up beside it.
 *
 * What moved in from Campaigns, unchanged in meaning: the SWR rows hook with
 * its three honest states (loading / error-not-fake-empty / rows), the
 * client-side UTM grouping with visitors-weighted rates, the full-list fetch
 * that arms only on an eighth grouped row, the payload-rows diet for the
 * public share surface (keeps both member-only fetches unarmed), the
 * `utm_<dimension>` click-to-filter, and the period token for sub-day windows.
 * The campaigns fetch is armed only while the Campaigns view is open, so a
 * dashboard that never opens it never pays for it.
 */

type View = 'referrers' | 'channels' | 'campaigns'

/** The dashboard's `imported_cards` key each view reads (PULSE-118). */
const VIEW_DIMENSION: Record<View, ImportedDimension> = { referrers: 'referrer', channels: 'channel', campaigns: 'campaign' }
// The ids that reach the InfoTip registry: the two list views plus the five
// UTM dimensions. The `campaigns` VIEW never reaches it — on that view the
// dimension is the key. The terms guard (lib/dashboard/__tests__/terms.test.ts)
// reads this union, so it must stay exact.
type Tab = 'referrers' | 'channels' | 'source' | 'medium' | 'campaign' | 'term' | 'content'

const UTM_OPTIONS: { value: UtmDimension; label: string }[] = [
  { value: 'source', label: 'Source' },
  { value: 'medium', label: 'Medium' },
  { value: 'campaign', label: 'Campaign' },
  { value: 'term', label: 'Term' },
  { value: 'content', label: 'Content' },
]
/** A campaign view in the one menu tab's list (BlockTabs): `campaigns:` and the dimension. */
const CAMPAIGN_VIEW = 'campaigns:'

interface SourcesProps {
  referrers: Array<{ referrer: string; pageviews: number; visitors?: number; bounce_rate?: number | null; avg_duration?: number | null }>
  channels?: Array<{ channel: string; pageviews: number; visitors?: number; bounce_rate?: number | null; avg_duration?: number | null }>
  collectReferrers?: boolean
  // Referrer-domain display (PULSE-171, site.show_referrer_domains, default
  // false): a referrer row whose stored value IS a host shows that host,
  // lowercased, instead of its brand name; a host-less row (Direct, Shared
  // Link, a brand-only value) is unaffected. Referrers view only — the
  // Campaigns view's UTM Source rows keep getReferrerDisplayName always.
  showReferrerDomains?: boolean
  siteId: string
  dateRange: { start: string, end: string }
  // The API period token (1h/24h/…): sub-day rolling windows resolve on the
  // SERVER — the card's date bounds alone span two whole days when the
  // window crosses midnight. Campaigns view only.
  period?: string
  // True range totals — the F9 denominator. Referrers and channels count
  // pageviews; campaign rows count VISITORS. MetricRowStat picks the right
  // one from the row shape; no totals → no percentages.
  totals?: { pageviews: number; visitors: number }
  // Active page filters, threaded into the full-list fetches (F14).
  filters?: string
  // False only on a customer's share link, whose public-scoped read is served no
  // full-list endpoints: the card paginates what its own payload carries. The demo
  // site is served them (it reads as a member does), so it keeps this on.
  memberFeatures?: boolean
  onFilter?: (filter: DimensionFilter) => void
  // A customer's share link's diet (02-09-2026): campaign rows arrive ON the
  // dashboard payload — capped by the backend's public row limit — instead of
  // the /campaigns endpoint it is not served. When provided,
  // BOTH campaign fetches stay unarmed; the full-list can never fire from a
  // share link.
  campaigns?: CampaignStat[]
  /** Realtime mode — an empty block reads the one realtime line (CardEmptyState). */
  live?: boolean
  /** Realtime mode's rolling window in minutes (PULSE-192): every list this card fetches on its own uses it instead of the dates. */
  liveMinutes?: number
  /** Each card's imported-history provenance, from the dashboard response (PULSE-118). */
  importedCards?: Record<string, ImportedProvenance>
}

const LIMIT = 7

export default function Sources({
  referrers,
  channels = [],
  collectReferrers = true,
  showReferrerDomains = false,
  siteId,
  dateRange,
  period,
  totals,
  filters,
  memberFeatures = true,
  onFilter,
  campaigns: payloadRows,
  live = false,
  liveMinutes,
  importedCards,
}: SourcesProps) {
  // A row that filters is a real control; one that cannot is inert text.
  const Row = onFilter ? 'button' : 'div'
  const frame = useDashboardFrame()
  const [view, setView] = useState<View>('referrers')
  const [utm, setUtm] = useState<UtmDimension>('source')
  // In the frame the column's name sorts the open view's rows, high to low and low to high (the Pages tab's device,
  // R41). Today's arrangement keeps the server's order.
  const [sort, setSort] = useState<Sort<'visitors'>>(VISITORS_DESC)
  const ordered = <T extends { visitors?: number | null }>(rows: T[]): T[] => (frame ? sortRows(rows, sort, byVisitors) : rows)
  // The new frame: the Campaigns tab is also the menu of its five views (components/dashboard/TabMenu.tsx), in
  // place of the Select in the header's right slot. The tab reads the open view's name on every state.
  const [utmMenuOpen, setUtmMenuOpen] = useState(false)
  const campaignsTabRef = useRef<HTMLSpanElement>(null)
  const utmLabel = UTM_OPTIONS.find((o) => o.value === utm)?.label ?? ''
  // In the frame the tab is the view its reader last picked, as the date range is (lib/dashboard/
  // campaignView.ts). The first render is Source on the server and in the browser alike, so the two agree; the
  // memory is read before the browser paints, because the view's name is on the tab from the first frame and a
  // read after the paint would show "Source" turn into the remembered view.
  const campaignReader = campaignViewReader(useOptionalSiteScope())
  useLayoutEffect(() => {
    if (!frame) return
    const remembered = readCampaignView(campaignReader)
    if (remembered) setUtm(remembered)
  }, [frame, campaignReader])
  const pickUtm = (next: UtmDimension) => {
    setUtm(next)
    writeCampaignView(campaignReader, next)
  }
  // The tab's caret: one press opens the list of views from any tab, choosing Campaigns on the way; on the open
  // tab it opens and closes the list.
  const pressCampaignsCaret = () => {
    if (view === 'campaigns') {
      setUtmMenuOpen((open) => !open)
      return
    }
    setView('campaigns')
    setUtmMenuOpen(true)
  }
  const [faviconFailed, setFaviconFailed] = useState<Set<string>>(new Set())

  // ── Referrers ──
  const filteredReferrers = (referrers || []).filter(
    ref => ref.referrer && ref.referrer !== 'Unknown' && ref.referrer !== ''
  )
  const mergedReferrers = mergeReferrersByDisplayName(filteredReferrers, showReferrerDomains)
  // The dashboard fan-out carries only the top 10 — when it overflows the
  // card, fetch the full list once and paginate it client-side.
  const wantsReferrerFullList = memberFeatures && view === 'referrers' && mergedReferrers.length > LIMIT
  const { data: fullReferrers } = useFullDimensionList<TopReferrer>(
    wantsReferrerFullList ? 'referrers' : null,
    siteId, dateRange?.start, dateRange?.end, 100, filters, liveMinutes,
  )
  // Gate on the want: hook-state left over from another range must never
  // outrank the fan-out rows (the frozen-blocks bug, 01-09-2026).
  const fullMerged = wantsReferrerFullList && fullReferrers
    ? mergeReferrersByDisplayName(fullReferrers.filter(ref => ref.referrer && ref.referrer !== 'Unknown' && ref.referrer !== ''), showReferrerDomains)
    : null
  const allReferrers = ordered(fullMerged && fullMerged.length >= mergedReferrers.length ? fullMerged : mergedReferrers)
  const hasReferrerData = allReferrers.length > 0

  // ── Channels ──
  const filteredChannels = ordered((channels || []).filter(c => c.channel && c.pageviews > 0))
  const hasChannelData = filteredChannels.length > 0

  // ── Campaigns (armed only while the view is open; never from a share view) ──
  const campaignsArmed = view === 'campaigns' && payloadRows === undefined
  const { data: campaignRows, error: campaignError, isLoading: campaignsLoading, mutate: refetchCampaigns } =
    useCampaignsList(siteId, dateRange.start, dateRange.end, 10, filters, campaignsArmed, period, liveMinutes)
  const campaignData = payloadRows ?? campaignRows ?? []
  const groupedCampaigns = useMemo(() => campaignViewRows(campaignData, utm), [campaignData, utm])
  const hasCampaignData = campaignData.length > 0
  // Overflow is judged on the GROUPED rows — the full list arms only when the
  // card genuinely has an eighth grouped row to page to.
  const wantsCampaignFullList = campaignsArmed && hasCampaignData && groupedCampaigns.length > LIMIT
  const { data: fullCampaignsRaw } =
    useCampaignsList(siteId, dateRange.start, dateRange.end, 100, filters, wantsCampaignFullList, period, liveMinutes)
  const groupedAllCampaigns = useMemo(() => {
    const base = fullCampaignsRaw && fullCampaignsRaw.length > 0 ? fullCampaignsRaw : campaignData
    return campaignViewRows(base, utm)
  }, [fullCampaignsRaw, campaignData, utm])
  const allCampaigns = ordered(groupedAllCampaigns.length >= groupedCampaigns.length ? groupedAllCampaigns : groupedCampaigns)

  // ── Paging: one pager, keyed on the whole context ──
  const activeCount = view === 'referrers' ? allReferrers.length : view === 'channels' ? filteredChannels.length : allCampaigns.length
  const pageCount = Math.max(1, Math.ceil(activeCount / LIMIT))
  // In the frame a new order reads as page 1 too.
  const [page, setPage] = useCardPage(`${view}|${view === 'campaigns' ? utm : ''}|${filters ?? ''}|${dateRange?.start}|${dateRange?.end}|${liveMinutes ?? ''}${frame ? `|${sort.key}:${sort.dir}` : ''}`, pageCount)
  const slice = <T,>(rows: T[]) => rows.slice((page - 1) * LIMIT, page * LIMIT)
  const displayedReferrers = slice(allReferrers)
  // The favicons of this page and of the pages on either side, asked for before a page flip or a tab switch
  // needs them. On another tab that is the referrers' first two pages.
  const referrerPage = view === 'referrers' ? page : 1
  usePreloadImages(
    allReferrers
      .slice(Math.max(0, (referrerPage - 2) * LIMIT), (referrerPage + 1) * LIMIT)
      .map((ref) => getReferrerFavicon(ref.referrer)),
  )
  const displayedChannels = slice(filteredChannels)
  const displayedCampaigns = hasCampaignData ? slice(allCampaigns) : []
  const emptySlotsFor = (n: number) => Math.max(0, LIMIT - n)

  // Referrers-view row label only (PULSE-171): with the toggle on, the
  // address the merged row groups by (mergeReferrersByDisplayName sets it),
  // else the ordinary brand/display name. Labelling by the group key, never by
  // whichever member had the most pageviews, keeps "Uneed" + uneed.best one
  // row that reads uneed.best.
  function referrerRowLabel(ref: { referrer: string; address?: string | null }): string {
    if (showReferrerDomains && ref.address) return ref.address
    return getReferrerDisplayName(ref.referrer)
  }


  function renderFavicon(key: string) {
    const faviconUrl = getReferrerFavicon(key)
    const useFavicon = faviconUrl && !faviconFailed.has(key)
    if (useFavicon) {
      return (
        <Image
          src={faviconUrl}
          alt=""
          width={20}
          height={20}
          className="w-5 h-5 flex-shrink-0 rounded-none object-contain"
          // Eager and decoded with the row: the row's page flip is the only moment this icon is looked at.
          loading="eager"
          decoding="sync"
          onError={() => setFaviconFailed((prev) => new Set(prev).add(key))}
          onLoad={(e) => {
            // Google's favicon service returns a 16x16 default globe when no real favicon exists
            const img = e.currentTarget
            if (img.naturalWidth <= 16) setFaviconFailed((prev) => new Set(prev).add(key))
          }}
          unoptimized
        />
      )
    }
    return <span className="w-5 h-5 flex-shrink-0 flex items-center justify-center">{getReferrerIcon(key)}</span>
  }

  const rowClass = `interactive-row ${DIMENSION_ROW}${onFilter ? ' cursor-pointer' : ''}`
  const infoTipKey: Tab = view === 'campaigns' ? utm : view

  return (
    <div data-sort-block="referrers" className={frame ? FRAME_CARD : 'bg-card rounded-none p-6 h-full flex flex-col border border-border min-w-0'}>
      <div className="flex items-center justify-between gap-2 mb-4">
        {/* The strip, or one menu tab where it does not fit (BlockTabs, R163). */}
        <BlockTabs
          aria-label="Sources view"
          tabs={[
            { value: 'referrers', label: 'Referrers' },
            { value: 'channels', label: 'Channels' },
            {
              value: 'campaigns',
              name: 'Campaigns',
              label: frame
                ? <TabMenuLabel name="Campaigns" choice={utmLabel} selected={view === 'campaigns'} open={utmMenuOpen && view === 'campaigns'} labelRef={campaignsTabRef} onCaretPress={pressCampaignsCaret} />
                : 'Campaigns',
            },
          ]}
          value={view}
          onChange={(v) => {
            // The Switcher calls this for a press on the tab that is already open too. In the frame the tab's
            // two parts keep a pointer's presses to themselves (the name chooses, the caret opens the list), so
            // a second press that arrives here is the keyboard's: it opens (and closes) the list.
            if (frame && v === 'campaigns' && view === 'campaigns') {
              setUtmMenuOpen((open) => !open)
              return
            }
            setUtmMenuOpen(false)
            setView(v)
          }}
          // In the frame the one menu tab lists the five campaign views themselves, under a heading (R164), as the
          // Campaigns tab's own list does; outside it they stay behind the Select.
          menu={frame ? {
            options: [
              { value: 'referrers', label: 'Referrers' },
              { value: 'channels', label: 'Channels' },
              ...UTM_OPTIONS.map((o) => ({ value: `${CAMPAIGN_VIEW}${o.value}`, label: o.label, group: 'Campaigns' })),
            ],
            value: view === 'campaigns' ? `${CAMPAIGN_VIEW}${utm}` : view,
            onChange: (v) => {
              setUtmMenuOpen(false)
              if (v.startsWith(CAMPAIGN_VIEW)) {
                setView('campaigns')
                pickUtm(v.slice(CAMPAIGN_VIEW.length) as UtmDimension)
              } else {
                setView(v as View)
              }
            },
          } : undefined}
        />
        <DimensionInfoTip tab={infoTipKey} className="ms-2 me-auto" />
        <div className="flex min-w-0 shrink items-center gap-2">
          {view === 'campaigns' && !frame && (
            // The UTM dimension. A Select, not more segments: seven views at
            // half width clip (measured in the round); three plus a picker fit.
            // (In the new frame the Campaigns tab itself is the picker.)
            <Select
              aria-label="Campaign dimension"
              options={UTM_OPTIONS}
              value={utm}
              onChange={(v) => setUtm(v as UtmDimension)}
              className="h-7 min-w-[7.5rem] text-xs"
            />
          )}
          {frame ? <SortHead columns={VISITORS_COLUMN} sort={sort} onSort={setSort} /> : <MetricUnitLabel />}
        </div>
      </div>

      {frame && (
        <TabMenu
          open={utmMenuOpen && view === 'campaigns'}
          anchorRef={campaignsTabRef}
          label="Campaign dimension"
          options={UTM_OPTIONS}
          value={utm}
          onChange={pickUtm}
          onClose={() => setUtmMenuOpen(false)}
        />
      )}

      <div className={frame ? FRAME_CARD_BODY : 'flex-1 min-h-[270px]'}>
        {view === 'referrers' ? (
          /* ── Referrers ── */
          !collectReferrers ? (
            // Not collected for this site, in Pulse's one empty state (R57); its switch left settings by ruling (R2).
            <EmptyState icon={<Globe />} title="Referrers are off" description="This site does not collect where its visits come from." className="h-full py-6" />
          ) : hasReferrerData ? (
            <CascadeGroup flipKey={`referrers-${page}`} className="space-y-2">
              {displayedReferrers.map((ref, i) => {
                const label = referrerRowLabel(ref)
                const faviconKey = showReferrerDomains && ref.address ? ref.address : ref.referrer
                const openHostname = getOpenHostname(faviconKey)
                // The row's one action: its overlay button's, and a press on its number's (which takes the pointer
                // back from the overlay so its exact count can open).
                const filterRow = onFilter ? () => onFilter({ dimension: 'referrer', operator: 'is', values: ref.allReferrers ?? [ref.referrer] }) : undefined
                return (
                  <CascadeRow key={ref.referrer} index={i}>
                    {/* A click anywhere on the row FILTERS; a website row opens its
                       site from one small icon after the name (PUL-20, pick A,
                       12-10-2026). PULSE-197 had made the favicon + name the link,
                       and that label is the row's flex-1 box: the link covered
                       86–89% of every website row, so a click on the name left
                       the dashboard instead of filtering it.
                       The row cannot be a single <button> — an <a> cannot nest in
                       one — so it is a <div> with a full-row overlay button for the
                       filter, and the icon above it (relative z-10) opting back into
                       pointer events for its own box only. Everything else is
                       pointer-events-none so clicks reach the overlay — including
                       RowBar, a SIBLING of the overlay, which would otherwise
                       swallow clicks over the bar's width. */}
                    <div className={rowClass}>
                      {onFilter && (
                        // The row's own ring moved here from `.interactive-row` on
                        // the (no-longer-focusable) outer div — same device as the
                        // full-card overlay link SiteCard already ships (ring-2,
                        // ring-inset so it isn't clipped by the row's own
                        // overflow-hidden).
                        <button
                          type="button"
                          className="absolute inset-0 w-full h-full focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-orange"
                          aria-label={`Filter by referrer: ${label}`}
                          onClick={filterRow}
                        />
                      )}
                      <RowBar width={rowBarWidth(ref, allReferrers)} index={i} className="pointer-events-none" />
                      <div className="relative flex-1 min-w-0 text-white flex items-center gap-3 pointer-events-none">
                        {renderFavicon(faviconKey)}
                        <span className="truncate" title={label} translate={ownWords('referrer', label)}>{label}</span>
                        {openHostname && (
                          // Hidden at rest; the row's hover or the icon's own
                          // keyboard focus reveals it — the device the % badge
                          // uses. Touch has no hover, so it always shows there.
                          // p-1 -m-1: a 22 px hit box around a 14 px glyph.
                          // Orange on its own hover, like every outbound arrow
                          // (PUL-22); ContentStats carries the same device.
                          <a
                            href={`https://${openHostname}/`}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open ${label} in a new tab`}
                            className="relative z-10 pointer-events-auto -m-1 shrink-0 rounded-sm p-1 text-neutral-500 opacity-0 transition ease-apple hover:text-brand-ink focus:outline-none focus-visible:opacity-100 focus-visible:ring-1 focus-visible:ring-brand-orange group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                          >
                            <ArrowSquareOut className="h-3.5 w-3.5" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                      <MetricRowStat row={ref} totals={totals} overlay={{ onPress: filterRow }} />
                    </div>
                  </CascadeRow>
                )
              })}
              {Array.from({ length: emptySlotsFor(displayedReferrers.length) }).map((_, i) => (
                <div key={`empty-${i}`} className="h-9 px-2 -mx-2" aria-hidden="true" />
              ))}
            </CascadeGroup>
          ) : (
            <CardEmptyState
              live={live}
              icon={<Globe />}
              kind="visits"
              fresh="The sites that send you visitors are listed here."
            />
          )
        ) : view === 'channels' ? (
          /* ── Channels ── */
          hasChannelData ? (
            <CascadeGroup flipKey={`channels-${page}`} className="space-y-2">
              {displayedChannels.map((ch, i) => (
                <CascadeRow key={ch.channel} index={i}>
                  <Row
                    {...(onFilter ? { type: 'button' as const, onClick: () => onFilter?.({ dimension: 'channel', operator: 'is', values: [ch.channel] }) } : {})}
                    className={rowClass}
                  >
                    <RowBar width={rowBarWidth(ch, filteredChannels)} index={i} />
                    <div className="relative flex-1 truncate text-white flex items-center gap-3">
                      <span className="flex-shrink-0">{getChannelIcon(ch.channel)}</span>
                      <span className="truncate" title={ch.channel}>{ch.channel}</span>
                    </div>
                    <MetricRowStat row={ch} totals={totals} />
                  </Row>
                </CascadeRow>
              ))}
              {Array.from({ length: emptySlotsFor(displayedChannels.length) }).map((_, i) => (
                <div key={`ch-empty-${i}`} className="h-9 px-2 -mx-2" aria-hidden="true" />
              ))}
            </CascadeGroup>
          ) : (
            <CardEmptyState
              live={live}
              icon={<Globe />}
              kind="visits"
              fresh="The sites that send you visitors are listed here."
            />
          )
        ) : (
          /* ── Campaigns (UTM) ── */
          campaignsLoading && !hasCampaignData ? (
            <ListSkeleton rows={LIMIT} />
          ) : campaignError && !campaignRows ? (
            // The anti-fake-empty: a failed request must never read as "no
            // campaign traffic". `!campaignRows` so a background revalidation
            // failure keeps the last good rows on screen.
            <ErrorCard
              title="Couldn’t load campaigns"
              description="The rest of the dashboard is unaffected."
              onRetry={() => refetchCampaigns()}
            />
          ) : hasCampaignData ? (
            <CascadeGroup flipKey={`${utm}-${page}`} className="space-y-2">
              {displayedCampaigns.map((item, i) => (
                <CascadeRow key={item.name} index={i}>
                  <Row
                    {...(onFilter ? { type: 'button' as const, onClick: () => onFilter?.({ dimension: `utm_${utm}`, operator: 'is', values: item.names }) } : {})}
                    className={rowClass}
                  >
                    <RowBar width={rowBarWidth(item, allCampaigns)} index={i} />
                    <div className="relative flex-1 text-white flex items-center gap-3 min-w-0">
                      {utm === 'source' && renderFavicon(item.name)}
                      <div className="min-w-0">
                        <div className="truncate font-medium text-sm" title={item.names.join(', ')} translate="no">
                          {campaignRowLabel(utm, item.name)}
                        </div>
                      </div>
                    </div>
                    <MetricRowStat row={item} totals={totals} />
                  </Row>
                </CascadeRow>
              ))}
              {Array.from({ length: emptySlotsFor(displayedCampaigns.length) }).map((_, i) => (
                <div key={`utm-empty-${i}`} className="h-9 px-2 -mx-2" aria-hidden="true" />
              ))}
            </CascadeGroup>
          ) : (
            <CardEmptyState
              live={live}
              icon={<Megaphone />}
              kind="campaign visits"
              fresh="Visits from links you tagged are listed here."
              // The one view of this block that stays empty until the customer does something: tag a link.
              docs={{ label: 'How to tag links', href: docsUrl('campaigns') }}
            />
          )
        )}
      </div>

      <CardFooter>
        <ImportedCardNote card={importedCards?.[VIEW_DIMENSION[view]]} dimension={VIEW_DIMENSION[view]} />
        <CardPager page={page} pageCount={pageCount} onPageChange={setPage} label={view} />
      </CardFooter>
    </div>
  )
}
