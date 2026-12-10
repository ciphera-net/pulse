'use client'

/**
 * The page every Community Edition account sheet stands on (sign-in, a forgotten password, a new password, an email
 * change link): a copy of the Pulse sign-in's (id-frontend components/pulse-signin/sheet.tsx) without Cloud's "New to
 * Pulse? Create an account", as a Community Edition server is joined by invite.
 */

import { useEffect, useState, type ReactNode, type Ref } from 'react'
import Link from 'next/link'
import { StepIndicator } from '@ciphera-net/facet'
import { PulseBrand } from '@/components/ce/signup/brand'
import { SHEET } from '@/components/ce/signup/glass'
import { HORIZON_CSS, HorizonLight, HorizonScene } from '@/components/ce/signup/horizon'
import { FLOW_KEYFRAMES, fade, lift } from '@/components/ce/signup/motion'

// The horizon stands in the window's lower third, as on the sign-up page's opening. Plain rules, not utilities: the
// scene changes its whole way of standing on the page at `lg`. Below `lg` the sheet's glass gives way to the page.
const SCENE_CSS = `
.si-scene { position: relative; z-index: 0; width: 100%; }
.si-foot { position: absolute; left: 0; right: 0; bottom: 0; height: 5rem; pointer-events: none; background: linear-gradient(to bottom, transparent, #0a0a0a); }
@media (min-width: 1024px) {
  .si-scene { position: fixed; inset: 0; overflow: clip; pointer-events: none; }
  .si-move { transform: translateY(max(640px, 74vh)); }
}
@media (max-width: 1023px) {
  .si-sheet { border: 0; background: transparent; box-shadow: none; backdrop-filter: none; -webkit-backdrop-filter: none; padding-left: 0; padding-right: 0; }
}
`

function Scene() {
  return (
    <div className="si-scene" aria-hidden>
      <div className="si-move">
        <div className="mx-auto w-full max-w-6xl px-6 sm:px-10">
          <div className="mt-10 h-[clamp(160px,30vh,320px)] lg:mt-[clamp(6rem,15vh,9rem)] lg:h-[clamp(200px,38vh,400px)]">
            <div className="relative">
              <HorizonScene />
            </div>
          </div>
        </div>
      </div>
      <div className="si-foot" />
    </div>
  )
}

/** Whether the window is `lg` wide, where the sheet stands as glass and moves in; read after the first paint. */
function useWide(): boolean {
  const [wide, setWide] = useState(false)
  useEffect(() => {
    const query = window.matchMedia('(min-width: 1024px)')
    const read = () => setWide(query.matches)
    read()
    query.addEventListener('change', read)
    return () => query.removeEventListener('change', read)
  }, [])
  return wide
}

/**
 * The sheet's head: the step dots when the screen is one of several steps, the title in display type (it takes the
 * focus when a step changes, for a keyboard or a screen reader), and its line.
 */
export function SheetTitle({
  title,
  sub,
  heading,
  step,
}: {
  title: string
  sub: ReactNode
  heading?: Ref<HTMLHeadingElement>
  step?: { total: number; current: number }
}) {
  return (
    <div className="text-center">
      {step && <StepIndicator total={step.total} current={step.current} className="mx-auto mb-5 w-fit" />}
      <h1
        ref={heading}
        tabIndex={heading ? -1 : undefined}
        className="text-balance font-display text-[2rem] font-semibold leading-[1.06] tracking-[-0.03em] text-white outline-none sm:text-[2.25rem]"
      >
        {title}
      </h1>
      <p className="mx-auto mt-3 text-pretty text-[15px] leading-relaxed text-neutral-400">{sub}</p>
    </div>
  )
}

/** A quiet line under a sheet's button: a link to another page, or a button that changes the screen. */
export function QuietLink({ onClick, href, children, id }: { onClick?: () => void; href?: string; children: ReactNode; id: string }) {
  const cls = 'rounded-none text-sm text-neutral-400 outline-none transition-colors hover:text-white focus-visible:ring-2 focus-visible:ring-brand-orange/40'
  return (
    <p className="text-center">
      {href ? (
        <Link href={href} className={cls} data-sheet-link={id}>
          {children}
        </Link>
      ) : (
        <button type="button" onClick={onClick} className={cls} data-sheet-link={id}>
          {children}
        </button>
      )}
    </p>
  )
}

/** The error line under a sheet's fields, red, read out when it appears. */
export function SheetError({ children }: { children: ReactNode }) {
  return (
    <p role="alert" aria-atomic="true" className="mt-1.5 text-sm text-red-400" data-sheet-error="">
      {children}
    </p>
  )
}

/**
 * The page: the light, the header (the brand), ONE sheet in the middle in front of the horizon. `screen` names what stands in the sheet: a new one starts
 * the sheet's arrival again, as the sign-up page's steps do. `children` is null while nothing may be drawn yet (the
 * sign-in reading the session), so nothing flashes in the middle on the way elsewhere.
 */
export function SheetFrame({ screen, children }: { screen: string; children: ReactNode | null }) {
  const wide = useWide()
  return (
    // overflow-clip, never overflow-hidden: a hidden overflow is still a scroll container.
    <div className="sf-anim relative isolate flex min-h-dvh flex-col overflow-clip bg-neutral-950" data-sheet-page={screen}>
      <style>{FLOW_KEYFRAMES + HORIZON_CSS + SCENE_CSS}</style>
      <HorizonLight />
      <header className="relative z-20 flex items-center justify-between gap-6 px-6 py-6 sm:px-10">
        <PulseBrand />
      </header>
      <main className="relative z-10 flex flex-1 flex-col px-6 sm:px-10 lg:pb-10">
        {children !== null && (
          <div key={screen} className="lg:flex lg:flex-1 lg:flex-col lg:justify-center" style={wide ? lift(420) : undefined}>
            <div className={`si-sheet mx-auto w-full ${SHEET}`} data-sheet="">
              <div style={wide ? fade(380, 60) : undefined}>{children}</div>
            </div>
          </div>
        )}
      </main>
      <Scene />
    </div>
  )
}
