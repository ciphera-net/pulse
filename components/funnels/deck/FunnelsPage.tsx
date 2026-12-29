'use client'

// The new Funnels page (beta new-funnels, 01-12-2026; plan Pulse/docs/plans/24-11-2026-funnels-overhaul-plan.md, B):
// one list of the site's funnels, each opening in place under its row as a page opens on the Pages page (R140, R141
// (1)), over a strip of five figures for every funnel. The page reads the same funnel endpoints as today's.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useSWRConfig } from 'swr'
import { motion } from 'framer-motion'
import { CaretRight, Funnel as FunnelIcon, MagnifyingGlass, Plus, SignIn, Target, Trophy } from '@phosphor-icons/react'
import { Button, Input, toast } from '@ciphera-net/facet'
import FrameToolbar from '@/components/dashboard/FrameToolbar'
import SearchFilter from '@/components/dashboard/filter/search/SearchFilter'
import FiltersBox from '@/components/dashboard/filter/search/FiltersBox'
import DateRangePicker from '@/components/ui/DateRangePicker'
import { CardPager, useCardPage } from '@/components/dashboard/CardPager'
import { CascadeGroup, CascadeRow } from '@/components/dashboard/Cascade'
import { ROW_NUMBER } from '@/components/dashboard/MetricRowStat'
import { SortHead, sortRows, type Sort, type SortColumn } from '@/components/dashboard/SortHead'
import { TermInfoTip } from '@/components/dashboard/MetricInfoTip'
import { RailDelta } from '@/components/funnels/FunnelRail'
import { formatFunnelPct } from '@/components/funnels/FunnelColumns'
import { DeleteFunnelDialog } from '@/components/funnels/DeleteFunnelDialog'
import type { FunnelPrefill } from '@/components/funnels/FunnelModal'
import DayBars from '@/components/pages/list/DayBars'
import { FunnelsListSkeleton, SkeletonLine } from '@/components/skeletons'
import { BEFORE_DID_NOT_LOAD, beforeState, type BeforeState } from '@/components/pages/list/before'
import { CompactNumber } from '@/components/ui/compact-number'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorCard } from '@/components/ui/ErrorCard'
import { createFunnel, deleteFunnel, updateFunnel, type CreateFunnelRequest, type Funnel, type FunnelStats } from '@/lib/api/funnels'
import { dashboardCapabilities } from '@/lib/dashboard/capabilities'
import { FRAME_CARD_NAME, FRAME_SURFACE } from '@/lib/dashboard/frameClasses'
import { fetchableRange, serverResolvedPeriod } from '@/lib/dashboard/resolveRange'
import { parseFiltersFromURL, serializeFilters, type DimensionFilter } from '@/lib/filters'
import { VisitsTag } from './visits'
import { useCan } from '@/lib/auth/permissions'
import { useDeferredRemoval } from '@/lib/hold/useDeferredRemoval'
import { usePendingKeys } from '@/lib/hold/pending'
import { previousDateRange } from '@/lib/hooks/periodUrl'
import { useFilterSuggestions } from '@/lib/hooks/useFilterSuggestions'
import { useUrlDateRange } from '@/lib/hooks/useUrlDateRange'
import { DURATION_FAST, EASE_APPLE } from '@/lib/motion'
import { canWrite, scopeHref, type SiteScope } from '@/lib/scope/SiteScope'
import { useDataWindow, useFunnelListStats, useFunnels, useSite } from '@/lib/swr/dashboard'
import { useLastDefined } from '@/lib/hooks/useLastDefined'
import { formatCompactNumber, formatNumber } from '@/lib/utils/format'
import type { PctChangeResult } from '@/lib/utils/pctChange'
import { siteDaysCaption } from '@/lib/utils/timezones'
import { cn } from '@/lib/utils'
import { choicesFrom } from '@/lib/tracking-script'
import { FigureCell, type Figure } from './DeckParts'
import FunnelEditor from './FunnelEditor'
import OpenedFunnel from './OpenedFunnel'
import FunnelsEmpty from './FunnelsEmpty'
import { completed, conversion, conversionChange, entered, siteFiguresOf, stepName } from './model'
import { tabTitle } from '@/lib/utils/tabTitle'
import { Own } from '@/lib/own-words'

const DASH = '—'
const NO_PAGE_VALUES = {}
const PER_PAGE = 10
const ROW = 'w-[calc(100%+1rem)] text-left relative flex items-center justify-between h-9 group rounded-none px-2 -mx-2'
/** A funnel's numbers that did not load (F6), and the strip's when none did (R161). */
const COULD_NOT_LOAD = "Couldn't load"
/** Every read of a funnel's numbers, by the first part of its SWR key: one save refreshes them all (F2). */
const FUNNEL_KEYS = new Set(['funnels', 'funnelListStats', 'funnelStats', 'funnelTrends', 'funnelBreakdown'])

type Key = 'entered' | 'completed' | 'conversion' | 'change'
const COLUMNS: SortColumn<Key>[] = [
  { key: 'entered', label: 'Entered', className: 'w-16 hidden cq-[550px]:inline-flex' },
  { key: 'completed', label: 'Completed', className: 'w-[72px] hidden cq-[380px]:inline-flex' },
  { key: 'conversion', label: 'Conversion', className: 'w-[76px] inline-flex' },
  { key: 'change', label: 'Change', className: 'w-14 hidden cq-[480px]:inline-flex' },
]
const cls = (k: Key) => COLUMNS.find((c) => c.key === k)!.className

interface Line { funnel: Funnel; stats?: FunnelStats; change: PctChangeResult; /** The counts the row is ordered by: this range's, or while they load the last ones. */ rank?: FunnelStats }

export default function FunnelsPage({ scope, prefill: initialPrefill, createOnArrival }: { scope: SiteScope; prefill: FunnelPrefill | null; createOnArrival: boolean }) {
  const searchParams = useSearchParams()
  const siteId = scope.siteId
  const caps = useMemo(() => dashboardCapabilities(scope), [scope])
  const member = canWrite(scope)
  const permitted = useCan('funnels.manage')
  const canManage = member && permitted
  const { mutate: mutateAll } = useSWRConfig()
  // F2: a save refreshes every funnel read of the page (the list, its numbers, an opened funnel's numbers, its days
  // and its breakdowns), so nothing shows the funnel as it was before the save.
  const refresh = useCallback(() => mutateAll((key) => Array.isArray(key) && FUNNEL_KEYS.has(key[0] as string)), [mutateAll])

  const { data: site } = useSite(siteId)
  const { data: funnels, error: funnelsError, isLoading, mutate } = useFunnels(siteId)
  const dataWindow = useDataWindow(siteId, 'funnels')
  const { period, dateRange, periodReady, picker } = useUrlDateRange({
    surface: 'funnels',
    window: dataWindow,
    timezone: site?.timezone,
    retentionMonths: site?.data_retention_months,
    daysCaption: siteDaysCaption(site?.timezone),
  })
  const range = useMemo(() => fetchableRange(periodReady, dateRange), [periodReady, dateRange])
  const apiPeriod = serverResolvedPeriod(periodReady, period)
  const prevRange = useMemo(() => (caps.comparison && period !== 'all' && range.start && range.end ? previousDateRange(range) : null), [caps.comparison, period, range])

  const [filters, setFilters] = useState<DimensionFilter[]>(() => {
    const raw = caps.filters ? searchParams.get('filters') : null
    // Funnel reads answer dimension filters. An event condition is the dashboard's and is left behind.
    return raw ? parseFiltersFromURL(raw).filter((f) => f.dimension !== 'event' && !f.dimension.startsWith('event_property:')) : []
  })
  const filtersParam = useMemo(() => serializeFilters(filters), [filters])
  useEffect(() => {
    const url = new URL(window.location.href)
    if (filtersParam) url.searchParams.set('filters', filtersParam)
    else url.searchParams.delete('filters')
    window.history.replaceState({}, '', url.toString())
  }, [filtersParam])
  const applyFilter = useCallback((filter: DimensionFilter, editing: number | null) => {
    setFilters((prev) => {
      if (editing !== null) return prev.map((f, i) => (i === editing ? filter : f))
      const duplicate = prev.some((f) => f.dimension === filter.dimension && f.operator === filter.operator && f.values.join(';') === filter.values.join(';'))
      return duplicate ? prev : [...prev, filter]
    })
  }, [])
  const addFilter = useCallback((filter: DimensionFilter) => applyFilter(filter, null), [applyFilter])
  const fetchSuggestions = useFilterSuggestions(siteId, range.start && range.end ? range : null, filtersParam || undefined, apiPeriod)

  const { data: list, error: listError, mutate: retryList } = useFunnelListStats(siteId, range.start, range.end, filtersParam || undefined, apiPeriod)
  // The counts read keeps no old answer (08-12-2026): while a new range's counts load, each row shows loading shapes.
  // The last counts are held for two things only, never drawn: the rows keep their order and the open funnel stays,
  // instead of falling back to the list's own order for the wait and opening another funnel (the flicker measured on
  // production 02-12-2026, below). They also say the page has loaded once, so its skeleton is for the first load only.
  const heldList = useLastDefined(list, siteId)
  const { data: prevListRead, error: prevListError } = useFunnelListStats(siteId, prevRange?.start ?? '', prevRange?.end ?? '', filtersParam || undefined)
  // What the page knows of the period before, as the Pages page keeps it (components/pages/list/before.ts): while it
  // loads, what depends on it shows the loading mark, never the dash that says there is nothing to compare; a failed
  // read says so. Measured on production 01-12-2026: nine new funnels' first period before took seconds to compute,
  // and every Change cell read "—" until it came.
  const before = beforeState(Boolean(prevRange), prevListRead, prevListError)
  const prevList = before === 'ready' ? prevListRead : undefined

  // The editor (R155: a card for each step, ./FunnelEditor.tsx) and the dialogs.
  const [prefill, setPrefill] = useState<FunnelPrefill | null>(initialPrefill)
  const [modalOpen, setModalOpen] = useState(initialPrefill !== null || createOnArrival)
  const [editing, setEditing] = useState<Funnel | null>(null)
  const [deleting, setDeleting] = useState<Funnel | null>(null)
  const removeLater = useDeferredRemoval()
  const pendingKeys = usePendingKeys()

  useEffect(() => {
    document.title = tabTitle(site?.domain ? `Funnels · ${site.domain}` : 'Funnels')
  }, [site?.domain])

  const lines = useMemo<Line[]>(() => (funnels ?? []).filter((f) => !pendingKeys.has(`funnel:${f.id}`)).map((funnel) => ({
    funnel,
    stats: list?.[funnel.id],
    change: conversionChange(list?.[funnel.id], prevList?.[funnel.id]),
    rank: (list ?? heldList)?.[funnel.id],
  })), [funnels, list, heldList, prevList, pendingKeys])
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<Sort<Key>>({ key: 'entered', dir: 'desc' })
  const q = query.trim().toLowerCase()
  const shown = useMemo(() => {
    const hit = q ? lines.filter((l) => l.funnel.name.toLowerCase().includes(q) || l.funnel.steps.some((st) => stepName(st).toLowerCase().includes(q))) : lines
    return sortRows(hit, sort, (l, k) => (k === 'entered' ? entered(l.rank) ?? -1 : k === 'completed' ? completed(l.rank) ?? -1 : k === 'conversion' ? conversion(l.rank) ?? -1 : l.change && l.change.type !== 'new' ? l.change.value : -999))
  }, [lines, sort, q])
  const pages = Math.max(1, Math.ceil(shown.length / PER_PAGE))
  const [page, setPage] = useCardPage(`funnels-list:${siteId}:${q}:${sort.key}:${sort.dir}`, pages)

  // The busiest funnel is open on arrival, as the Pages page opens its first page; `?open=` keeps another, or none.
  const [openId, setOpenId] = useState<string | null | undefined>(() => {
    const v = searchParams.get('open')
    return v === 'none' ? null : v ?? undefined
  })
  const first = useMemo(() => [...lines].sort((a, b) => (entered(b.rank) ?? -1) - (entered(a.rank) ?? -1))[0]?.funnel.id, [lines])
  const open = openId === undefined ? first : openId
  const setOpen = useCallback((next: string | null) => {
    setOpenId(next)
    const url = new URL(window.location.href)
    url.searchParams.set('open', next ?? 'none')
    window.history.replaceState({}, '', url.toString())
  }, [])
  // Whether the open funnel's row has its counts. Until they come it sorts last, so the page it is turned to can be the
  // wrong one once they do (16-12-2026, measured on production: a funnel just saved was opened on page 2 with no counts,
  // then its counts sorted it onto page 1, and the list stayed on page 2, so the funnel just made was not in view).
  const openRanked = useMemo(() => Boolean(open && lines.find((l) => l.funnel.id === open)?.rank), [lines, open])
  // A funnel opened from an old link (R141 (1)), by a press or by a save shows on its own page of the list, and again
  // when its first counts move it. Nothing else turns the page: a later answer leaves the reader where they paged to.
  useEffect(() => {
    if (!open) return
    const at = shown.findIndex((l) => l.funnel.id === open)
    if (at >= 0) setPage(Math.floor(at / PER_PAGE) + 1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, shown.length, openRanked])

  const save = async (data: CreateFunnelRequest) => {
    if (editing) {
      await updateFunnel(siteId, editing.id, data)
      toast.success('Funnel updated')
    } else {
      const made = await createFunnel(siteId, data)
      toast.success('Funnel created')
      setOpen(made.id)
    }
    await refresh()
  }
  const remove = () => {
    if (!deleting) return
    const { id, name } = deleting
    removeLater({
      key: `funnel:${id}`,
      message: `"${name}" deleted`,
      send: ({ keepalive }) => deleteFunnel(siteId, id, { keepalive }),
      refresh: mutate,
      failure: `Couldn't delete "${name}". Try again.`,
    })
    setDeleting(null)
  }

  // The busiest funnel opens on arrival, and the busiest is known only once the counts answer: until then the page keeps
  // its loading state. Drawn earlier, it opened the first funnel of the list (its stats, days and breakdown were read)
  // and closed it for the busiest when the counts came (measured on production 02-12-2026). The last counts are held
  // while another range loads (heldList, above), so this waits on arrival only; a failed read does not hold the page.
  if ((isLoading && !funnels) || (funnels?.length && !list && !listError && !heldList)) return <FunnelsListSkeleton />
  // R161 (03-12-2026): a first read of the numbers that failed (none ever loaded) says so in every row, in F6's words
  // with its Try again, and on the strip; before, both kept their loading marks for good.
  const firstReadFailed = list === undefined && Boolean(listError)
  const openCreate = () => { setEditing(null); setModalOpen(true) }
  const blockRange = { siteId, start: range.start, end: range.end, filters: filtersParam || undefined, period: apiPeriod }
  // The page with no funnel says so in Pulse's one empty state, its words and its one action the same in either look.
  const noFunnel = {
    title: 'No funnels yet',
    description: canManage ? 'Create a funnel to see how visitors move through your site and where they leave.' : 'Funnels show how visitors move through your site. Teammates with the analytics permission set them up.',
    action: canManage ? { label: 'Create funnel', onClick: openCreate } : undefined,
  }

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-8 sm:px-6" data-funnels-page="">
      <FrameToolbar>
        <div className="hidden flex-1 sm:block" />
        {caps.filters && (
          <>
            <FiltersBox filters={filters} onApply={applyFilter} onRemove={(i) => setFilters((p) => p.filter((_, j) => j !== i))} onClearAll={() => setFilters([])} pageValues={NO_PAGE_VALUES} />
            <SearchFilter filters={filters} onApply={applyFilter} fetchSuggestions={fetchSuggestions} pageValues={NO_PAGE_VALUES} onApplySet={setFilters} />
          </>
        )}
        <DateRangePicker {...picker} />
      </FrameToolbar>
      <div className="space-y-3" data-funnels-body="">
        {funnelsError ? (
          <ErrorCard title="Couldn't load funnels" description="The funnels request failed. Your funnels are safe; this is a loading problem." onRetry={() => { void mutate() }} />
        ) : lines.length === 0 ? (
          // The page with no funnel is its skeleton with one note (look E1, components/ui/SkeletonNote).
          <FunnelsEmpty columns={COLUMNS} sort={sort} note={{ icon: <FunnelIcon />, ...noFunnel }} />
        ) : (
          <>
            <Strip list={list} prevList={prevList} before={before} funnels={funnels ?? []} failed={firstReadFailed} />
            <section className={`${FRAME_SURFACE} min-w-0 p-6 [container-type:inline-size]`} data-funnels-list="">
              <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="flex items-center gap-1.5">
                  <span className={FRAME_CARD_NAME}>Funnels</span>
                  <TermInfoTip term="funnel_provenance" />
                </span>
                <span className="me-auto text-[11px] text-neutral-500">{lines.length === 1 ? '1 funnel' : `${lines.length} funnels`}</span>
                <div className="w-full cq-[380px]:w-60">
                  <Input icon={<MagnifyingGlass className="h-4 w-4" aria-hidden="true" />} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search funnels" aria-label="Search funnels" className="h-9 pl-10 text-sm" />
                </div>
                {canManage && (
                  <Button variant="default" size="toolbar" className="gap-2" onClick={openCreate}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Create funnel
                  </Button>
                )}
              </div>
              {listError && list && (
                // F5: a failed refresh keeps the numbers drawn, and says so.
                <p className="mb-2 text-[11px] text-neutral-500">{"Couldn't refresh the numbers. These are the last ones loaded."} <button type="button" className="underline underline-offset-2 hover:text-white" onClick={() => { void retryList() }}>Try again</button></p>
              )}
              <div className="mb-1 flex h-6 items-center justify-between">
                <span className="min-w-0 flex-1 text-[11px] text-neutral-500">Funnel</span>
                <span className="ml-4 hidden w-[168px] shrink-0 text-[11px] text-neutral-500 cq-[880px]:block">Steps</span>
                <SortHead columns={COLUMNS} sort={sort} onSort={setSort} className="ml-4 gap-3" />
              </div>
              {shown.length === 0 ? (
                <EmptyState icon={<MagnifyingGlass />} title="No funnel matches" description={`No funnel or step is called "${query.trim()}".`} className="py-10" />
              ) : (
                <CascadeGroup flipKey={`${sort.key}-${sort.dir}-${q}-${page}`} className="space-y-2">
                  {shown.slice((page - 1) * PER_PAGE, page * PER_PAGE).map((l, i) => {
                    const isOpen = open === l.funnel.id
                    const missing = firstReadFailed || (list !== undefined && !l.stats)
                    const press = () => setOpen(isOpen ? null : l.funnel.id)
                    const firstStep = l.funnel.steps[0]
                    return (
                      <CascadeRow key={l.funnel.id} index={Math.min(i, 14)}>
                        <div className={`interactive-row ${ROW} cursor-pointer${isOpen ? ' bg-white/[0.04]' : ''}`} data-funnel-line={l.funnel.id}>
                          <button type="button" className="absolute inset-0 h-full w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-orange" aria-expanded={isOpen} aria-label={`${isOpen ? 'Hide' : 'Show'} ${l.funnel.name}`} onClick={press} />
                          <div className="pointer-events-none relative flex min-w-0 flex-1 items-center gap-2">
                            <CaretRight weight="bold" className={cn('h-3 w-3 shrink-0 transition-[transform,color] duration-fast ease-apple', isOpen ? 'rotate-90 text-brand-ink' : 'text-neutral-600 group-hover:text-neutral-300')} aria-hidden="true" />
                            <FunnelIcon className="h-4 w-4 shrink-0 text-neutral-500" aria-hidden="true" />
                            <span className="min-w-0 shrink-[0.1] truncate text-sm text-white" title={l.funnel.name} translate="no">{l.funnel.name}</span>
                            <span className="hidden shrink-0 text-[11px] text-neutral-500 cq-[550px]:inline">{l.funnel.steps.length} steps</span>
                            {/* R177: the visits the funnel counts, beside its name. */}
                            <VisitsTag funnel={l.funnel} className="hidden max-w-[220px] cq-[550px]:inline-flex" />
                          </div>
                          {/* Above the row's button, as the Pages rows' bars are, so a bar answers a hover (R145); a press on
                              it opens the row as the rest of the row does. */}
                          <span className="relative z-10 ml-4 hidden w-[168px] shrink-0 cq-[880px]:block" onClick={press}>
                            {l.stats ? (
                              <DayBars values={l.stats.steps.map((st) => st.visitors)} hours={l.stats.steps.map((st) => stepName(st.step))} ownHours kind="day" buckets={[]} live={false} unit={{ one: 'visitor', many: 'visitors' }} className="w-full" />
                            ) : !missing ? <SkeletonLine className="h-[22px] w-full" /> : null}
                          </span>
                          {missing ? (
                            // F6: a funnel the server could not measure says so where its numbers go, with a retry.
                            <span className="relative z-10 ml-4 flex shrink-0 items-center gap-2 text-[11px] text-neutral-500">
                              {COULD_NOT_LOAD}
                              <button type="button" className="underline underline-offset-2 hover:text-white" onClick={() => { void retryList() }}>Try again</button>
                            </span>
                          ) : (
                            <div className="pointer-events-none relative ml-4 flex shrink-0 items-center gap-3">
                              {!l.stats ? (
                                // This range's counts are on the way (08-12-2026): shapes where the numbers go, never the last range's
                                // numbers and never the dash that says there is nothing.
                                <>
                                  <span className={cn(cls('entered'), 'justify-end')} aria-hidden="true"><SkeletonLine className="h-3.5 w-10" /></span>
                                  <span className={cn(cls('completed'), 'justify-end')} aria-hidden="true"><SkeletonLine className="h-3.5 w-10" /></span>
                                  <span className={cn(cls('conversion'), 'justify-end')} aria-hidden="true"><SkeletonLine className="h-4 w-12" /></span>
                                  <span className={cn(cls('change'), 'justify-end')} aria-hidden="true"><SkeletonLine className="h-2.5 w-8" /></span>
                                </>
                              ) : (
                                <>
                                  <CompactNumber value={entered(l.stats)} className={cn(cls('entered'), ROW_NUMBER, 'justify-end')} />
                                  <CompactNumber value={completed(l.stats)} className={cn(cls('completed'), ROW_NUMBER, 'justify-end')} />
                                  <span className={`${cls('conversion')} justify-end text-sm font-semibold tabular-nums text-white`}>{conversion(l.stats) == null ? DASH : formatFunnelPct(conversion(l.stats)!)}</span>
                                  <span className={`${cls('change')} items-center justify-end`} data-funnel-change={l.funnel.id}>
                                    {before === 'loading' ? <SkeletonLine className="h-2.5 w-8" /> : l.change == null ? <span className="text-sm text-neutral-600">{DASH}</span> : <RailDelta change={l.change} />}
                                  </span>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                        {isOpen && (
                          <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: DURATION_FAST, ease: EASE_APPLE }} className="mt-2 border border-white/[0.08]">
                            <OpenedFunnel
                              range={blockRange}
                              prev={prevRange}
                              funnel={l.funnel}
                              onFilter={caps.filters ? addFilter : undefined}
                              actions={{
                                onEdit: canManage ? () => { setEditing(l.funnel); setModalOpen(true) } : undefined,
                                onDelete: canManage ? () => setDeleting(l.funnel) : undefined,
                                journeysHref: firstStep && firstStep.category !== 'event' && firstStep.type === 'exact' ? scopeHref(scope, 'journeys', `?entry=${encodeURIComponent(firstStep.value)}`) : null,
                              }}
                            />
                          </motion.div>
                        )}
                      </CascadeRow>
                    )
                  })}
                </CascadeGroup>
              )}
              {pages > 1 && <div className="pt-3"><CardPager page={page} pageCount={pages} onPageChange={setPage} label="funnels" /></div>}
            </section>
          </>
        )}
      </div>
      {canManage && (
        <DeleteFunnelDialog open={!!deleting} funnelName={deleting?.name ?? ''} onCancel={() => setDeleting(null)} onConfirm={remove} />
      )}
      {modalOpen && canManage && (
        <FunnelEditor
          isOpen={modalOpen}
          siteId={siteId}
          dateRange={range}
          apiPeriod={apiPeriod}
          onClose={() => { setModalOpen(false); setEditing(null); setPrefill(null) }}
          initialData={editing ?? undefined}
          prefill={!editing ? prefill ?? undefined : undefined}
          onSubmit={save}
          onDelete={editing ? () => setDeleting(editing) : undefined}
          outboundOn={choicesFrom(site?.script_features).features.outbound}
        />
      )}
    </div>
  )
}

/** The five figures over every funnel of the site: the dashboard's strip. */
function Strip({ list, prevList, before, funnels, failed }: { list?: Record<string, FunnelStats>; prevList?: Record<string, FunnelStats>; before: BeforeState; funnels: Funnel[]; failed: boolean }) {
  const s = useMemo(() => siteFiguresOf(list, prevList), [list, prevList])
  const name = (id: string) => funnels.find((f) => f.id === id)?.name ?? 'A funnel'
  // The line under a figure: the period before when in hand, the loading mark while it loads (null), the failure in
  // words, and the figure's own words where there is no period before.
  const said = (v: number, none: string) => (before === 'ready' ? `${formatNumber(v)} the period before` : before === 'failed' ? BEFORE_DID_NOT_LOAD : before === 'loading' ? null : none)
  // While the range's counts load (a new filter or period after the first load), each figure shows the loading mark:
  // the dash would say nothing was measured (08-12-2026). A failed read keeps its dash and says so below it.
  const loading = !s && !failed
  const pIn = prevList ? Object.values(prevList).reduce((n, x) => n + (entered(x) ?? 0), 0) : 0
  const pOut = prevList ? Object.values(prevList).reduce((n, x) => n + (completed(x) ?? 0), 0) : 0
  const figures: Figure[] = [
    { key: 'entered', icon: <SignIn aria-hidden="true" />, label: 'Entered', value: s ? formatNumber(s.entered) : null, loading, change: s?.enteredChange ?? null, context: failed ? COULD_NOT_LOAD : s ? said(pIn, funnels.length === 1 ? 'across 1 funnel' : `across ${funnels.length} funnels`) : null },
    { key: 'completed', icon: <Target aria-hidden="true" />, label: 'Completed', value: s ? formatNumber(s.completed) : null, loading, change: s?.completedChange ?? null, context: failed ? COULD_NOT_LOAD : s ? said(pOut, 'the funnels completed') : null },
    { key: 'conversion', icon: <FunnelIcon aria-hidden="true" />, label: 'Conversion', value: s?.conversion == null ? null : formatFunnelPct(s.conversion), loading, change: s?.conversionChange ?? null, context: failed ? COULD_NOT_LOAD : s ? 'of every visitor who entered a funnel' : null },
    { key: 'best', icon: <Trophy aria-hidden="true" />, label: 'Best funnel', value: s?.best ? formatFunnelPct(s.best.conversion) : null, loading, change: null, context: failed ? COULD_NOT_LOAD : s ? (s.best ? <Own>{name(s.best.id)}</Own> : 'nobody entered a funnel') : null },
  ]
  return (
    <div className="[container-type:inline-size]">
      <section className={`${FRAME_SURFACE} grid grid-cols-2 cq-[880px]:grid-cols-4`} aria-label="Every funnel at a glance" data-funnels-strip="">
        {figures.map((f, i) => (
          <FigureCell key={f.key} figure={f} className={cn('cqmax-[879.98px]:odd:border-r cqmax-[879.98px]:[&:nth-child(-n+2)]:border-b', i > 0 && 'cq-[880px]:border-l')} />
        ))}
      </section>
    </div>
  )
}
