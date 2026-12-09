'use client'
// The rebuilt Search page (beta new-search; plan Pulse/docs/plans/03-12-2026-search-page-overhaul-plan.md, the lab's
// look r9c, rulings R162 to R199). The dashboard's top bar (the engine and Google's kind
// of result on its left, the filter and the dates on its right), then the deck, Keywords by page, the four lists and
// Google's index. Everything reads /sites/:id/gsc/v2/ under the same filters, so the page shows one count.
import { useRef, useState, type ComponentProps } from 'react'
import { CaretRight, Compass, Globe, Image as ImageIcon, Newspaper, VideoCamera } from '@phosphor-icons/react'
import { buttonVariants } from '@ciphera-net/facet'
import FrameToolbar from '@/components/dashboard/FrameToolbar'
import { TabMenu } from '@/components/dashboard/TabMenu'
import DateRangePicker from '@/components/ui/DateRangePicker'
import BingPanel from '@/components/search/BingPanel'
import { SyncStatusLine } from '@/components/integrations/SyncStatusLine'
import { DashboardFrameProvider } from '@/lib/dashboard/frame'
import { FAVICON_SERVICE_URL } from '@/lib/utils/favicon'
import { cn } from '@/lib/utils'
import { useSearchDailyV2, useSearchOverviewV2 } from '@/lib/swr/searchV2'
import { SEARCH_TYPES, type SearchType } from '@/lib/api/searchV2'
import type { GSCStatus } from '@/lib/api/gsc'
import { SearchFilterControls, SearchStateProvider, useSearchState } from './state'
import { SearchDeck } from './SearchDeck'
import { KeywordsByPage } from './KeywordsByPage'
import { SearchLists } from './SearchLists'
import { IndexBlock } from './IndexBlock'

type Engine = 'google' | 'bing'
type Picker = ComponentProps<typeof DateRangePicker>

const BUTTON = cn(buttonVariants({ variant: 'chrome', size: 'toolbar' }), 'min-w-0 gap-2 font-medium ease-apple [&_svg]:size-4')
const TYPE_LABEL: Record<SearchType, string> = { web: 'Web', image: 'Images', video: 'Video', news: 'News', discover: 'Discover' }
/** Each kind's icon (A1, R193: in the button and in the menu). */
const TYPE_ICON: Record<SearchType, typeof Globe> = { web: Globe, image: ImageIcon, video: VideoCamera, news: Newspaper, discover: Compass }
function TypeIcon({ type }: { type: SearchType }) {
  const Mark = TYPE_ICON[type]
  return <Mark className="h-4 w-4 shrink-0 text-neutral-400" aria-hidden="true" />
}
function Caret({ open }: { open: boolean }) {
  return <CaretRight weight="bold" className={cn('text-muted-foreground/70 transition-transform', open && 'rotate-90')} aria-hidden="true" />
}
function EngineMark({ engine }: { engine: Engine }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`${FAVICON_SERVICE_URL}?domain=${engine === 'google' ? 'google.com' : 'bing.com'}&sz=32`} alt="" aria-hidden="true" className="size-4 shrink-0" />
}

/** The engine, as the picker on the bar's left (the funnel picker's chrome button). A chip when there is no choice. */
function EnginePicker({ engine, setEngine, bingConnected }: { engine: Engine; setEngine: (e: Engine) => void; bingConnected: boolean }) {
  const [open, setOpen] = useState(false)
  const anchor = useRef<HTMLSpanElement>(null)
  const name = engine === 'bing' ? 'Bing' : 'Google'
  if (!bingConnected) {
    // One engine connected: it names the engine shown (Bing alone, a site with no Search Console, opens on Bing).
    return <span className={cn(buttonVariants({ variant: 'chrome', size: 'toolbar' }), 'pointer-events-none gap-2 font-medium')}><EngineMark engine={engine} />{name}</span>
  }
  return (
    <>
      <span ref={anchor} className="inline-flex min-w-0">
        <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={`Search engine: ${name}`} onClick={() => setOpen((o) => !o)} className={BUTTON}>
          <EngineMark engine={engine} />
          <span className="min-w-0 truncate">{name}</span>
          <Caret open={open} />
        </button>
      </span>
      <TabMenu
        open={open}
        anchorRef={anchor}
        label="Search engine"
        align="start"
        options={[{ value: 'google' as Engine, label: 'Google' }, { value: 'bing' as Engine, label: 'Bing' }]}
        value={engine}
        onChange={(v) => { setEngine(v); setOpen(false) }}
        onClose={() => setOpen(false)}
      />
    </>
  )
}

/** Google's kind of result (A1, R193): the picker beside Google, each kind with its icon, in the button and the menu. */
function TypePicker() {
  const s = useSearchState()
  const [open, setOpen] = useState(false)
  const anchor = useRef<HTMLSpanElement>(null)
  return (
    <>
      <span ref={anchor} className="inline-flex min-w-0">
        <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={`Google results: ${TYPE_LABEL[s.type]}`} onClick={() => setOpen((o) => !o)} className={BUTTON} data-type-picker={s.type}>
          <TypeIcon type={s.type} />
          <span className="min-w-0 truncate">{TYPE_LABEL[s.type]}</span>
          <Caret open={open} />
        </button>
      </span>
      <TabMenu
        open={open}
        anchorRef={anchor}
        label="Google results"
        align="start"
        options={SEARCH_TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t], icon: <TypeIcon type={t} /> }))}
        value={s.type}
        onChange={(v) => { setOpen(false); s.setType(v) }}
        onClose={() => setOpen(false)}
      />
    </>
  )
}

/** The Google blocks, every one under the page's question. */
function GoogleBlocks() {
  const s = useSearchState()
  const overview = useSearchOverviewV2(s.siteId, s.query)
  const daily = useSearchDailyV2(s.siteId, s.query)
  return (
    <div className="mt-6 space-y-6" data-search-type={s.type}>
      {/* On its way, never failed: the deck draws its loading marks instead of dashes and an empty chart. */}
      <SearchDeck overview={overview.data} daily={daily.data} figuresLoading={!overview.data && !overview.error} chartLoading={!daily.data && !daily.error} />
      <KeywordsByPage />
      <SearchLists />
      <IndexBlock />
    </div>
  )
}

export interface SearchPageV2Props {
  siteId: string
  engine: Engine
  setEngine: (engine: Engine) => void
  bingConnected: boolean
  picker: Picker
  /** The range to read, empty until the page's period is known. */
  range: { start: string; end: string }
  gscStatus: GSCStatus | undefined
  mayWrite: boolean
  settingsHref: string | undefined
}

export function SearchPageV2({ siteId, engine, setEngine, bingConnected, picker, range, gscStatus, mayWrite, settingsHref }: SearchPageV2Props) {
  // R190: a search engine reports days late, so
  // neither day can ever be picked here; the two rows are left out of the list, and the note under it stays only while
  // another row is still greyed.
  const rows = picker.rows?.filter((r) => r.key !== 'today' && r.key !== 'yesterday')
  const footnote = rows?.some((r) => !r.available) ? picker.footnote : null
  const google = engine === 'google'
  return (
    <DashboardFrameProvider>
      <SearchStateProvider siteId={siteId} start={range.start} end={range.end}>
        <div className="mx-auto w-full max-w-7xl px-4 pb-8 sm:px-6" data-search-page="v2">
          <FrameToolbar>
            <EnginePicker engine={engine} setEngine={setEngine} bingConnected={bingConnected} />
            {google && <TypePicker />}
            <div className="hidden flex-1 sm:block" />
            {google && <SearchFilterControls />}
            <DateRangePicker {...picker} rows={rows} footnote={footnote} />
          </FrameToolbar>
          {/* The connection's line only when it needs a word: a sync that failed is said, a healthy one is not. */}
          {google && gscStatus && gscStatus.status === 'error' && (
            <div className="mt-2">
              <SyncStatusLine status={gscStatus.status} lastSyncedAt={gscStatus.last_synced_at} errorMessage={mayWrite ? gscStatus.error_message : null} settingsHref={settingsHref} />
            </div>
          )}
          {google ? <GoogleBlocks /> : <div className="mt-6"><BingPanel siteId={siteId} dateRange={range} /></div>}
        </div>
      </SearchStateProvider>
    </DashboardFrameProvider>
  )
}
