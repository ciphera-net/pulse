'use client'

/**
 * The Community Edition's first run and its joining by invite (Community Edition plan §18, blocks 1 and 4, as the
 * owner picked them on 07-12-2026): a copy of the Pulse sign-up page (id-frontend components/pulse-signup/
 * signup-page.tsx) with only the Community Edition's differences.
 *
 * - The first run: two steps, the site and then the first account, which becomes the server's admin. No email code, no
 *   recovery phrase, no security check, no Ciphera ID or Terms lines, no "Already have an account?" (nobody has one
 *   yet). The daily check-in's notice (wording round 2, §17 A) stands in small print under the form (block 1 A).
 *   Then "Your server is ready" while Pulse opens on the setup flow's install step.
 * - Joining by invite: the account step alone, "Set up your sign-in, then join {team}." (R148), no step dots, no site,
 *   and "Already have an account? Sign in" in the header.
 */

import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { StepIndicator } from '@ciphera-net/facet'
import { loadSitePicture, sitePicture, type SitePicture } from '@/lib/ce/signup/picture'
import { CeAccountForm as AccountForm } from './account-form'
import { NoticeSmallPrint } from './notice'
import { LiveDot, PulseBrand, SignInLine } from './brand'
import type { ChosenSite, FirstRunFlow, Stage } from './flow'
import { HORIZON_CSS, HorizonLight, HorizonScene } from './horizon'
import { GLASS_PANEL, GLASS_SURFACE, SHEET } from './glass'
import { FLOW_KEYFRAMES, fade, lift, rise } from './motion'
import { LookupNote, SiteChip, SiteField, SiteIcon } from './site'
import { Waiting } from './waiting'

const SETTLE = 'cubic-bezier(0.32, 0.72, 0, 1)'


// Plain rules, not utilities: the scene changes its whole way of standing on the page at `lg`, and moves by a value
// the step sets. In the flow (a phone) the device's box keeps a set height and the page cuts off what runs past it.
const SCENE_CSS = `
.c2-scene { position: relative; z-index: 0; width: 100%; }
.c2-flow { transition: height 800ms ${SETTLE}, margin-top 800ms ${SETTLE}; }
.c2-foot { position: absolute; left: 0; right: 0; bottom: 0; height: 5rem; pointer-events: none; background: linear-gradient(to bottom, transparent, #0a0a0a); }
@media (min-width: 1024px) {
  .c2-scene { position: fixed; inset: 0; overflow: clip; pointer-events: none; }
  .c2-move { transform: translateY(var(--scene-y)); transition: transform 900ms ${SETTLE}; }
  .c2-flow { margin-top: 0 !important; height: auto !important; }
}
/* The device is out of sight until the picture of the visitor's own site is in, then it rises from under the foot of
   the window (R55). Going back to the site step sends it down again. */
.c2-rise { position: relative; transform-origin: 50% 0; transform: translateY(48px) scale(0.985); opacity: 0; visibility: hidden; transition: transform 900ms ${SETTLE}, opacity 360ms ease-out, visibility 0s linear 900ms; will-change: transform; }
.c2-rise.c2-up { transform: none; opacity: 1; visibility: visible; transition: transform 900ms ${SETTLE}, opacity 360ms ease-out, visibility 0s; }
@media (min-width: 1024px) {
  /* From lg up the scene is fixed to the window and cuts off what runs past it. There the device stands READY under
     the foot of the window, drawn with its picture and out of sight (its top edge 48 px below the foot, wherever the
     scene stands), so its rise is only a move: nothing is decoded or painted for the first time on the way up. */
  .c2-rise { transform: translateY(calc(100vh - var(--scene-y) + 48px)) scale(0.985); opacity: 1; visibility: visible; transition: transform 1100ms ${SETTLE}; }
  .c2-rise.c2-up { transform: none; transition: transform 1100ms ${SETTLE}; }
}
@media (prefers-reduced-motion: reduce) { .c2-move, .c2-flow, .c2-rise, .c2-rise.c2-up { transition: none; } }
`

/* ── The device and the horizon ────────────────────────────────────────────────────────────────────────────── */

/**
 * The visitor's site on the device's top edge, once the look-up has found it: its icon and name, and what Pulse is
 * doing about it. From `lg` up the two sit left and right, clear of the step in the middle; a phone joins them.
 */
function SiteTabs({ site, rim = false }: { site: ChosenSite; rim?: boolean }) {
  const tab = `flex h-12 items-center gap-3 whitespace-nowrap ${GLASS_SURFACE}`
  return (
    // `rim`: there is no device to sit on, so the tabs stand on the planet's rim itself. The rim passes 7% of the box's
    // width above its top in the middle (a phone's joined tabs) and about 3% where the two stand apart.
    <div
      className={`absolute inset-x-0 top-0 z-10 flex -translate-y-1/2 justify-center lg:justify-between lg:px-10 ${rim ? '-mt-[7%] lg:-mt-[3%]' : ''}`}
      data-site-tabs={rim ? 'rim' : 'device'}
    >
      <div className={`${tab} pl-2 pr-4`} style={lift(520, 260)}>
        <SiteIcon icon={site.icon} className="h-8 w-8" glyph="h-5 w-5" />
        <span className="max-w-[7.5rem] truncate text-sm font-medium text-white lg:max-w-[14rem]">{site.name ?? site.host}</span>
      </div>
      <div className={`${tab} -ml-px px-4 text-sm text-neutral-300 lg:ml-0`} style={lift(520, 380)}>
        <LiveDot />
        Waiting for the first visitor
      </div>
    </div>
  )
}

/**
 * The picture of the visitor's own site for the device (owner rulings R55, R80): asked for with the ticket the look-up
 * brought, once per ticket (a ticket answers with its picture three times at most), and decoded before the device is
 * told to rise. `last` is the last picture that came, kept while the device goes down so its screen never empties on
 * the way out.
 */
function useSitePicture(
  site: ChosenSite | null,
  setupCode: string | null,
): { now: SitePicture; last: { src: string; host: string } | null } {
  const [got, setGot] = useState<{ ticket: string; host: string; src: string | null } | null>(null)
  const ticket = site?.reached ? (site.picture ?? null) : null
  const host = site?.host ?? ''
  useEffect(() => {
    if (!ticket) return
    let alive = true
    void loadSitePicture(ticket, {
      fetch: window.fetch.bind(window),
      setupCode,
      sleep: (ms) => new Promise((resolve) => window.setTimeout(resolve, ms)),
      now: () => Date.now(),
      alive: () => alive,
      decode: (src) => {
        const image = new Image()
        image.src = src
        return image.decode()
      },
    }).then((src) => {
      if (alive) setGot({ ticket, host, src })
    })
    return () => {
      alive = false
    }
  }, [ticket, host, setupCode])
  return { now: sitePicture(site, got), last: got?.src ? { src: got.src, host: got.host } : null }
}

/**
 * The horizon, and the device once there is something of the visitor's own to show on it (R55). The opening has no
 * device: the horizon stands in the window's lower third, as on ciphera.net. Exported for its test
 * (the sign-up page's rise test, in id-frontend), which draws it from the two fields it reads.
 */
export function Scene({ flow }: { flow: Pick<FirstRunFlow, 'stage' | 'chosen' | 'setupCode'> }) {
  const opening = flow.stage === 'site'
  const picture = useSitePicture(flow.chosen, flow.setupCode)
  // The rise starts a quarter of a second after the step and the picture are both there, never in the same frame as
  // the step's own arrival: the sheet lands first, then the device comes up behind it. Going back to the site step
  // takes it down at once.
  const risingFor = !opening && picture.now.state === 'ready' ? (flow.chosen?.picture ?? null) : null
  const [upFor, setUpFor] = useState<string | null>(null)
  useEffect(() => {
    const timer = window.setTimeout(() => setUpFor(risingFor), risingFor ? 240 : 0)
    return () => window.clearTimeout(timer)
  }, [risingFor])
  const up = risingFor !== null && upFor === risingFor
  // Where the device's box stands in the window from `lg` up. At the opening nothing needs room under the field, so the
  // horizon stands low. After it the device's top edge stands 65% down the window, behind the step's sheet, so the
  // visitor's own site is in view on both sides of the form (the owner's pick, 04-12-2026).
  const sceneY = opening ? 'max(640px, 74vh)' : '65vh'
  const shown = picture.last
  return (
    <div className="c2-scene" style={{ '--scene-y': sceneY } as CSSProperties} data-device={up ? 'up' : picture.now.state}>
      <div className="c2-move">
        <div className="mx-auto w-full max-w-6xl px-6 sm:px-10">
          <div
            className={`c2-flow ${opening ? 'mt-[clamp(6rem,15vh,9rem)] h-[clamp(200px,38vh,400px)]' : 'mt-[clamp(5.5rem,12vh,8rem)] h-[clamp(72px,13vh,140px)]'}`}
          >
            <div className="relative">
              <HorizonScene />
              <div className={`c2-rise ${up ? 'c2-up' : ''}`} aria-hidden={!up}>
                <div className="relative rounded-[30px] bg-[#161616] p-[11px] ring-1 ring-white/25">
                  <div className="overflow-hidden rounded-[21px] bg-card ring-1 ring-white/[0.06]">
                    {/* The screen has the picture's own shape (Pulse draws a 1280 x 800 window), so the site's first
                        screen shows whole, as the approved drawing showed it: no zoom, nothing cut off its sides. */}
                    <div className="relative w-full overflow-hidden bg-[#0a0a0a]" style={{ aspectRatio: '1280 / 800' }}>
                      {shown && (
                        // A `data:` picture of the site's first screen (lib/ce/signup/picture.ts): next/image has
                        // nothing to resize in it.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={shown.src}
                          alt={`The home page of ${shown.host}`}
                          width={1280}
                          height={800}
                          className="absolute inset-0 h-full w-full object-cover object-top"
                        />
                      )}
                    </div>
                  </div>
                </div>
                {/* The site's tabs ride up on the device's top edge. They are on the device as soon as its picture
                    is, while it still waits under the foot: nothing is created in the instant the rise starts. */}
                {flow.chosen && picture.now.state === 'ready' && <SiteTabs key={flow.chosen.host} site={flow.chosen} />}
              </div>
              {/* No picture (the site did not open, or none could be drawn): the tabs stand on the rim. */}
              {flow.chosen && !opening && picture.now.state === 'failed' && (
                <SiteTabs key={`${flow.chosen.host}-rim`} site={flow.chosen} rim />
              )}
            </div>
          </div>
        </div>
      </div>
      {/* The planet's dark disc meets the foot of the page on the page's own ground. */}
      <div aria-hidden className="c2-foot" />
    </div>
  )
}

/* ── The steps ─────────────────────────────────────────────────────────────────────────────────────────────── */

/** Whether the window is at least Tailwind's `lg` wide, where a step is a glass sheet and its inner panes follow. */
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


/** A step after the opening: a glass sheet in front of the horizon, Facet's step dots, the title in display type. */
function StepSheet({
  wide,
  step,
  steps,
  title,
  description,
  heading,
  children,
}: {
  wide: boolean
  step: number
  /** How many dots: two on the first run, none for an invited person (one step). */
  steps: number
  title: string
  description: ReactNode
  /** The title takes the focus when a step opens with no field of its own, so a screen reader follows the walk. */
  heading: RefObject<HTMLHeadingElement | null>
  children: ReactNode
}) {
  return (
    <div className={`mx-auto w-full ${wide ? SHEET : 'max-w-md pt-[clamp(0.5rem,4vh,3rem)]'}`}>
      <div className="text-center">
        {steps > 1 && <StepIndicator total={steps} current={step} className="mx-auto w-fit" />}
        <h1
          ref={heading}
          tabIndex={-1}
          className="mt-5 text-balance font-display text-[2rem] font-semibold leading-[1.06] tracking-[-0.03em] text-white outline-none sm:text-[2.25rem]"
        >
          {title}
        </h1>
        <p className="mx-auto mt-3 text-pretty text-[15px] leading-relaxed text-neutral-400">{description}</p>
      </div>
      {/* The step's own content fades in; the sheet itself only lifts, so its glass is there from the first frame. */}
      <div className="mt-7 space-y-5" style={wide ? fade(380, 60) : undefined}>
        {children}
      </div>
    </div>
  )
}

function Steps({ flow, wide, heading }: { flow: FirstRunFlow; wide: boolean; heading: RefObject<HTMLHeadingElement | null> }) {
  if (flow.stage === 'site') {
    return (
      <div className="mx-auto w-full max-w-3xl pt-[clamp(1rem,6vh,4.5rem)] text-center">
        <StepIndicator total={flow.steps} current={flow.step} className="mx-auto w-fit" />
        <h1 className="mt-6 text-balance font-display text-[2.5rem] font-semibold leading-[1.03] tracking-[-0.035em] text-white sm:text-6xl">
          Which site do you want to measure?
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-lg leading-relaxed text-neutral-400">
          Enter its address and Pulse takes a look.
        </p>
        {/* What the look-up says hangs under the field, in front of the horizon, so the device never moves for it. */}
        <div className="relative mx-auto mt-8 w-full max-w-xl text-left">
          <SiteField flow={flow} surface={GLASS_SURFACE} />
          <div aria-live="polite" className="absolute inset-x-0 top-full z-20 pt-3">
            <LookupNote flow={flow} surface={GLASS_PANEL} />
          </div>
        </div>
      </div>
    )
  }
  if (flow.stage === 'account') {
    return (
      <StepSheet
        wide={wide}
        step={flow.step}
        steps={flow.steps}
        heading={heading}
        title="Create your account"
        description={
          // The team's name is the server's answer to the invite code, drawn as text, never a value from the address.
          // Until it is known, and for good when the look-up gives nothing, the line is the step's own (R148).
          flow.invited
            ? flow.team
              ? `Set up your sign-in, then join ${flow.team}.`
              : 'Set up your sign-in, then join your team.'
            : "You will be this server's admin. Invite your team once you are in."
        }
      >
        {/* An invited person was asked for no site (R136): no site to show, none to change. */}
        {!flow.invited && <SiteChip flow={flow} glass={wide} />}
        <AccountForm flow={flow} />
        {!flow.invited && <NoticeSmallPrint />}
      </StepSheet>
    )
  }
  return (
    <StepSheet wide={wide} step={flow.step} steps={flow.steps} heading={heading} title="Your server is ready" description="Next, add the script to your site.">
      <Waiting label="Opening Pulse" hint="a few seconds" />
    </StepSheet>
  )
}

/** The stages that open with no field to put the cursor in: there the title takes the focus. */
const TITLE_TAKES_FOCUS: readonly Stage[] = ['ready']

export function FirstRun({ flow }: { flow: FirstRunFlow }) {
  const wide = useWide()
  const opening = flow.stage === 'site'
  const heading = useRef<HTMLHeadingElement | null>(null)
  const first = useRef(true)
  useEffect(() => {
    // Not on the page's first paint: the opening's field has the cursor.
    if (first.current) {
      first.current = false
      return
    }
    if (TITLE_TAKES_FOCUS.includes(flow.stage)) heading.current?.focus()
  }, [flow.stage])
  return (
    // overflow-clip, never overflow-hidden: a hidden overflow is still a scroll container (the home hero's own note).
    <div className="sf-anim relative isolate flex min-h-dvh flex-col overflow-clip bg-neutral-950">
      <style>{FLOW_KEYFRAMES + HORIZON_CSS + SCENE_CSS}</style>
      <HorizonLight />

      <header className="relative z-20 flex items-center justify-between gap-6 px-6 py-6 sm:px-10">
        <PulseBrand />
        {flow.invited && <SignInLine href="/login" className="hidden shrink-0 sm:block" />}
      </header>

      <main className="relative z-10 flex flex-1 flex-col px-6 sm:px-10 lg:pb-10">
        {/* After the opening a step stands in the middle of what the header leaves, in front of the horizon. */}
        <div
          key={flow.stage}
          className={opening ? '' : 'lg:flex lg:flex-1 lg:flex-col lg:justify-center'}
          style={!opening && wide ? lift(420) : rise(360)}
        >
          <Steps flow={flow} wide={wide} heading={heading} />
        </div>
      </main>

      <Scene flow={flow} />
    </div>
  )
}
