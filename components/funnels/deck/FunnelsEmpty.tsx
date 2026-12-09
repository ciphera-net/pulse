'use client'

import { Funnel as FunnelIcon, MagnifyingGlass, SignIn, Target, Trophy } from '@phosphor-icons/react'
import { Input } from '@ciphera-net/facet'
import { SortHead, type Sort, type SortColumn } from '@/components/dashboard/SortHead'
import { TermInfoTip } from '@/components/dashboard/MetricInfoTip'
import { Ghost, SkeletonNote, type Note } from '@/components/ui/SkeletonNote'
import { GhostBar, GhostRows, GhostStrip } from '@/components/ui/ghost'
import { FRAME_CARD_NAME, FRAME_SURFACE } from '@/lib/dashboard/frameClasses'

// The Funnels page with no funnel yet, with the setup flow's beta (look E1, components/ui/SkeletonNote): the strip of
// four figures and the list, as the page draws them, every value a bar, closed rows only, and the note on the list.
// The page's filter and date bar stand above it as they are. "Create funnel" is in the note, so the list's head
// leaves it out: there is nothing in the list to make one beside.

/** The strip's figures, as the page's Strip names them. */
export const FUNNELS_FIGURES = [
  { icon: <SignIn aria-hidden="true" />, label: 'Entered' },
  { icon: <Target aria-hidden="true" />, label: 'Completed' },
  { icon: <FunnelIcon aria-hidden="true" />, label: 'Conversion' },
  { icon: <Trophy aria-hidden="true" />, label: 'Best funnel' },
]

/** The list's steps column, as the list draws it and its head. */
const STEPS = 'ml-4 hidden w-[168px] shrink-0 cq-[880px]:block'

/** `columns` and `sort` are the list's own (FunnelsPage): its number columns and its first order. */
export default function FunnelsEmpty<K extends string>({ columns, sort, note }: { columns: readonly SortColumn<K>[]; sort: Sort<K>; note: Note }) {
  return (
    <div className="flex flex-col gap-4" data-funnels-empty="">
      <Ghost>
        <GhostStrip figures={FUNNELS_FIGURES} />
      </Ghost>
      <SkeletonNote note={note}>
        <section className={`${FRAME_SURFACE} min-w-0 p-6 [container-type:inline-size]`} data-funnels-list-ghost="">
          <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="flex items-center gap-1.5">
              <span className={FRAME_CARD_NAME}>Funnels</span>
              <TermInfoTip term="funnel_provenance" />
            </span>
            <span className="me-auto">
              <GhostBar className="h-2.5 w-10" />
            </span>
            <div className="w-full cq-[380px]:w-60">
              <Input icon={<MagnifyingGlass className="h-4 w-4" aria-hidden="true" />} value="" readOnly tabIndex={-1} placeholder="Search funnels" aria-label="Search funnels" className="h-9 pl-10 text-sm" />
            </div>
          </div>
          <div className="mb-1 flex h-6 items-center justify-between">
            <span className="min-w-0 flex-1 text-[11px] text-neutral-500">Funnel</span>
            <span className={`${STEPS} text-[11px] text-neutral-500`}>Steps</span>
            <SortHead columns={columns} sort={sort} onSort={() => undefined} className="ml-4 gap-3" />
          </div>
          <GhostRows middle={STEPS} cells={columns.map((c) => c.className)} />
        </section>
      </SkeletonNote>
    </div>
  )
}
