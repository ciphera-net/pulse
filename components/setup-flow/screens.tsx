'use client'

// The setup flow's two screens (the flow plan, section 7, parts 1 and 2; picks R40, R41 and R43): the question "Who
// adds Pulse to (the site)?" and the setup screen, with the route on the left and the person's own site on the right
// while the install check looks by itself. The lab's b.tsx and c.tsx (Pulse/docs/data/02-12-2026-onboarding-flow-lab/
// lab/) with the site's own values. The dashboard's rise is part 4: here "Open the dashboard" leaves for it. On a
// phone the question is a sheet of its own that offers to email the link to this step (part 7, R58): the lab's
// phone.tsx, option 2. An edition that sends no email hands the link over its own way there (./edition).
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Button, Switcher } from '@ciphera-net/facet'
import { CaretRight, Check } from '@phosphor-icons/react'
import { sendSetupLink, type SetupLinkAnswer } from '@/lib/api/setup-link'
import { useAuth } from '@/lib/auth/context'
import type { Integration } from '@/lib/integrations'
import { checkLimitLine } from '@/components/settings/pages/general/install-check'
import type { FlowSite } from './data'
import { PhoneLinkHandOff } from './edition'
import { HorizonScene, type HorizonReach } from './horizon'
import { fade, lift } from './motion'
import { PHONE_SEND_BUTTON, SEND_LINE } from './phone'
import { CheckRows, PHONE_TABS, RouteBody, RouteIcon, RouteLabel, Seen, useCheckView } from './routes'
import { ROUTES, type Route, type SetupFlow } from './state'
import { DashboardPeek } from './peek'
import { Device, FootScene, GLASS_PANEL, GLASS_SURFACE, Ground, LiveDot, PANE, PulseBrand, SHEET_SHADOW, SiteIcon, SiteTabs } from './scene'

/**
 * The horizon's box on the setup screen. The device stands in the right half, at about half the width it has on the
 * sign-up page, so that page's box ended inside a wide window and left a black band at its left edge. This reach is
 * past every edge of the page from a 1,024 px window to a 5,000 px one (the lab's scene-edge-check.cjs).
 */
export const SETUP_REACH: HorizonReach = { left: 4200, right: 3200, up: 6000, down: 4200 }

/** A route card's icon tile: 40 px, its icon 20 px in the cards' grey. */
export const TILE = 'flex h-10 w-10 shrink-0 items-center justify-center border border-white/[0.1] bg-white/[0.03] text-neutral-300 [&_svg]:h-5 [&_svg]:w-5'
const TITLE = 'text-balance font-display text-[2rem] font-semibold leading-[1.06] tracking-[-0.03em] text-white sm:text-[2.25rem]'
// One size down on a phone (R120).
const SHEET_TITLE = 'text-balance font-display text-[1.5rem] font-semibold leading-[1.08] tracking-[-0.03em] text-white sm:text-[1.875rem]'
// The question's answers on a phone: by their titles alone, so a step lower than the wide sheet's rows (R58).
export const PHONE_CHOICE =
  'flex w-full items-center gap-4 px-4 py-3 text-left transition-colors hover:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange'

/** The three answers to the question, each with its icon (R43). */
export function choices(platform: Integration | null): { route: Route; title: string; line: string }[] {
  return [
    {
      route: 'self',
      title: 'I add it myself',
      // The line without a platform is mine: the copy round.
      line: platform
        ? `You get the steps for ${platform.name} or another platform. It takes about two minutes.`
        : 'You get the steps for your platform. It takes about two minutes.',
    },
    { route: 'assistant', title: 'My AI assistant adds it', line: 'Claude, ChatGPT or Cursor opens with the prompt ready.' },
    { route: 'someone', title: 'Someone else adds it', line: 'You get an email to send, with the script and a link to the guides.' },
  ]
}

/** The line under the setup screen's title, for the route. The one without a platform is mine: the copy round. */
export function routeLine(route: Route, site: FlowSite, flow: SetupFlow): string {
  if (route === 'assistant') return `Your assistant opens with what it needs for ${site.domain}.`
  if (route === 'someone') return `You email the script to whoever looks after ${site.domain}.`
  const platform = flow.platform
  if (!platform) return 'These steps work on any website.'
  return platform.id === flow.detected?.id
    ? `${site.domain} runs on ${platform.name}, so these are the steps for ${platform.name}.`
    : `These are the steps for ${platform.name}.`
}

/** Where a person leaves the setup for: the dashboard, or the checkout they came to sign up for. */
export interface Leave {
  leave: () => void
  /** The header's words: "Go to the dashboard", or the checkout's. */
  leaveLabel: string
  /** The button's words once the first visit is in: "Open the dashboard", or the checkout's. */
  openLabel: string
  /**
   * What that button does: open the plan step, whose choice raises the dashboard (R130, R145), or, for a person with no
   * plan step left, raise the dashboard waiting at the foot into the real one (lib/dashboard-rise.ts; SetupFlowPage).
   * Without it the button leaves.
   */
  open?: () => void
  /** The frame of the dashboard waiting at the foot, for the rise to start from. */
  peekRef?: RefObject<HTMLDivElement | null>
}

/**
 * The head of a setup screen: the brand, and the way into the app. Shown at every width, so a phone is never left
 * without a way out; 16 px from a phone's edges, as the sheet below it (R120). On a phone the way out is a finger high
 * (44 px) with its words where they were: the padding that makes it so is taken back by an equal negative margin.
 * Without a way out it holds the brand alone: the question before the setup (HeardFrom.tsx, R172) has "Skip" as its
 * one way past.
 */
export function SceneHeader({ leave, leaveLabel }: { leave?: Leave['leave']; leaveLabel?: Leave['leaveLabel'] }) {
  return (
    <header className="relative z-20 flex items-center justify-between gap-6 px-4 py-4 sm:px-10 sm:py-6">
      <PulseBrand />
      {leave && (
        <button type="button" onClick={leave} className="shrink-0 text-sm text-neutral-400 hover:text-white max-sm:-my-3 max-sm:py-3" data-leave="">
          {leaveLabel}
        </button>
      )}
    </header>
  )
}

/**
 * The person's address as this browser can name it, for the lines that say where the link goes: the address once the
 * vault is open, null once it is known to stay locked (the lines then say "the address you signed up with"), and
 * undefined while the vault has not answered. Until it answers the lines say nothing, as the account menu and the
 * profile in Settings wait (lib/auth/context.tsx, VaultState: 'unknown' is never read as 'locked').
 */
function useLinkAddress(): string | null | undefined {
  const { user, vaultState } = useAuth()
  if (vaultState === 'open' && user?.email) return user.email
  if (vaultState === 'locked') return null
  return undefined
}

/** Under the send button: where the link goes (R128 for a vault that stays locked). */
function goesTo(address: string | null): string {
  return address ? `It goes to ${address}.` : 'It goes to the address you signed up with.'
}

/** Under "Check your inbox" (R128 for a vault that stays locked). */
function onItsWay(address: string | null): string {
  return address
    ? `The link is on its way to ${address}. Open it on your computer and go on from there.`
    : 'The link is on its way to the address you signed up with. Open it on your computer and go on from there.'
}

/** What kept a send from going: the server's limit (with the minutes left, rounded up), or anything else. */
type SendFault = { limited: true; minutes: number } | { limited: false }

/**
 * Said under the button that was pressed, on the first sheet in place of where the link goes. Both lines ruled R128
 * (07-12-2026, the active voice). The limit counts every ask, sent or not, so it says what the person did.
 */
function faultLine(fault: SendFault): string {
  if (!fault.limited) return 'Pulse could not send the link just now. Try again in a moment.'
  const wait = fault.minutes === 1 ? '1 minute' : `${fault.minutes} minutes`
  return `You asked for the link five times this hour. You can ask again in ${wait}.`
}

/**
 * The question on a phone (R58, "The phone asks first"; its words R123 and R124): the last step is a script in the
 * site's code, quicker on a computer, so the sheet leads with emailing the person a link back here and keeps the three
 * answers under it by their titles. After a send it says where the link went and sends it once more on request, and
 * "Go on here" brings the sheet back. Only below `sm`: the wide sheet is the question everywhere else. An edition that
 * sends no email (the Community Edition) draws its own way to the computer in the button's place (PhoneLinkHandOff,
 * ./edition), and the sheet never leaves its first state.
 */
function PhoneQuestion({ site, flow, onLinkEmailed }: { site: FlowSite; flow: SetupFlow; onLinkEmailed?: () => void }) {
  const address = useLinkAddress()
  const [sent, setSent] = useState(false)
  // The second send went too: its button says so and sends no third.
  const [again, setAgain] = useState(false)
  const [sending, setSending] = useState(false)
  const [fault, setFault] = useState<SendFault | null>(null)
  const orLabel = useId()
  // A swap of the sheet takes the focus to the new sheet's title, since the button that was pressed went with the old.
  const title = useRef<HTMLHeadingElement>(null)
  const swapped = useRef(false)
  useEffect(() => {
    if (!swapped.current) return
    swapped.current = false
    title.current?.focus()
  }, [sent])

  const send = async () => {
    setSending(true)
    setFault(null)
    let answer: SetupLinkAnswer
    try {
      answer = await sendSetupLink(site.id)
    } catch {
      setFault({ limited: false })
      setSending(false)
      return
    }
    setSending(false)
    if (!answer.sent) {
      setFault({ limited: true, minutes: Math.ceil(answer.retryAfterSeconds / 60) })
      return
    }
    onLinkEmailed?.()
    if (sent) {
      setAgain(true)
      return
    }
    swapped.current = true
    setSent(true)
  }
  const back = () => {
    swapped.current = true
    setSent(false)
    setAgain(false)
    setFault(null)
  }

  return (
    <div className={`w-full px-5 pb-5 pt-6 sm:hidden ${GLASS_SURFACE} ${SHEET_SHADOW}`} data-question-phone={sent ? 'sent' : 'ask'}>
      {sent ? (
        <div key="sent">
          <div className="flex justify-center">
            <span className={TILE} aria-hidden>
              <Check weight="bold" className="text-brand-orange" />
            </span>
          </div>
          <div className="mt-5 text-center">
            <h1 ref={title} tabIndex={-1} className={`${SHEET_TITLE} focus:outline-none`}>
              Check your inbox
            </h1>
            <p className="mx-auto mt-3 text-pretty break-words text-[15px] leading-relaxed text-neutral-400" data-phone-to="">
              {address === undefined ? '\u00a0' : onItsWay(address)}
            </p>
          </div>
          <div className="mt-7 space-y-3" style={fade(380, 60)}>
            <Button
              variant="outline"
              onClick={send}
              isLoading={sending}
              disabled={again}
              className="h-12 w-full rounded-none text-[15px] font-medium"
              data-phone-again=""
            >
              {again ? 'Sent again' : 'Send it again'}
            </Button>
            {fault && (
              <p role="alert" className="text-pretty break-words text-center text-sm text-neutral-400" data-phone-fault="">
                {faultLine(fault)}
              </p>
            )}
            <button
              type="button"
              onClick={back}
              disabled={sending}
              className="block w-full py-3 text-center text-sm text-neutral-400 underline-offset-4 hover:text-white hover:underline disabled:text-neutral-600"
              data-phone-back=""
            >
              Go on here
            </button>
          </div>
        </div>
      ) : (
        <div key="ask">
          <div className="text-center">
            <h1 ref={title} tabIndex={-1} className={`${SHEET_TITLE} focus:outline-none`}>
              Finish on your computer
            </h1>
            <p className="mx-auto mt-3 text-pretty text-[15px] leading-relaxed text-neutral-400">
              Your account is ready. The last step is a script on your site, and that goes quicker on a computer.
            </p>
          </div>
          <div className="mt-7" style={fade(380, 60)}>
            {PhoneLinkHandOff ? (
              // An edition that sends no email: the phone's share menu, or a copy of the link (./edition).
              <PhoneLinkHandOff siteId={site.id} />
            ) : (
              <>
                <Button onClick={send} isLoading={sending} className={PHONE_SEND_BUTTON} data-phone-send="">
                  Email me the link
                </Button>
                {fault ? (
                  <p role="alert" className={SEND_LINE} data-phone-fault="">
                    {faultLine(fault)}
                  </p>
                ) : (
                  <p className={SEND_LINE} data-phone-to="">
                    {address === undefined ? '\u00a0' : goesTo(address)}
                  </p>
                )}
              </>
            )}
            <p id={orLabel} className="mb-3 mt-8 text-sm text-neutral-400">
              Or go on here
            </p>
            <div role="group" aria-labelledby={orLabel} className="space-y-2.5">
              {choices(flow.platform).map((c) => (
                <button key={c.route} type="button" onClick={() => flow.setRoute(c.route)} className={`${PHONE_CHOICE} ${PANE}`} data-phone-choice={c.route}>
                  <span className={TILE}>
                    <RouteIcon route={c.route} platform={flow.platform} />
                  </span>
                  <span className="min-w-0 flex-1 text-[15px] font-medium text-white">{c.title}</span>
                  <CaretRight weight="bold" className="h-3.5 w-3.5 shrink-0 text-neutral-500" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * The question alone (R40): the sheet, and the empty dashboard waiting at the foot of the window (R55). The answer is
 * kept in the address (`?route=`), so a reload or a back button keeps it. Below `sm` the phone's own sheet stands in
 * the wide one's place (R58); both are in the page and the stylesheet shows one, so nothing moves once it has loaded.
 */
export function QuestionScreen({
  site,
  flow,
  leave,
  leaveLabel,
  onLinkEmailed,
}: {
  site: FlowSite
  flow: SetupFlow
  /** The phone's sheet emailed the person the link to this step (the server took it). */
  onLinkEmailed?: () => void
} & Pick<Leave, 'leave' | 'leaveLabel'>) {
  return (
    <Ground>
      <SceneHeader leave={leave} leaveLabel={leaveLabel} />
      <main className="relative z-10 flex flex-1 flex-col px-4 pb-24 sm:px-10 lg:pb-16">
        <div className="lg:flex lg:flex-1 lg:flex-col lg:justify-center" style={lift(420)}>
          <div className={`mx-auto w-full max-w-[560px] px-8 pb-8 pt-9 max-sm:hidden ${GLASS_SURFACE} ${SHEET_SHADOW}`} data-question="">
            <div className="text-center">
              <h1 className={TITLE}>Who adds Pulse to {site.domain}?</h1>
              <p className="mx-auto mt-3 text-pretty text-[15px] leading-relaxed text-neutral-400">
                Your account is ready. The last step is a script on your site.
              </p>
            </div>
            <div className="mt-7 space-y-3" style={fade(380, 60)}>
              {choices(flow.platform).map((c) => (
                <button
                  key={c.route}
                  type="button"
                  onClick={() => flow.setRoute(c.route)}
                  className={`flex w-full items-center gap-4 px-4 py-4 text-left transition-colors hover:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange ${PANE}`}
                  data-route-choice={c.route}
                >
                  <span className={TILE}>
                    <RouteIcon route={c.route} platform={flow.platform} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium text-white">{c.title}</span>
                    <span className="mt-0.5 block text-sm text-neutral-400">{c.line}</span>
                  </span>
                  <CaretRight weight="bold" className="h-3.5 w-3.5 shrink-0 text-neutral-500" />
                </button>
              ))}
            </div>
          </div>
          <PhoneQuestion site={site} flow={flow} onLinkEmailed={onLinkEmailed} />
        </div>
      </main>
      <FootScene host={site.domain} name={site.name} status="Waiting for the first visitor" />
    </Ground>
  )
}

/**
 * The install check over the person's site: what the latest look found, when the next one goes out, and "Look now".
 * A person who may not start a check sees no countdown and no button: the first visit still shows by itself. Past the
 * site's limit (R294) the latest look stays, "Look now" waits, and one line says when a look can start again.
 */
function Watch({ site, flow, canEdit, lookFailed }: { site: FlowSite; flow: SetupFlow; canEdit: boolean; lookFailed: boolean }) {
  const view = useCheckView(site, flow, flow.asked)
  // The lines for a look that could not start and for a person who may not start one are mine: the copy round.
  const head = lookFailed
    ? "The last look couldn't start. Look now to try again."
    : (view?.head ?? (canEdit ? 'The first look is on its way.' : 'Pulse shows the first visit here as soon as it arrives.'))
  return (
    <div className={`px-5 pb-3 pt-4 ${GLASS_PANEL} ${SHEET_SHADOW}`} aria-live="polite" data-watch="">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <p className="text-[15px] font-medium text-white">Pulse is watching {site.domain}</p>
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
    </div>
  )
}

/** The device's screen before the site's first picture exists: its icon and name (part 3 brings the picture sooner). */
function DeviceSite({ site }: { site: FlowSite }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 text-center" data-device-site="">
      <SiteIcon host={site.domain} name={site.name} size={64} glyph={36} />
      <div className="px-6">
        <p className="truncate text-lg font-medium text-white">{site.name}</p>
        <p className="mt-1 truncate text-sm text-neutral-500">{site.domain}</p>
      </div>
    </div>
  )
}

/**
 * The setup screen (R41): the route in a sheet on the left, the person's own site on the right with the check hanging
 * from its foot. Once the first visit is in, the sheet says so and opens the dashboard.
 */
export function SetupScreen({
  site,
  flow,
  canEdit,
  preview,
  lookFailed,
  leave,
  leaveLabel,
  openLabel,
  open,
  peekRef,
  onCopy,
  onAddressChanged,
}: {
  site: FlowSite
  flow: SetupFlow
  canEdit: boolean
  /** The site's page as the daily capture last took it (a data URI), or null when there is none yet. */
  preview: string | null
  /** The latest look could not be started. */
  lookFailed: boolean
  /** The script was copied from the steps. */
  onCopy?: () => void
  onAddressChanged: (host: string) => void | Promise<void>
} & Leave) {
  const route = flow.route ?? 'self'
  const status: ReactNode = flow.live
    ? 'First visit received'
    : flow.checking
      ? `Looking at ${site.domain}`
      : flow.seen?.local
        ? 'Seen on your computer'
        : 'Waiting for the first visitor'
  return (
    <Ground>
      <SceneHeader leave={leave} leaveLabel={leaveLabel} />
      <main className="relative z-10 flex flex-1 flex-col justify-center px-4 pb-24 sm:px-10">
        <div className="mx-auto grid w-full max-w-[1240px] gap-x-14 gap-y-4 sm:gap-y-16 lg:grid-cols-[minmax(0,520px)_minmax(0,1fr)] lg:items-center">
          {/* The route, and once a visit is in, what is true now. */}
          <div className={`relative z-10 min-w-0 px-5 pb-5 pt-6 sm:px-7 sm:pb-7 sm:pt-8 ${GLASS_SURFACE} ${SHEET_SHADOW}`} style={lift(420)} data-setup-sheet={route}>
            {flow.live ? (
              <div key="live" style={fade(320)} data-live="">
                <p className="flex items-center gap-2.5 text-sm text-neutral-300">
                  <LiveDot />
                  First visit received
                </p>
                <h1 className={`mt-4 ${SHEET_TITLE}`}>Pulse is on {site.domain}</h1>
                <p className="mt-2.5 text-pretty text-[15px] leading-relaxed text-neutral-400">
                  The script is in and the first visit has arrived. Your dashboard fills in from here.
                </p>
                <Button onClick={open ?? leave} className="mt-6 h-12 w-full rounded-none text-[15px] font-semibold" data-open-dashboard="">
                  {openLabel}
                </Button>
              </div>
            ) : (
              <>
                <h1 className={SHEET_TITLE}>Add Pulse to {site.domain}</h1>
                <p className="mt-2.5 text-pretty text-[15px] leading-relaxed text-neutral-400">{routeLine(route, site, flow)}</p>
                <Switcher
                  tone="solid"
                  aria-label="Who adds the script"
                  className={`mt-5 ${PHONE_TABS}`}
                  options={ROUTES.map((r) => ({ value: r, label: <RouteLabel route={r} platform={flow.platform} /> }))}
                  value={route}
                  onChange={(v) => flow.setRoute(v as Route)}
                />
                <div key={route} className="mt-6 space-y-5" style={fade(320)}>
                  <Seen site={site} flow={flow} canEdit={canEdit} onAddressChanged={onAddressChanged} />
                  <RouteBody route={route} site={site} flow={flow} onCopy={onCopy} />
                </div>
              </>
            )}
          </div>
          {/* The person's own site on the device, the horizon behind it, and the check hanging from its foot. On a phone
              (R120) the device and the horizon are left out and the check is its own card right under the steps. */}
          <div className="relative min-w-0">
            <div className="relative hidden sm:block" data-setup-device="">
              <HorizonScene reach={SETUP_REACH} />
              <div className="relative">
                <Device src={preview} alt={`The home page of ${site.domain}`} ratio="1280 / 800">
                  {!preview && <DeviceSite site={site} />}
                </Device>
                <SiteTabs host={site.domain} name={site.name} status={status} />
              </div>
            </div>
            {!flow.live && (
              <div className="relative z-20 mx-auto w-full sm:-mt-14 sm:w-[calc(100%-3rem)]">
                <Watch site={site} flow={flow} canEdit={canEdit} lookFailed={lookFailed} />
              </div>
            )}
          </div>
        </div>
      </main>
      {/* The empty dashboard (R55): under the window until the first visit, then at the foot, ready to rise. */}
      <DashboardPeek up={flow.live} frameRef={peekRef} />
    </Ground>
  )
}
