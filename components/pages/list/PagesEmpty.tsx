'use client'

import { ArrowLineDown, Clock, Eye, MagnifyingGlass, SignOut, Stack } from '@phosphor-icons/react'
import { Input, Select } from '@ciphera-net/facet'
import { SortHead } from '@/components/dashboard/SortHead'
import { TermInfoTip } from '@/components/dashboard/MetricInfoTip'
import { Ghost, SkeletonNote, type Note } from '@/components/ui/SkeletonNote'
import { GhostBar, GhostRows, GhostStrip } from '@/components/ui/ghost'
import { FRAME_CARD_NAME, FRAME_SURFACE } from '@/lib/dashboard/frameClasses'
import { COLUMNS, FIRST_SORT, PHONE_OPTIONS } from './PagesList'

// The Pages page with nothing to show, with the setup flow's beta (look E1, components/ui/SkeletonNote): the strip of
// five figures and the list, as the page draws them, every value a bar, and the note on the list. Before the site's
// first visit and under a filter that matches nothing. The page's filter and date bar stand above it as they are.

/** The strip's figures, as PagesStrip names them. */
export const PAGES_FIGURES = [
  { icon: <Eye aria-hidden="true" />, label: 'Pageviews' },
  { icon: <Stack aria-hidden="true" />, label: 'Views per visit' },
  { icon: <Clock aria-hidden="true" />, label: 'Time on page' },
  { icon: <ArrowLineDown aria-hidden="true" />, label: 'Scroll depth' },
  { icon: <SignOut aria-hidden="true" />, label: 'Bounce rate' },
]

export default function PagesEmpty({ note }: { note: Note }) {
  // Each column as the list draws it before a reader picks one for a phone: Views is the picked one.
  const columns = COLUMNS.map((c) => ({ key: c.key, label: c.label, className: c.key === FIRST_SORT.key ? c.on : c.off }))
  return (
    <div className="flex flex-col gap-3" data-pages-empty="">
      <Ghost>
        <GhostStrip figures={PAGES_FIGURES} />
      </Ghost>
      <SkeletonNote note={note}>
        <section className={`${FRAME_SURFACE} min-w-0 p-6 [container-type:inline-size]`} data-pages-list-ghost="">
          <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="flex items-center gap-1.5">
              <span className={FRAME_CARD_NAME}>Pages</span>
              <TermInfoTip term="pages_list" />
            </span>
            <span className="me-auto">
              <GhostBar className="h-2.5 w-14" />
            </span>
            <div className="cq-[380px]:hidden">
              <Select aria-label="The column to show" options={PHONE_OPTIONS} value={FIRST_SORT.key} onChange={() => undefined} className="h-8 min-w-[8.5rem] text-xs" />
            </div>
            <div className="w-full cq-[380px]:w-60">
              <Input icon={<MagnifyingGlass className="h-4 w-4" aria-hidden="true" />} value="" readOnly tabIndex={-1} placeholder="Search pages" aria-label="Search pages" className="h-9 pl-10 text-sm" />
            </div>
          </div>
          <div className="mb-1 flex h-6 items-center justify-between">
            <span className="min-w-0 flex-1 text-[11px] text-neutral-500">Page</span>
            <SortHead columns={columns} sort={FIRST_SORT} onSort={() => undefined} className="ml-4 gap-3" />
          </div>
          <GhostRows cells={columns.map((c) => c.className)} />
        </section>
      </SkeletonNote>
    </div>
  )
}
