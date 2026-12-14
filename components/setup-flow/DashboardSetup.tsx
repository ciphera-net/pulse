'use client'

// The dashboard with the setup inside (R42; the flow plan, section 7.2): before a site's first visit, its dashboard
// shows the setup where the blocks will be: a head that says the dashboard starts with the first visit, the steps for
// adding the script, and Pulse watching the site. The lab's coming-back page (Pulse/docs/data/02-12-2026-onboarding-
// flow-lab/lab/a.tsx, `flow`) with the site's own values and the setup screen's own parts (site-wiring.ts). It is
// drawn with the dashboard's block and the ramps the theme remaps, so it follows the person's theme.
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { Button, Switcher } from '@ciphera-net/facet'
import type { Site } from '@/lib/api/sites'
import { useFeature } from '@/lib/features'
import { useSite } from '@/lib/swr/dashboard'
import { SiteFavicon } from '@/components/sites/SiteFavicon'
import { checkLimitLine } from '@/components/settings/pages/general/install-check'
import { SETUP_FLOW_FLAG } from './flag'
import { FLOW_KEYFRAMES } from './motion'
import { planSheetFor } from './plan'
import { usePlanStep } from './plan-step'
import { CheckRows, PHONE_TABS, RouteBody, RouteLabel, Seen, useCheckView } from './routes'
import { LiveDot, SiteIcon } from './scene'
import { useFlowSite, type FlowWiring } from './site-wiring'
import { ROUTES, type Route } from './state'

/** A dashboard block's own frame (components/dashboard/__tests__/frame-blocks.test.tsx pins these classes). */
const BLOCK = 'glass-block flex min-w-0 flex-col rounded-none border border-white/[0.08] p-6'

/**
 * Whether a site's dashboard shows the setup in its place: for a member of the team, with the setup flow's beta on,
 * while the site has never had a visit. An import-only site has a data window, so it is not "never visited" and keeps
 * its chart. A flag still on its way (`null`) is not on: the page is today's until the flag says otherwise, so a
 * failed read of the flags can never hide the dashboard. Pure.
 */
export function setupWantedFor({ member, flag, neverVisited }: { member: boolean; flag: boolean | null; neverVisited: boolean }): boolean {
  return member && flag === true && neverVisited
}

export interface DashboardSetupState {
  /** The setup stands in the page's place. */
  show: boolean
  /** "Show the dashboard": the page from now on, for as long as this page stays open. */
  done: () => void
  /**
   * The owner's next visit after the first visit, with the plan step not passed (R146): the page gives way to the plan
   * sheet, which rises back into it. Nothing of the page is drawn meanwhile, so the dashboard does not flash first.
   */
  leaving?: boolean
}

/**
 * Pure: whether the owner's visit to a site's dashboard opens the plan sheet first (R146, the third way in). Only when
 * the server says the step was not passed (`setup.done === false`, which a server that does not publish the fact never
 * says), after the site's first visit, while the setup itself is not on the page (it has its own way to the sheet).
 * `wait` while the facts the step needs are still on their way, so the dashboard is not drawn and then taken away.
 */
export function nextVisitPlanStep({
  member,
  firstVisit,
  setupShown,
  setupDone,
  due,
}: {
  member: boolean
  firstVisit: boolean
  setupShown: boolean
  setupDone: boolean | null
  due: boolean | null
}): 'go' | 'wait' | 'stay' {
  if (!member || !firstVisit || setupShown || setupDone !== false) return 'stay'
  if (due === null) return 'wait'
  return due ? 'go' : 'stay'
}

/**
 * The rule above, held: once the setup is shown it stays through the first visit (which it announces, while the
 * site's status turns `active` under it) until the person puts it away. A page loaded after the first visit is
 * today's dashboard, unless the owner's plan step is still to come (`leaving`).
 */
export function useDashboardSetup({
  member,
  neverVisited,
  hasSite,
  siteId,
  firstVisit = false,
}: {
  member: boolean
  neverVisited: boolean
  hasSite: boolean
  siteId?: string
  /** The site's install status is known and past "never installed". */
  firstVisit?: boolean
}): DashboardSetupState {
  const router = useRouter()
  const flag = useFeature(SETUP_FLOW_FLAG)
  const planStep = usePlanStep()
  const wanted = setupWantedFor({ member, flag, neverVisited })
  const [held, setHeld] = useState(false)
  const [finished, setFinished] = useState(false)
  // Held from the render that first wants it (React's pattern for state that follows a value: set while rendering,
  // so no frame of the page can come between the setup and its hold).
  if (wanted && !held) setHeld(true)
  const done = useCallback(() => setFinished(true), [])
  const show = hasSite && (wanted || held) && !finished
  const next = siteId ? nextVisitPlanStep({ member, firstVisit, setupShown: show, setupDone: planStep.setup.done, due: planStep.due }) : 'stay'
  useEffect(() => {
    if (next === 'go' && siteId) router.replace(planSheetFor(siteId))
  }, [next, router, siteId])
  return { show, done, leaving: next !== 'stay' }
}

/** What the status line says, as the setup screen's device tab says it. */
function statusLine(w: FlowWiring): string {
  const { flow, site } = w
  if (flow.live) return 'First visit received'
  if (flow.checking) return `Looking at ${site.domain}`
  if (flow.seen?.local) return 'Seen on your computer'
  return 'Waiting for the first visitor'
}

/**
 * The head: what this page is until the first visit, with a soft tint of the brand's orange across its top. At the
 * first visit it says so and "Show the dashboard" puts it away.
 */
function Head({ w, onShow, onPlan }: { w: FlowWiring; onShow: () => void; onPlan: (() => void) | null }) {
  const { flow, site } = w
  return (
    <section className="glass-block relative overflow-clip rounded-none border border-white/[0.08] px-8 pb-9 pt-8" data-setup-head={flow.live ? 'live' : 'waiting'}>
      {/* The light (R100, 06-12-2026: the soft tint, picked over the orange blur that sat high on the right): a faint
          wash of the brand's orange from the head's top edge, gone by 70% of its height. It has no shape of its own,
          and the theme's own card shows through it in either theme. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-b from-brand-orange/[0.07] to-brand-orange/0 to-70%" data-setup-tint="" />
      <div className="relative">
        <p className="flex items-center gap-2.5 text-sm text-neutral-300" data-setup-status="">
          <LiveDot />
          {statusLine(w)}
        </p>
        <h1 className="mt-4 max-w-[20ch] text-balance font-display text-[2.25rem] font-semibold leading-[1.05] tracking-[-0.03em] text-white">
          {flow.live ? 'The first visit is in' : 'Your dashboard starts with the first visit'}
        </h1>
        <p className="mt-3 max-w-[58ch] text-pretty text-[15px] leading-relaxed text-neutral-400">
          {flow.live
            ? `${site.domain} is sending visits to Pulse. This page is your dashboard from now on.`
            : `${site.domain} is added. The last step is the script on your site. This page turns into your dashboard when the first visit arrives.`}
        </p>
        {/* R146: the owner whose plan step is still to come opens the dashboard as the setup screen does, by the plan
            sheet; anyone else puts the setup away. The page under the head is never interrupted either way. */}
        {flow.live &&
          (onPlan ? (
            <Button className="mt-5 h-10 rounded-none px-4 text-sm" onClick={onPlan} data-open-plan="">
              Open the dashboard
            </Button>
          ) : (
            <Button className="mt-5 h-10 rounded-none px-4 text-sm" onClick={onShow} data-show-dashboard="">
              Show the dashboard
            </Button>
          ))}
      </div>
    </section>
  )
}

/** The site's own home page (its latest capture), or its icon and name until the first capture exists. */
function SitePicture({ w }: { w: FlowWiring }) {
  const { site, preview } = w
  return (
    <div className="relative overflow-hidden border border-white/[0.08] bg-white/[0.03]" style={{ aspectRatio: '1280 / 620' }} data-site-picture={preview ? 'capture' : 'none'}>
      {preview ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- a data URI, as the scroll card and the setup screen draw it */}
          <img src={preview} alt={`The home page of ${site.domain}`} className="absolute inset-0 h-full w-full object-cover object-top" />
          {/* On the picture in both themes, so it keeps the dark palette (`dark-ground`), as the site cards' chips do. */}
          <span className="dark-ground absolute left-3 top-3 flex items-center gap-2 border border-white/[0.1] bg-black px-2.5 py-1.5 text-xs font-medium text-neutral-100">
            <SiteFavicon domain={site.domain} name={site.name} size={14} />
            {site.domain}
          </span>
        </>
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center">
          <SiteIcon host={site.domain} name={site.name} size={56} glyph={32} />
          <div className="px-6">
            <p className="truncate text-base font-medium text-white">{site.name}</p>
            <p className="mt-0.5 truncate text-sm text-neutral-500">{site.domain}</p>
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * Pulse looking at the site by itself, as on the setup screen (R41): the latest look, the next one, "Look now". Past the
 * site's limit (R294) the latest look stays, "Look now" waits, and one line says when a look can start again.
 */
function WatchBlock({ w }: { w: FlowWiring }) {
  const { flow, site, canEdit, lookFailed } = w
  const view = useCheckView(site, flow, flow.asked)
  const head = lookFailed
    ? "The last look couldn't start. Look now to try again."
    : (view?.head ?? (canEdit ? 'The first look is on its way.' : 'Pulse shows the first visit here as soon as it arrives.'))
  return (
    <section className={BLOCK} aria-live="polite" data-site-watch="">
      <SitePicture w={w} />
      <div className="mt-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="text-sm font-medium text-white">Pulse is watching {site.domain}</h2>
        {canEdit && (
          <p className="flex items-center gap-3 text-xs text-neutral-500">
            <span className="tabular-nums" data-next-look="">
              {flow.checking ? 'Looking now' : flow.nextLook !== null ? `Looks again in ${flow.nextLook} s` : null}
            </span>
            <button
              type="button"
              onClick={flow.look}
              disabled={flow.checking || flow.limit !== null}
              className="font-medium text-neutral-300 hover:text-white disabled:text-neutral-600"
              data-look-now=""
            >
              Look now
            </button>
          </p>
        )}
      </div>
      {flow.limit !== null && (
        <p className="mt-0.5 text-xs text-neutral-400" data-check-limit="">
          {checkLimitLine(flow.limit)}
        </p>
      )}
      <p className="mt-0.5 text-xs text-neutral-400">{head}</p>
      <CheckRows view={view} />
      <div className="mt-auto pt-4">
        <Seen site={site} flow={flow} canEdit={canEdit} onAddressChanged={w.onAddressChanged} />
      </div>
    </section>
  )
}

/** The steps for the answer picked in the block's switcher (the setup screen's routes, R43). */
function RouteBlock({ w }: { w: FlowWiring }) {
  const { flow, site } = w
  const route: Route = flow.route ?? 'self'
  return (
    <section className={BLOCK} data-setup-route={route}>
      {/* The head wraps: where the title and the three tabs do not fit on one line, the tabs go under the title. On a
          phone they take the block's width with each icon above its word, as on the setup screen (R120); never a box
          that scrolls with its scrollbar hidden, which cut the third tab and the icons (08-12-2026). */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-3" data-setup-route-head="">
        <h2 className="text-sm font-medium text-white">Add the script</h2>
        <Switcher
          size="sm"
          tone="solid"
          aria-label="Who adds the script"
          className={PHONE_TABS}
          options={ROUTES.map((r) => ({ value: r, label: <RouteLabel route={r} platform={flow.platform} /> }))}
          value={route}
          onChange={(v) => flow.setRoute(v as Route)}
        />
      </div>
      <RouteBody route={route} site={site} flow={flow} />
    </section>
  )
}

/**
 * The setup in the dashboard's place. Before the first visit: the head and the two blocks. At the first visit: the
 * head says so above `children` (the dashboard itself), until "Show the dashboard" calls `onShow`.
 */
export function DashboardSetup({ site, onShow, children }: { site: Site; onShow: () => void; children: ReactNode }) {
  const router = useRouter()
  const { mutate } = useSite(site.id)
  // After a change of address the dashboard's own copy of the site takes the server's answer.
  const onSiteChanged = useCallback((fresh: Site) => void mutate(fresh, { revalidate: false }), [mutate])
  const w = useFlowSite(site, { defaultRoute: 'self', onSiteChanged })
  // The plan step, when the first visit arrives here (R146, the second way in): the person's own press leads to it.
  const planStep = usePlanStep()
  const onPlan = planStep.due === true ? () => router.push(planSheetFor(site.id)) : null
  return (
    <div className="sf-anim flex flex-col gap-3" data-setup-takeover={w.flow.live ? 'live' : 'waiting'}>
      <style>{FLOW_KEYFRAMES}</style>
      {/* The setup keeps a readable width on a wide window; the dashboard that follows the first visit takes the
          page's whole width, as it always does. */}
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-3">
        <Head w={w} onShow={onShow} onPlan={onPlan} />
        {!w.flow.live && (
          <div className="grid gap-3 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] [&>*]:min-w-0">
            <RouteBlock w={w} />
            <WatchBlock w={w} />
          </div>
        )}
      </div>
      {w.flow.live && children}
    </div>
  )
}

/**
 * The page as it stands (`children`), the setup in its place while `setup.show` says so, or nothing while the page
 * gives way to the plan sheet (`setup.leaving`).
 */
export function SetupInPlace({ setup, site, children }: { setup: DashboardSetupState; site: Site | undefined; children: ReactNode }) {
  if (setup.leaving) return null
  if (!setup.show || !site) return <>{children}</>
  return (
    <DashboardSetup site={site} onShow={setup.done}>
      {children}
    </DashboardSetup>
  )
}
