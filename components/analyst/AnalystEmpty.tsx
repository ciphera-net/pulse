'use client'

import { useRef } from 'react'
import { ArrowRight, ArrowUp, Compass, DeviceMobile, Files, NotePencil, TrendUp } from '@phosphor-icons/react'
import { SkeletonNote, type Note } from '@/components/ui/SkeletonNote'
import { GhostBar } from '@/components/ui/ghost'
import { useRestOfMain } from '@/components/ui/PageEmptyState'
import { cn } from '@/lib/utils'
import { RAISED } from './raised'

// Analyst before the site's first visit, with the setup flow's beta (look E1, components/ui/SkeletonNote): the page's
// welcome, question box and four suggestions in their places, every word a bar and the mark a neutral square, with no
// glow behind them, and the note in the middle of the page. "New chat" stays where the page draws it. The page itself
// (and assistant-ui) is not loaded: there is nothing to ask about yet.

/** The suggestions' icons, in AnalystPage's order. */
const SUGGESTION_ICONS = [TrendUp, Compass, Files, DeviceMobile]
/** How far each suggestion's two lines reach, in shares of the card. */
const SUGGESTION_LINES: readonly [number, number][] = [[62, 30], [58, 24], [54, 70], [56, 34]]

export default function AnalystEmpty({ note }: { note: Note }) {
  const ref = useRef<HTMLDivElement>(null)
  const height = useRestOfMain(ref)
  return (
    <div ref={ref} style={height === null ? undefined : { minHeight: height }} className="flex flex-col" data-analyst-empty="">
      <SkeletonNote note={note} className="flex flex-1 flex-col">
        <div className="relative flex flex-1 flex-col">
          <div className="absolute right-6 top-0 z-10">
            <span className={cn('inline-flex h-9 items-center gap-2 border border-white/[0.08] px-3.5 text-sm text-neutral-300', RAISED)}>
              <NotePencil className="h-4 w-4" />
              New chat
            </span>
          </div>
          <div className="mx-auto flex w-full max-w-[46rem] flex-1 flex-col px-6">
            <div className="mb-9 mt-auto flex flex-col items-center gap-6 pt-16 text-center sm:pt-0">
              <GhostBar className="h-14 w-14" />
              <div className="flex w-full flex-col items-center gap-2.5">
                <GhostBar className="h-5 w-[64%]" />
                <GhostBar className="h-5 w-[40%]" />
                <GhostBar className="mt-1 h-3 w-[61%]" />
              </div>
            </div>
            <div className="mb-auto flex flex-col gap-4 pb-8">
              <div className="flex flex-col border border-white/[0.12] bg-neutral-900">
                <div className="min-h-[60px] px-4 pb-2 pt-5">
                  <GhostBar className="h-3 w-[38%]" />
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] py-2 pl-4 pr-2">
                  <GhostBar className="h-2.5 w-28" />
                  <span className="inline-flex h-9 w-9 items-center justify-center bg-white/[0.06] text-neutral-500">
                    <ArrowUp className="h-4 w-4" weight="bold" />
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {SUGGESTION_ICONS.map((Icon, i) => (
                  <div key={i} className={cn('flex items-start gap-3.5 border border-white/[0.07] p-4', RAISED)}>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center border border-white/[0.08] bg-neutral-900 text-neutral-400">
                      <Icon className="h-[18px] w-[18px]" />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-2 pt-1">
                      <GhostBar className="h-2.5" style={{ width: `${SUGGESTION_LINES[i][0]}%` }} />
                      <GhostBar className="h-2.5" style={{ width: `${SUGGESTION_LINES[i][1]}%` }} />
                    </span>
                    <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-neutral-700" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </SkeletonNote>
    </div>
  )
}
