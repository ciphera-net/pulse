'use client'

import type { ReactNode } from 'react'
import { CloudArrowUp } from '@phosphor-icons/react'
import { TermInfoTip } from '@/components/dashboard/MetricInfoTip'
import { useCan } from '@/lib/auth/permissions'
import { Ghost, SkeletonNote, type Note } from '@/components/ui/SkeletonNote'
import { GhostBar, GhostChart, GhostFigure } from '@/components/ui/ghost'
import { cn } from '@/lib/utils'
import { RAIL_W } from './CdnSplitInstrument'

// The CDN page before Bunny is connected, with the setup flow's beta (look E1, components/ui/SkeletonNote): the Edge and
// Origin cards and the live card as the page draws them once connected, every value a bar, every chart a neutral shape
// and the regions' shares left out, and the note on the two cards. The page's title stays above it as it is; the date
// control is left out (there is nothing to read yet).

const CARD = 'relative min-w-0 flex-1 rounded-none border border-border bg-card'

/** A card's head, as CdnSplitInstrument's CardShell draws it. */
function Shell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className={CARD}>
      <div className="flex items-baseline justify-between gap-4 border-b border-border px-4 py-3">
        <span className="text-sm font-medium text-neutral-200">{title}</span>
        <span className="truncate text-xs text-neutral-500">{subtitle}</span>
      </div>
      {children}
    </div>
  )
}

/** A metric: its rail (its name, a bar for its figure, its line) beside a neutral strip. */
function Metric({ label, term, context }: { label: string; term: string; context?: string }) {
  return (
    <div className="flex items-stretch border-t border-border first:border-t-0">
      <div className={cn(RAIL_W, 'relative flex shrink-0 flex-col justify-center border-r border-border px-4 py-3')}>
        <span className="absolute bottom-0 left-0 top-0 w-[2px] bg-brand-orange" />
        <span className="flex items-center gap-1 text-sm text-neutral-400">
          {label}
          <TermInfoTip term={term} />
        </span>
        <GhostFigure />
        <GhostBar className="mt-2 h-2 w-10" />
        {context ? <span className="mt-1.5 text-xs text-neutral-500">{context}</span> : <GhostBar className="mt-2.5 h-2 w-24" />}
      </div>
      <div className="relative min-w-0 flex-1 px-1 py-3">
        <GhostChart className="h-20" />
      </div>
    </div>
  )
}

/** The days' axis under the strips. */
function Axis() {
  return (
    <div className="flex border-t border-border">
      <div className={cn(RAIL_W, 'shrink-0 border-r border-border')} />
      <div className="flex h-7 min-w-0 flex-1 items-center justify-around px-4">
        {[0, 1, 2].map((i) => <GhostBar key={i} className="h-1.5 w-6" />)}
      </div>
    </div>
  )
}

/**
 * The note of a member's page, with the not-connected state's own words: its way to connect for a member who may manage
 * integrations; for one who may not, the title and line with today's sentence on who can connect it, and no button.
 */
export function CdnConnectNote({ connect }: { connect: { heading: string; body: ReactNode; actionLabel: string; href: string; fallback?: string } }) {
  const canManageIntegrations = useCan('integrations.manage')
  return (
    <CdnEmpty
      note={{
        icon: <CloudArrowUp />,
        title: connect.heading,
        description: canManageIntegrations || !connect.fallback ? connect.body : <>{connect.body} {connect.fallback}</>,
        action: canManageIntegrations ? { label: connect.actionLabel, href: connect.href } : undefined,
      }}
    />
  )
}

export default function CdnEmpty({ note }: { note: Note }) {
  return (
    <div data-cdn-empty="">
      <SkeletonNote note={note}>
        <div className="flex flex-col gap-6 lg:flex-row">
          <Shell title="Edge" subtitle="what Bunny absorbed">
            <Metric label="Served from cache" term="cdn_served_from_cache" />
            <Metric label="Cache hit rate" term="cdn_cache_hit_rate" />
            <Axis />
            <div className="border-t border-border">
              <div className="flex items-baseline justify-between gap-4 px-4 py-3">
                <span className="flex items-center gap-1 text-sm font-medium text-neutral-200">
                  Served from
                  <TermInfoTip term="cdn_served_from_regions" />
                </span>
                {/* The page's own line where it has the room; a phone cuts it, so there it is a bar. */}
                <span className="hidden truncate text-xs text-neutral-500 sm:inline">bandwidth by Bunny edge region · selected range</span>
                <GhostBar className="h-2 w-40 max-w-[50%] sm:hidden" />
              </div>
              <div className="space-y-3 px-4 pb-4">
                {[52, 44, 40, 36, 28, 24].map((w, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <GhostBar className="h-3.5 w-5" />
                    <GhostBar className="h-2" style={{ width: `${w}%` }} />
                    <span className="min-w-0 flex-1" />
                    <GhostBar className="h-2 w-10" />
                  </div>
                ))}
              </div>
            </div>
          </Shell>
          <Shell title="Origin" subtitle="what got through to you">
            <Metric label="Origin traffic" term="cdn_origin_traffic" context="left the origin" />
            <Metric label="Origin latency" term="cdn_origin_latency" context="daily average" />
            <Metric label="Errors" term="cdn_errors" />
            <Axis />
            <div className="border-t border-border px-4 py-3">
              <GhostBar className="h-2 w-full" />
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-500">
                {['2xx', '3xx', '4xx', '5xx'].map((k) => (
                  <span key={k} className="flex items-center gap-1.5">
                    {k}
                    <GhostBar className="h-2 w-8" />
                  </span>
                ))}
              </div>
            </div>
            <div className="border-t border-border">
              <div className="flex items-center px-4 pb-1 pt-3 text-xs uppercase tracking-wider text-neutral-500">
                <span className="w-[88px]">Day (UTC)</span>
                <span className="flex-1 text-right">Origin</span>
                <span className="flex-1 text-right">Latency</span>
                <span className="flex-1 text-right">Errors</span>
              </div>
              {Array.from({ length: 10 }, (_, i) => (
                <div key={i} className="flex items-center border-t border-white/[0.03] px-4 py-2.5">
                  <span className="w-[88px]"><GhostBar className="h-2 w-12" /></span>
                  <span className="flex flex-1 justify-end"><GhostBar className="h-2 w-14" /></span>
                  <span className="flex flex-1 justify-end"><GhostBar className="h-2 w-10" /></span>
                  <span className="flex flex-1 justify-end"><GhostBar className="h-2 w-5" /></span>
                </div>
              ))}
            </div>
          </Shell>
        </div>
      </SkeletonNote>
      <Ghost className="mt-6">
        <div className="rounded-none border border-border bg-card">
          <div className="flex items-center justify-between gap-4 border-b border-border px-4 py-2">
            <span className="flex shrink-0 items-center gap-1 text-sm text-neutral-400">
              Last 24 hours
              <TermInfoTip term="cdn_live_card" />
            </span>
            <span className="text-right text-xs text-neutral-600">live · hours are UTC</span>
          </div>
          <div className="flex flex-col lg:flex-row lg:items-stretch">
            <div className="grid shrink-0 grid-cols-3 lg:flex">
              {['Requests', 'Cache hit rate', 'Errors'].map((label) => (
                <div key={label} className="flex min-w-0 flex-col justify-center border-r border-border px-4 py-3 lg:w-40 xl:w-48">
                  <span className="text-sm text-neutral-400">{label}</span>
                  <GhostFigure />
                </div>
              ))}
            </div>
            <div className="min-w-0 flex-1 px-1 py-3">
              <GhostChart className="h-20" />
            </div>
          </div>
        </div>
      </Ghost>
    </div>
  )
}
