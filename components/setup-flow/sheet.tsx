'use client'

// The sheet page the plan step (R131, P1), the payment's return (R132, D1) and the invitation (R133, J1) stand on: one
// glass sheet in front of the horizon, as the setup's question (R40) and the sign-in (R69) stand. The round's lab drew
// it (Pulse/docs/data/02-12-2026-onboarding-flow-lab/lab/pdi-kit.tsx, SheetPage); this is that drawing with the app's
// own scene, horizon and motion. Of kind "setup" (the plan step, the payment's return) the glass stays on a phone, 16 px
// beside the sheet and 20 px inside it (R120); of kind "signin" (the invitation) it gives way to the page below `lg`,
// as the sign-in's does.
import type { CSSProperties, ReactNode } from 'react'
import { UPTIME_DEGRADED, UPTIME_NEG, UPTIME_POS } from '@/components/uptime/uptimeMetrics'
import { HorizonScene } from './horizon'
import { fade, lift } from './motion'
import { PEEK_SHOWN } from './peek'
import { FOOT_REACH, GLASS_SURFACE, Ground, PulseBrand, SHEET_SHADOW } from './scene'

/** Inside a glass sheet: a lighter pane with the ink's hairline, the sign-up page's own (id-frontend GLASS_PANE). */
export const SHEET_PANE = 'border border-white/[0.08] bg-white/[0.05]'

/** The sheet's horizontal padding, which a part reaching the sheet's edges (the price foot) undoes. */
export const SHEET_PAD = 'px-5 pb-6 pt-7 sm:px-8 sm:pb-8 sm:pt-9'

// The horizon stands in the window's lower part, as on the sign-in: from `lg` fixed to the window, so a tall sheet
// scrolls in front of it; below `lg` it follows the page, under the sheet. With the dashboard waiting under the sheet
// (R145) the horizon stands where the setup's question has it (FootScene): its rim just above the dashboard, whose top
// edge is the waiting dashboard's (DashboardPeek, PEEK_SHOWN above the window's foot), the two the same width.
const SHEET_SCENE_CSS = `
.ps-scene { position: relative; z-index: 0; width: 100%; }
.ps-scene-foot { position: absolute; left: 0; right: 0; bottom: 0; height: 5rem; pointer-events: none; background: linear-gradient(to bottom, transparent, #0a0a0a); }
@media (min-width: 1024px) {
  .ps-scene { position: fixed; inset: 0; overflow: clip; pointer-events: none; }
  .ps-move { transform: translateY(max(640px, 74vh)); }
  .ps-scene[data-sheet-scene='dashboard'] .ps-move { transform: translateY(calc(100vh - ${PEEK_SHOWN})); }
  .ps-scene[data-sheet-scene='dashboard'] .ps-flow { margin-top: 0 !important; height: auto !important; }
}
@media (max-width: 1023px) {
  .ps-signin-sheet { border: 0; background: transparent; box-shadow: none; backdrop-filter: none; -webkit-backdrop-filter: none; padding-left: 0; padding-right: 0; }
}
`

function SheetScene({ dashboard }: { dashboard: boolean }) {
  return (
    <div className="ps-scene" aria-hidden data-sheet-scene={dashboard ? 'dashboard' : ''}>
      <div className="ps-move">
        <div className="mx-auto w-full max-w-6xl px-6 sm:px-10">
          <div className="ps-flow mt-10 h-[clamp(160px,30vh,320px)] lg:mt-[clamp(6rem,15vh,9rem)] lg:h-[clamp(200px,38vh,400px)]">
            <div className="relative">
              <HorizonScene reach={dashboard ? FOOT_REACH : undefined} />
            </div>
          </div>
        </div>
      </div>
      <div className="ps-scene-foot" />
    </div>
  )
}

/**
 * A page with ONE glass sheet in front of the horizon: the brand at the top left, `right` at the top right (a way out),
 * and the sheet `width` wide at most (560 px as the setup's question, 512 as the sign-in). `dashboard` is the dashboard
 * waiting under the sheet (R145: a DashboardPeek, which the dashboard rises from), or nothing. `kind` says whose rule a
 * phone follows: "setup" keeps the glass, "signin" lets it give way to the page below `lg` (the lab's two kinds).
 */
export function SheetPage({
  kind = 'setup',
  width,
  right,
  children,
  data,
  dashboard,
}: {
  kind?: 'setup' | 'signin'
  width: 512 | 560
  right?: ReactNode
  children: ReactNode
  data: string
  dashboard?: ReactNode
}) {
  const sheet = kind === 'setup' ? SHEET_PAD : 'ps-signin-sheet px-8 pb-8 pt-9'
  return (
    <Ground>
      <style>{SHEET_SCENE_CSS}</style>
      <header className="relative z-20 flex items-center justify-between gap-6 px-4 py-4 sm:px-10 sm:py-6" data-sheet-header="">
        <PulseBrand />
        {right && <div className="shrink-0 text-sm">{right}</div>}
      </header>
      <main className={`relative z-10 flex flex-1 flex-col ${kind === 'setup' ? 'px-4' : 'px-6'} pb-16 sm:px-10 lg:pb-12`}>
        <div className="lg:flex lg:flex-1 lg:flex-col lg:justify-center" style={lift(420)}>
          <div className={`relative mx-auto w-full ${sheet} ${GLASS_SURFACE} ${SHEET_SHADOW}`} style={{ maxWidth: width }} data-sheet={data} data-sheet-kind={kind}>
            <div style={fade(380, 60)}>{children}</div>
          </div>
        </div>
      </main>
      <SheetScene dashboard={!!dashboard} />
      {dashboard}
    </Ground>
  )
}

/** The sheet's head: an optional mark (the team's square) and line above, the title in display type, its line under it. */
export function SheetHead({ mark, eyebrow, title, line }: { mark?: ReactNode; eyebrow?: ReactNode; title: ReactNode; line?: ReactNode }) {
  return (
    <div className="text-center" data-sheet-head="">
      {mark && <div className="mb-5 flex justify-center" data-sheet-mark="">{mark}</div>}
      {eyebrow && <div className="mb-4 flex justify-center">{eyebrow}</div>}
      <h1 className="text-balance break-words font-display text-[1.75rem] font-semibold leading-[1.08] tracking-[-0.03em] text-white sm:text-[2.125rem]" data-sheet-title="">
        {title}
      </h1>
      {line && <p className="mx-auto mt-3 text-pretty text-[15px] leading-relaxed text-neutral-400" data-sheet-line="">{line}</p>}
    </div>
  )
}

/** A quiet action under a sheet's button, as the sign-in's own quiet links are drawn. */
export const QUIET = 'rounded-none text-sm text-neutral-400 outline-none transition-colors hover:text-white focus-visible:ring-2 focus-visible:ring-brand-orange/40'

/** A section of a sheet: its name, an optional line under it, and what it holds. */
export function Part({ title, line, children, data }: { title: string; line?: ReactNode; children: ReactNode; data: string }) {
  return (
    <section className="pt-7" data-sheet-part={data}>
      <h2 className="text-[15px] font-semibold text-white">{title}</h2>
      {line && <p className="mt-1 text-sm text-neutral-400">{line}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}

/** The slot a fact's mark stands in: the add-site screen's own (AddSite.tsx FACT_MARK), without importing that screen. */
const FACT_MARK = 'flex h-4 w-4 shrink-0 items-center justify-center [&_img]:h-4 [&_img]:w-4 [&_svg]:h-4 [&_svg]:w-4'

/** The facts list the add-site and new-team screens draw: a grey name, then a mark before the value. */
export function Facts({ rows, className = '' }: { rows: { name: string; mark: ReactNode; value: ReactNode; data: string }[]; className?: string }) {
  return (
    <dl className={`grid grid-cols-[auto,1fr] items-start gap-x-6 gap-y-2.5 text-sm ${className}`} data-sheet-facts="">
      {rows.map((r) => (
        <div key={r.data} className="contents">
          <dt className="pt-px text-neutral-500">{r.name}</dt>
          <dd className="flex min-w-0 items-start gap-2 text-white" data-sheet-fact={r.data}>
            <span className={`${FACT_MARK} mt-0.5 text-neutral-400`}>{r.mark}</span>
            <span className="min-w-0 break-words">{r.value}</span>
          </dd>
        </div>
      ))}
    </dl>
  )
}

// ---------------------------------------------------------------- a dot and words (colour lives in the dot)

export type Tone = 'busy' | 'good' | 'bad' | 'warn' | 'quiet'
// The uptime page's status colours; the quiet dot is the still live dot's grey (scene.tsx LiveDot).
const DOT: Record<Exclude<Tone, 'busy' | 'quiet'>, string> = { good: UPTIME_POS, bad: UPTIME_NEG, warn: UPTIME_DEGRADED }

/** A status line's dot. `busy` breathes as the dashboard's live dot does. */
export function Dot({ tone }: { tone: Tone }) {
  if (tone === 'busy') {
    return (
      <span className="relative flex h-2 w-2 shrink-0" aria-hidden data-dot={tone}>
        <span className="absolute inline-flex h-full w-full rounded-full bg-brand-orange" style={{ animation: 'sf-ping 1.8s cubic-bezier(0, 0, 0.2, 1) infinite' }} />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-brand-orange" />
      </span>
    )
  }
  if (tone === 'quiet') return <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-neutral-600" data-dot={tone} />
  const style: CSSProperties = { background: DOT[tone] }
  return <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={style} data-dot={tone} />
}

/** One line: the dot, the words in white, and quieter words after them. The dashboard's status grammar. */
export function StatusWords({ tone, words, rest, data }: { tone: Tone; words: ReactNode; rest?: ReactNode; data?: string }) {
  return (
    <p className="flex items-start gap-2.5 text-left text-sm text-neutral-300" data-status={tone} data-status-of={data}>
      <span className="flex h-5 items-center">
        <Dot tone={tone} />
      </span>
      <span className="min-w-0">
        <span className="text-white">{words}</span>
        {rest && <span className="text-neutral-400"> {rest}</span>}
      </span>
    </p>
  )
}

/** The sign-up page's own moving bar: a wait with no known end. */
export function WaitBar() {
  return (
    <div className="relative h-0.5 w-full overflow-hidden bg-white/[0.08]" role="presentation" data-wait="">
      <div className="absolute inset-y-0 left-0 w-1/3 bg-brand-orange" style={{ animation: 'sf-slide 1.6s cubic-bezier(0.45, 0, 0.55, 1) infinite' }} />
    </div>
  )
}
