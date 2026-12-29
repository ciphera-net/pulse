'use client'
// Google's index, a block of its own at the end of the Search page (beta new-search; rulings R195 to R197, form c, day
// by day): each of the site's most visited pages is a row with one bar a day over the last 30 days, the
// way a status page draws a service, so a page that fell out of Google shows when. The answer first: how many of the
// pages are in the index. A press on a page filters the Search page by it (R187).
//
// The strip is the status page's own (status.ciphera.net, ported from its live stylesheet; ruling R196): each day a pill on the floor of a 30 px strip,
// 18 px at rest; the pointed day grows to 30 px and the three either side less and less, the rest of the row dims by
// colour (never by opacity), and a label with the day and its state rides under it. No card. Only for a real pointer.
// The days come from pulse-backend's daily index check (gsc_index_checks): a day with no check reads "Not checked yet".
// The four state colours are the status page's own, the same in both themes (theme-guard baseline); the empty pill and
// the label's words follow the theme.
import { useMemo, type CSSProperties, type ReactNode } from 'react'
import { CardPager, useCardPage } from '@/components/dashboard/CardPager'
import { CardFooter } from '@/lib/dashboard/frame'
import { FRAME_CARD, FRAME_CARD_BODY, FRAME_CARD_NAME } from '@/lib/dashboard/frameClasses'
import { cn } from '@/lib/utils'
import { useSearchIndexV2 } from '@/lib/swr/searchV2'
import type { IndexState, SearchIndexPageV2 } from '@/lib/api/searchV2'
import { useSearchState } from './state'
import { SkeletonCard } from '@/components/skeletons'

const DAYS = 30
/** The phone's share of the days: the last two weeks. */
const PHONE_DAYS = 14
const LIMIT = 7
/** The label's alignment near the ends, as the status page's, so a label never runs past the row. */
const EDGE = 4

/** Each state in words (R194's words where the lab had them). */
export const STATE_WORDS: Record<IndexState, string> = {
  indexed: "In Google's index",
  crawled: 'Crawled, not indexed',
  discovered: 'Found, not crawled yet',
  canonical: 'Google chose another page',
  noindex: 'Kept out on purpose',
  notfound: 'Not found',
  unknown: 'Unknown to Google',
  excluded: 'Left out',
  error: 'Not checked',
}

type Strip = 'idx-ok' | 'idx-out' | 'idx-kept' | 'idx-gone' | 'idx-none'
/** The status page's colours: its green for a day in the index, amber for left out, red for missing; grey for a page
 * kept out on purpose, and the empty pill for a day not checked. */
const STRIP_CLASS: Record<IndexState | 'none', Strip> = {
  indexed: 'idx-ok', crawled: 'idx-out', discovered: 'idx-out', canonical: 'idx-out', unknown: 'idx-out', excluded: 'idx-out',
  noindex: 'idx-kept', notfound: 'idx-gone', error: 'idx-none', none: 'idx-none',
}

/** The pages Google does not have first (the ones the site can fix), then the ones it keeps out, then the indexed
 * ones; each group in the check's own order, the most visited first. */
const rankOf = (s: IndexState) => (s === 'indexed' ? 2 : s === 'noindex' ? 1 : 0)
export function orderPages(pages: readonly SearchIndexPageV2[]): SearchIndexPageV2[] {
  return [...pages].sort((a, b) => rankOf(a.state) - rankOf(b.state) || a.rank - b.rank)
}

/**
 * The first day the daily check answered for any page, while the 30 days ending on the last check still hold days
 * before it (the strip then has empty days, which are not missing but not checked yet); null once the strip is whole
 * or when there is no answer. Pure.
 */
export function checkedSince(pages: readonly SearchIndexPageV2[], checkedOn: string | null): string | null {
  if (!checkedOn) return null
  const first = pages.flatMap((p) => p.days.map((d) => d.day)).reduce<string | null>((a, d) => (a == null || d < a ? d : a), null)
  const windowStart = new Date(Date.parse(`${checkedOn}T00:00:00Z`) - (DAYS - 1) * 86_400_000).toISOString().slice(0, 10)
  return first != null && first > windowStart ? first : null
}

/** "4 December" (long) and "4 Dec" (short) for a calendar day, read at noon UTC so no offset moves it. Pure. */
export function dayMonth(isoDay: string, month: 'long' | 'short'): string {
  return new Date(`${isoDay}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month, timeZone: 'UTC' })
}

/** Each of the 30 days ending on the last check, with that page's state that day (null: not checked). */
export function stripOf(p: SearchIndexPageV2, checkedOn: string): { day: string; state: IndexState | null }[] {
  const byDay = new Map(p.days.map((d) => [d.day, d.state]))
  const last = Date.parse(`${checkedOn}T00:00:00Z`)
  return Array.from({ length: DAYS }, (_, i) => {
    const day = new Date(last - (DAYS - 1 - i) * 86_400_000).toISOString().slice(0, 10)
    return { day, state: byDay.get(day) ?? null }
  })
}

const STRIP_CSS = `
.idx-bars{position:relative;--gap:2px;--row:30px;--n:30;--ok:#3ecf8e;--ok-rest:rgba(62,207,142,.75);--out:#fbbf24;--gone:#f8836b;--kept:#525252;--empty:rgb(var(--white) / .045);height:var(--row);display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);margin-inline:calc(var(--gap) / -2)}
.idx-b{display:block;--h:18px;--c:var(--empty);padding:calc(var(--row) - var(--h)) calc(var(--gap) / 2) 0;background:var(--c) content-box;transition:padding-top .16s cubic-bezier(.32,.72,0,1),background-color .16s ease}
.idx-ok{--c:var(--ok-rest)}.idx-out{--c:var(--out)}.idx-gone{--c:var(--gone)}.idx-kept{--c:var(--kept)}.idx-none{--c:var(--empty)}
@media (max-width:639px){.idx-bars{--gap:1px;--n:14}.idx-bars .idx-early{display:none}}
.idx-ro{display:none}
.idx-k{width:6px;height:6px;border-radius:9999px;flex:none;background:var(--kept)}
.idx-k.idx-ok{background:var(--ok)}.idx-k.idx-out{background:var(--out)}.idx-k.idx-gone{background:var(--gone)}
@media (hover:hover) and (pointer:fine){
.idx-b{cursor:default}
.idx-b:hover{--h:30px}
.idx-bars:has(.idx-b:hover) .idx-b{--o:40%}
.idx-bars:has(.idx-b:hover) .idx-b:hover{--h:30px;--o:100%}
.idx-bars:has(.idx-b:hover) .idx-b:hover + .idx-b,.idx-bars:has(.idx-b:hover) .idx-b:has(+ .idx-b:hover){--h:26px;--o:85%}
.idx-bars:has(.idx-b:hover) .idx-b:hover + .idx-b + .idx-b,.idx-bars:has(.idx-b:hover) .idx-b:has(+ .idx-b + .idx-b:hover){--h:23px;--o:70%}
.idx-bars:has(.idx-b:hover) .idx-b:hover + .idx-b + .idx-b + .idx-b,.idx-bars:has(.idx-b:hover) .idx-b:has(+ .idx-b + .idx-b + .idx-b:hover){--h:20px;--o:55%}
.idx-bars:has(.idx-b:hover) .idx-ok:hover{--c:var(--ok)}
@supports (background-color: color-mix(in srgb, red 50%, blue)){.idx-bars:has(.idx-b:hover) .idx-b{background-color:color-mix(in srgb,var(--c) var(--o),rgb(var(--card)))}}
.idx-b:hover > .idx-ro{display:flex;position:absolute;top:calc(100% + 4px);--bw:calc(100% / var(--n));--cx:calc((var(--i) - (30 - var(--n))) * var(--bw) + var(--bw) / 2);left:var(--cx);transform:translateX(-50%);align-items:center;gap:6px;padding:0 4px;background:rgb(var(--card));pointer-events:none;z-index:5;white-space:nowrap;font-size:12px;line-height:16px;color:rgb(var(--neutral-300));font-variant-numeric:tabular-nums}
.idx-b:hover > .idx-ro.idx-al{left:calc(var(--gap) / 2);transform:none}
.idx-b:hover > .idx-ro.idx-ar{left:auto;right:calc(var(--gap) / 2);transform:none}
.idx-ro b{color:rgb(var(--white));font-weight:600}
}
@media (prefers-reduced-motion:reduce){.idx-b{transition:none}}
`

const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '')

function DayRow({ p, checkedOn, marked, onPick }: { p: SearchIndexPageV2; checkedOn: string; marked: boolean; onPick?: () => void }) {
  const days = stripOf(p, checkedOn)
  const Tag = onPick ? 'button' : 'div'
  // The dashboard's row, without its overflow-hidden: the day's label hangs below the row.
  return (
    <Tag
      {...(onPick ? { type: 'button' as const, onClick: onPick } : {})}
      className={cn('interactive-row group relative -mx-2 flex h-9 w-[calc(100%+1rem)] items-center justify-between rounded-none px-2 text-left', onPick && 'cursor-pointer', marked && 'bg-white/[0.06]')}
      data-index-row={p.path}
    >
      <span className="w-28 shrink-0 truncate pr-3 text-white sm:w-48 lg:w-64" translate="no">{p.path}</span>
      <span className="idx-bars min-w-0 flex-1" role="img" aria-label={`Google's check of ${p.path} on each of the last 30 days. Last check: ${STATE_WORDS[p.state]}.`}>
        {days.map(({ day, state }, i) => {
          const words = state == null ? 'Not checked yet' : state === 'excluded' && p.coverage && day === checkedOn ? p.coverage : STATE_WORDS[state]
          return (
            <span key={day} className={cn('idx-b', STRIP_CLASS[state ?? 'none'], i < DAYS - PHONE_DAYS && 'idx-early')} style={{ '--i': i } as CSSProperties} data-index-day={day} data-index-state={state ?? 'none'}>
              <span className={cn('idx-ro', i < EDGE && 'idx-al', i >= DAYS - EDGE && 'idx-ar')}>
                <i className={cn('idx-k', STRIP_CLASS[state ?? 'none'])} />
                <b>{weekday(day)}</b>
                <span>{words}</span>
              </span>
            </span>
          )
        })}
      </span>
    </Tag>
  )
}

/** A foot note in two lengths: the short one below `sm`, where the head has room for about 36 letters. */
const twoLengths = (long: string, short: string): ReactNode => <><span className="sm:hidden">{short}</span><span className="hidden sm:inline">{long}</span></>

export function IndexBlock() {
  const s = useSearchState()
  const { data, error, mutate } = useSearchIndexV2(s.siteId)
  const pages = useMemo(() => orderPages(data?.pages ?? []), [data])
  const inIndex = pages.filter((p) => p.state === 'indexed').length
  const pageCount = Math.max(1, Math.ceil(pages.length / LIMIT))
  const [page, setPage] = useCardPage('search-index', pageCount)
  const shown = pages.slice((page - 1) * LIMIT, page * LIMIT)
  const checkedOn = data?.checked_on ?? null
  // While the strip still holds days before the first check, the head says since when it runs (R201).
  const since = checkedSince(pages, checkedOn)

  let body: ReactNode
  if (error && !data) {
    body = (
      <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-neutral-500">
        <p>Pulse could not load Google&apos;s index checks.</p>
        <button type="button" onClick={() => { void mutate() }} className="text-xs text-neutral-300 underline-offset-2 hover:text-white hover:underline">Try again</button>
      </div>
    )
  } else if (!data) {
    body = <div className="space-y-2" aria-hidden="true">{Array.from({ length: LIMIT }).map((_, i) => <SkeletonCard key={i} className="h-9" />)}</div>
  } else if (!checkedOn || pages.length === 0) {
    body = <p className="py-10 text-center text-sm text-neutral-500">Pulse asks Google about your 30 most visited pages once a day. The first answers come within a day.</p>
  } else {
    body = (
      <div className="space-y-2">
        {shown.map((p) => (
          <DayRow key={p.path} p={p} checkedOn={checkedOn} marked={s.page === p.path} onPick={s.page !== p.path ? () => s.press('page', p.path) : undefined} />
        ))}
        {Array.from({ length: LIMIT - shown.length }).map((_, i) => <div key={`empty-${i}`} className="h-9" aria-hidden="true" />)}
      </div>
    )
  }

  return (
    <section className={FRAME_CARD} data-search-block="index">
      <style>{STRIP_CSS}</style>
      <div className="mb-4 flex items-center justify-between gap-3">
        <span className={FRAME_CARD_NAME}>Google&apos;s index</span>
        {checkedOn && pages.length > 0 && (
          <span className="flex min-w-0 items-baseline gap-3 text-xs">
            <span className="min-w-0 truncate text-neutral-400">
              {twoLengths(`${inIndex} of your ${pages.length} top pages are in Google's index`, `${inIndex} of ${pages.length} in Google`)}
            </span>
            {since && (
              <span className="shrink-0 text-neutral-500" data-search-index-since={since}>
                {twoLengths(`Checked daily since ${dayMonth(since, 'long')}`, `Since ${dayMonth(since, 'short')}`)}
              </span>
            )}
          </span>
        )}
      </div>
      <div className={FRAME_CARD_BODY}>{body}</div>
      <CardFooter>
        <CardPager page={page} pageCount={pageCount} onPageChange={setPage} label="pages" />
      </CardFooter>
    </section>
  )
}
