'use client'

// The install page behind a private link (/install/<token>; R12, built as R96 to R99 ruled): whoever adds the script
// opens it from the link the setup's "Someone else adds it" hands out. No account, and nothing on it leads into the
// app. It is the setup screen's twin (layout A): the steps in the sheet on the left, the site on its device on the
// right with the check under it, the device showing the site's latest picture. Every part is the setup flow's own
// (components/setup-flow); this file only wires them to the page's two reads and its one action
// (lib/api/install-link.ts), which carry the site's address and key, its platform, whether its first visit is in,
// where its script was seen, its latest check, and its picture. Nothing else of the site or its team.
//
// The page takes one look when it opens (unless one ran in the last two minutes), then only "Look now": the server
// lets a site's page start six an hour. It reads itself again every few seconds until the first visit is in.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import useSWR from 'swr'
import { Switcher } from '@ciphera-net/facet'
import {
  readInstallPage,
  readInstallPagePicture,
  startInstallPageCheck,
  type InstallPage as InstallPageData,
  type InstallPageResult,
} from '@/lib/api/install-link'
import type { InstallCheckState } from '@/lib/api/install-check'
import type { FlowSite } from '@/components/setup-flow/data'
import { HorizonScene } from '@/components/setup-flow/horizon'
import { fade, lift } from '@/components/setup-flow/motion'
import { AssistantRoute, RouteLabel, Seen, SelfRoute } from '@/components/setup-flow/routes'
import { Device, GLASS_SURFACE, Ground, LiveDot, PulseBrand, SHEET_SHADOW, SiteIcon, SiteTabs } from '@/components/setup-flow/scene'
import { SETUP_REACH, SHEET_TITLE, Watch } from '@/components/setup-flow/screens'
import { useAskForPictureUntilTaken } from '@/components/setup-flow/site-wiring'
import { useSetupFlow, type Route, type SetupFlow } from '@/components/setup-flow/state'

/** How often the page reads itself while the first visit is awaited. */
export const READ_EVERY_MS = 4_000
/** A look that finished this recently is not repeated when the page opens. */
export const ARRIVAL_LOOK_AFTER_MS = 2 * 60_000

const LINE = 'mt-2.5 text-pretty text-[15px] leading-relaxed text-neutral-400'
// The two ways in for whoever adds the script; "Someone else" is the team's own route, never this page's.
const PAGE_ROUTES: Route[] = ['self', 'assistant']

// The page's words (R98, R99; the round's record: the install page design, section 9a).
export const WORDS = {
  line: (host: string) => `This page has the script for ${host} and the steps to add it. It shows when Pulse sees the script on the site.`,
  installedTitle: (host: string) => `Pulse is on ${host}`,
  installedLine: 'The script is in and the first visit has arrived. You can close this page.',
  gone: { title: 'This link has stopped working', line: "An install link works for 30 days, and the site's team can switch it off sooner. Ask the person who sent it for a new one." },
  notFound: { title: "Pulse can't find this link", line: 'Check that you copied the whole link, or ask the person who sent it for a new one.' },
  unavailable: { title: "This page isn't available right now", line: 'Try the link again in a few minutes.' },
  // A look refused by any of the check's three limits (six an hour for the site, 30 a day for the site, 60 an hour
  // across all install pages). The server gives one answer for all three, so the line is true for each (R102).
  limited: 'Pulse has looked as often as it can for now. Look now works again later.',
} as const

/**
 * The read again every few seconds while the first visit is awaited; nothing once it is in or the link says no.
 *
 * 🔴 Never 0 before the first answer: SWR asks this for its first delay when the page mounts, while the first read is
 * still on its way, and a 0 there starts no timer at all. The function never changes, so nothing would start one
 * later, and the page would never read itself again.
 */
export function readCadence(latest?: InstallPageResult): number {
  if (!latest) return READ_EVERY_MS
  return latest.status === 'ok' && !latest.page.installed ? READ_EVERY_MS : 0
}

const startedAt = (c: InstallCheckState | null | undefined): number => (c?.started_at ? Date.parse(c.started_at) || 0 : 0)

/**
 * The check to show: the page's read, unless the check this page just started is newer than what the read has seen
 * yet (the read catches up a few seconds later). Pure.
 */
export function newestCheck(read: InstallCheckState | null, started: InstallCheckState | null): InstallCheckState | undefined {
  if (!started) return read ?? undefined
  if (!read || read.status === 'none') return started
  return startedAt(started) > startedAt(read) ? started : read
}

/** Whether the page takes its look on opening: no first visit yet, no look running, and none in the last minutes. */
export function wantsArrivalLook(page: InstallPageData, now: number): boolean {
  if (page.installed) return false
  const c = page.check
  if (!c || c.status === 'none') return true
  if (c.status === 'running') return false
  const ended = c.finished_at ? Date.parse(c.finished_at) : NaN
  return !Number.isFinite(ended) || now - ended > ARRIVAL_LOOK_AFTER_MS
}

function Head() {
  return (
    <header className="relative z-20 flex items-center justify-between gap-6 px-6 py-6 sm:px-10">
      <PulseBrand />
    </header>
  )
}

/** A link that cannot open the page, or a page that cannot be read: what is true, and what to do. */
export function EndPage({ title, line }: { title: string; line: string }) {
  return (
    <Ground>
      <Head />
      <main className="relative z-10 flex flex-1 items-center justify-center px-6 pb-24 sm:px-10">
        <div className={`w-full max-w-[520px] px-7 pb-8 pt-8 ${GLASS_SURFACE} ${SHEET_SHADOW}`} style={lift(420)} data-install-end="">
          <h1 className={SHEET_TITLE}>{title}</h1>
          <p className={LINE}>{line}</p>
        </div>
      </main>
    </Ground>
  )
}

/** The device's screen before the site's picture exists: its icon and address (the page has no name for the site). */
function DeviceSite({ site }: { site: FlowSite }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 text-center" data-device-site="">
      <SiteIcon host={site.domain} name={site.name} size={64} glyph={36} />
      <p className="truncate px-6 text-lg font-medium text-white">{site.domain}</p>
    </div>
  )
}

/** What the device's tab says, as the setup screen's says it. */
function statusOf(site: FlowSite, flow: SetupFlow): string {
  if (flow.live) return 'First visit received'
  if (flow.checking) return `Looking at ${site.domain}`
  if (flow.seen?.local) return 'Seen on your computer'
  return 'Waiting for the first visitor'
}

function LivePage({ token, page, refresh }: { token: string; page: InstallPageData; refresh: () => void }) {
  const host = page.site.host
  // The page knows the site by its address and key only: the address stands in for its name too.
  const site = useMemo<FlowSite>(() => ({ id: `install:${host}`, domain: host, name: host, siteKey: page.site.key }), [host, page.site.key])

  useEffect(() => {
    document.title = `Add Pulse to ${host}`
  }, [host])

  // The picture for the device, asked again while there is none (the setup screens' own rule).
  const picture = useSWR(['install-page-picture', token], async () => ({ screenshot: await readInstallPagePicture(token) }), {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    shouldRetryOnError: false,
    dedupingInterval: 5 * 60_000,
  })
  useAskForPictureUntilTaken(picture)
  const shot = picture.data?.screenshot ?? null

  // A look: started here ("Look now", or the one on opening), shown until the read has caught up with it.
  const [started, setStarted] = useState<InstallCheckState | null>(null)
  const [starting, setStarting] = useState(false)
  const [limited, setLimited] = useState(false)
  const [lookFailed, setLookFailed] = useState(false)
  const run = useCallback(async () => {
    setStarting(true)
    setLimited(false)
    setLookFailed(false)
    try {
      const answer = await startInstallPageCheck(token)
      if (answer.status === 'running') setStarted(answer.check)
      else if (answer.status === 'limited') setLimited(true)
      else if (answer.status === 'unavailable') setLookFailed(true)
      // The link stopped working while the page was open: the read says so.
      else refresh()
    } catch {
      setLookFailed(true)
    } finally {
      setStarting(false)
    }
  }, [token, refresh])

  const check = newestCheck(page.check, started)
  const status = useMemo(
    () => ({ install_status: page.installed ? ('active' as const) : ('never_installed' as const), first_event_at: null, last_event_at: null, seen_on: page.seen_on }),
    [page.installed, page.seen_on],
  )
  // canCheck false: no looks by themselves every minute (the page's six an hour would be gone in six minutes).
  const flow = useSetupFlow({
    status,
    check,
    checking: starting || check?.status === 'running',
    run,
    detectedId: page.platform,
    canCheck: false,
    defaultRoute: 'self',
  })

  // One look when the page opens, unless one ran in the last minutes or the first visit is in.
  const looked = useRef(false)
  useEffect(() => {
    if (looked.current) return
    looked.current = true
    if (wantsArrivalLook(page, Date.now())) void run()
    // Once, on the first read the page drew.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const route = flow.route ?? 'self'
  return (
    <Ground>
      <Head />
      <main className="relative z-10 flex flex-1 flex-col justify-center px-6 pb-24 sm:px-10">
        <div className="mx-auto grid w-full max-w-[1240px] grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-16 lg:grid-cols-[minmax(0,520px)_minmax(0,1fr)] lg:items-center">
          <div className={`relative z-10 px-7 pb-7 pt-8 ${GLASS_SURFACE} ${SHEET_SHADOW}`} style={lift(420)} data-install-sheet={route}>
            {flow.live ? (
              <div style={fade(320)} data-live="">
                <p className="flex items-center gap-2.5 text-sm text-neutral-300">
                  <LiveDot />
                  First visit received
                </p>
                <h1 className={`mt-4 ${SHEET_TITLE}`}>{WORDS.installedTitle(host)}</h1>
                <p className={LINE}>{WORDS.installedLine}</p>
              </div>
            ) : (
              <>
                <h1 className={SHEET_TITLE}>Add Pulse to {host}</h1>
                <p className={LINE}>{WORDS.line(host)}</p>
                <Switcher
                  tone="solid"
                  aria-label="Who adds the script"
                  className="mt-5"
                  options={PAGE_ROUTES.map((r) => ({ value: r, label: <RouteLabel route={r} platform={flow.platform} /> }))}
                  value={route}
                  onChange={(v) => flow.setRoute(v as Route)}
                />
                <div key={route} className="mt-6 space-y-5" style={fade(320)}>
                  <Seen site={site} flow={flow} canEdit={false} onAddressChanged={() => undefined} />
                  {route === 'assistant' ? <AssistantRoute site={site} flow={flow} /> : <SelfRoute site={site} flow={flow} />}
                </div>
              </>
            )}
          </div>
          <div className="relative">
            <div className="relative">
              <HorizonScene reach={SETUP_REACH} />
              <div className="relative">
                <Device src={shot} alt={`The home page of ${host}`} ratio="1280 / 800">
                  {!shot && <DeviceSite site={site} />}
                </Device>
                <SiteTabs host={host} name={host} status={statusOf(site, flow)} />
              </div>
            </div>
            {!flow.live && (
              <div className="relative z-20 mx-auto -mt-14 w-[calc(100%-3rem)]">
                <Watch site={site} flow={flow} canEdit lookFailed={lookFailed} selfLooks={false} refusal={limited ? WORDS.limited : null} />
              </div>
            )}
          </div>
        </div>
      </main>
    </Ground>
  )
}

/** The page behind /install/<token>: its read decides what is drawn. */
export function InstallPage({ token }: { token: string }) {
  const read = useSWR(['install-page', token], () => readInstallPage(token), {
    refreshInterval: readCadence,
    dedupingInterval: 2_000,
    revalidateOnFocus: true,
    focusThrottleInterval: 5_000,
    keepPreviousData: true,
    errorRetryCount: 3,
  })
  const { mutate } = read
  const refresh = useCallback(() => void mutate(), [mutate])
  if (read.data === undefined) {
    // The first read: the page's ground and nothing that could turn out wrong.
    if (read.error === undefined) {
      return (
        <Ground>
          <Head />
        </Ground>
      )
    }
    return <EndPage title={WORDS.unavailable.title} line={WORDS.unavailable.line} />
  }
  const r = read.data
  if (r.status === 'gone') return <EndPage title={WORDS.gone.title} line={WORDS.gone.line} />
  if (r.status === 'not_found') return <EndPage title={WORDS.notFound.title} line={WORDS.notFound.line} />
  if (r.status === 'paused') return <EndPage title={WORDS.unavailable.title} line={WORDS.unavailable.line} />
  return <LivePage token={token} page={r.page} refresh={refresh} />
}
