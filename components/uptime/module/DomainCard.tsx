'use client'
// A domain expiry check's page under the top bar (beta uptime-module, phase 3): ONE card, the answer first, then the
// facts in two columns (owner ruling R32, round 13b's A; the lab's
// Pulse/docs/data/23-11-2026-uptime-page/lab/round/v13/SimplePage.tsx, OneCard). No daily reads, countdown, changes or
// date picker. Its words come from domain.ts (R32, R37, R38), and the top bar's word for the check from ExpiryNow.
import type { ReactNode } from 'react'
import { CalendarCheck, CalendarX, HardDrives, LockSimple, LockSimpleOpen, ShieldCheck, ShieldSlash } from '@phosphor-icons/react'
import { SiteFavicon } from '@/components/sites/SiteFavicon'
import { FRAME_SURFACE } from '@/lib/dashboard/frameClasses'
import { UPTIME_DEGRADED } from '@/lib/ui/state-colors'
import { cn } from '@/lib/utils'
import { INK } from './status'
import type { DomainFact, DomainStage, DomainView } from './domain'

/** The answer's colour: the tiles' green while registered, amber inside the warning, coral once lapsed or gone, grey while unknown. */
export function domainInk(stage: DomainStage): string {
  return stage === 'lapsed' || stage === 'unregistered' ? INK.down
    : stage === 'soon' || stage === 'today' ? UPTIME_DEGRADED
      : stage === 'reading' || stage === 'unpublished' || stage === 'nodate' ? INK.unseen
        : INK.up
}
/** The stages whose answer takes its colour (the card's answer is white otherwise, as R32 drew it). */
const COLOURED: DomainStage[] = ['soon', 'today', 'lapsed', 'unregistered']

/** A fact's mark: the icon (or a favicon) before its value, 16 px, as the setup flow's facts carry. */
const MARK = 'flex h-4 w-4 shrink-0 items-center justify-center text-neutral-400 [&_svg]:h-4 [&_svg]:w-4'

function markOf(f: DomainFact, registrarHost: string): ReactNode {
  switch (f.key) {
    case 'domain': return <SiteFavicon domain={f.value} name={f.value} size={16} className="h-4 w-4 rounded-none object-contain" />
    case 'registrar': return <SiteFavicon domain={registrarHost} name={f.value} size={16} className="h-4 w-4 rounded-none object-contain" />
    case 'registered': return <CalendarCheck />
    case 'servers': return <HardDrives />
    case 'lock': return f.value === 'On' ? <LockSimple /> : <LockSimpleOpen />
    default: return f.value === 'Signed' ? <ShieldCheck /> : <ShieldSlash />
  }
}

export function DomainCard({ view }: { view: DomainView }) {
  const ink = domainInk(view.stage)
  return (
    <section className={`${FRAME_SURFACE} p-6`} data-uptime-block="domain-page" data-domain-stage={view.stage}>
      <div className="flex items-start gap-4" data-domain-answer="">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center border border-white/[0.1] bg-white/[0.03] [&_svg]:h-5 [&_svg]:w-5" aria-hidden="true">
          <CalendarX weight="fill" style={{ color: ink }} />
        </span>
        <div className="min-w-0">
          <p className="text-2xl font-semibold tracking-tight text-white" style={COLOURED.includes(view.stage) ? { color: ink } : undefined}>{view.answer}</p>
          <p className="mt-1 text-sm text-neutral-400 [overflow-wrap:anywhere]">{view.line}</p>
        </div>
      </div>
      {view.facts.length > 0 && (
        <dl className="mt-6 grid gap-x-12 gap-y-3 border-t border-white/[0.06] pt-6 text-sm md:grid-cols-2" data-domain-facts="">
          {view.facts.map((f) => (
            <div key={f.key} className="grid grid-cols-[112px_minmax(0,1fr)] items-start gap-4" data-domain-fact={f.key}>
              <dt className="text-neutral-500">{f.name}</dt>
              <dd className="flex min-w-0 items-start gap-2 text-white">
                <span className={cn(MARK, 'mt-0.5')}>{markOf(f, view.registrarHost)}</span>
                <span className="min-w-0">
                  <span className="block [overflow-wrap:anywhere]">{f.value}</span>
                  {f.line && <span className="block text-neutral-400 [overflow-wrap:anywhere]">{f.line}</span>}
                </span>
              </dd>
            </div>
          ))}
        </dl>
      )}
      {view.retry && <p className="mt-6 border-t border-white/[0.06] pt-4 text-sm text-neutral-400" data-domain-retry="">{view.retry}</p>}
    </section>
  )
}

/** The top bar's word for a domain check, where a page check has StatusNow: a dot, the word, then the date. */
export function ExpiryNow({ stage, word, rest }: { stage: DomainStage; word: string; rest: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2 text-sm" data-uptime-status={`expiry-${stage}`}>
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: domainInk(stage) }} aria-hidden="true" />
      <span className="shrink-0 font-medium text-white">{word}</span>
      {rest && <span className="min-w-0 truncate tabular-nums text-neutral-500">{rest}</span>}
    </span>
  )
}
