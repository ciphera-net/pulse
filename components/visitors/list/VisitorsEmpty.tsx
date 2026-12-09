'use client'

import { Clock, Eye, Tag, Users } from '@phosphor-icons/react'
import { Select, Switcher } from '@ciphera-net/facet'
import type { ComponentProps } from 'react'
import { TermInfoTip } from '@/components/dashboard/MetricInfoTip'
import { Ghost, SkeletonNote, type Note } from '@/components/ui/SkeletonNote'
import { GhostBar, GhostStrip } from '@/components/ui/ghost'
import { FRAME_CARD_NAME, FRAME_SURFACE } from '@/lib/dashboard/frameClasses'
import VisitorsList, { FIRST_SORT, PHONE_OPTIONS } from './VisitorsList'

// The Visitors page before the site's first visit, with the setup flow's beta (look E1, components/ui/SkeletonNote):
// the strip of four figures and the Visitors block, as the page draws them, every value a bar, and the note on the
// block. Whatever the site's visitor views are set to: the choice comes after the first visit, as the note says.

/** The strip's figures, as VisitorStrip names them. */
export const VISITORS_FIGURES = [
  { icon: <Users aria-hidden="true" />, label: 'Visitors' },
  { icon: <Eye aria-hidden="true" />, label: 'Pages per visitor' },
  { icon: <Clock aria-hidden="true" />, label: 'Time on site' },
  { icon: <Tag aria-hidden="true" />, label: 'Converted' },
]

const NO_LINKS = { dashboard: () => '', journeys: () => '', visitor: () => '' }
const nothing = () => undefined

/**
 * `tabs` are the page's quick tabs (VisitorsListPage), drawn with All selected.
 */
export default function VisitorsEmpty({ siteId, siteTimezone, tabs, note }: { siteId: string; siteTimezone: string; tabs: ComponentProps<typeof Switcher>['options']; note: Note }) {
  return (
    <div className="flex flex-col gap-3" data-visitors-empty="">
      <Ghost>
        <GhostStrip figures={VISITORS_FIGURES} />
      </Ghost>
      <SkeletonNote note={note}>
        <section className={`${FRAME_SURFACE} min-w-0 p-6 [container-type:inline-size]`} data-visitors-block-ghost="">
          <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="flex items-center gap-1.5">
              <span className={FRAME_CARD_NAME}>Visitors</span>
              <TermInfoTip term="visitor_identity" />
            </span>
            <span className="me-auto">
              <GhostBar className="h-2.5 w-24" />
            </span>
            <div className="cq-[440px]:hidden">
              <Select aria-label="The column to show" options={PHONE_OPTIONS} value={FIRST_SORT.key} onChange={nothing} className="h-8 min-w-[8.5rem] text-xs" />
            </div>
            <div className="w-full cq-[640px]:w-auto">
              <Switcher size="sm" tone="solid" aria-label="Which visitors to list" options={tabs} value="all" onChange={nothing} />
            </div>
          </div>
          <VisitorsList
            ghost
            siteId={siteId}
            rows={[]}
            total={0}
            page={1}
            arrival=""
            onPage={nothing}
            sort={FIRST_SORT}
            onSort={nothing}
            phone={FIRST_SORT.key}
            range={{ minutes: 0 }}
            siteTimezone={siteTimezone}
            links={NO_LINKS}
            onFilter={nothing}
          />
        </section>
      </SkeletonNote>
    </div>
  )
}
