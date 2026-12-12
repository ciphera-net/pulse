'use client'

// What a setup screen reads and starts for one site, shared by the setup screen on `/setup/install` (parts 1 and 2)
// and the dashboard with the setup inside (part 4, the flow plan's section 7.2): the install status (polled while the
// first visit is awaited), the dashboard's data window (the first visit is in once it shows it, R295), the install
// check and its looks, the page preview, the platform, the verified mark at the first visit, and a change of the site's
// address.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { toast } from '@ciphera-net/facet'
import { detectFramework, getSiteFresh, setSiteFramework, verifySite, type Site } from '@/lib/api/sites'
import { InstallCheckLimitError, startInstallCheck } from '@/lib/api/install-check'
import { useCan } from '@/lib/auth/permissions'
import { useCountdown } from '@/lib/hooks/useCountdown'
import { useDataWindowRead, useInstallStatus, usePagePreview } from '@/lib/swr/dashboard'
import { useInstallCheck } from '@/lib/swr/install-check'
import { useSitesCache } from '@/lib/swr/sites'
import { trackWelcomePlatformPicked } from '@/lib/welcomeAnalytics'
import type { FlowSite } from './data'
import { useSetupFlow, type Route, type SetupFlow } from './state'

export const flowSite = (site: Site): FlowSite => ({ id: site.id, domain: site.domain, name: site.name, siteKey: site.site_key ?? null })

// * How the setup screens ask for a site's picture while it has none (06-12-2026). A screen opens seconds after its
// * site is added, before the site's first picture is drawn: a few seconds later for a team with the setup flow's beta
// * (the server asks for it at once), else at the capture sweep's next round, 0 to 15 minutes later. A change of
// * address deletes the picture, and the same wait starts again. usePagePreview asks once and keeps that answer for five
// * minutes, so a screen that opened first showed the site's name and icon for as long as it stayed open. So, while
// * there is no picture: every 3 seconds for the first minute, then every 30 seconds, and nothing after 20 minutes (a
// * picture that could not be drawn waits for the sweep's backoff, and the next visit to the screen asks again).
export const PICTURE_ASK = { fastMs: 3_000, fastForMs: 60_000, slowMs: 30_000, stopAfterMs: 20 * 60_000 } as const

// * How the setup screens ask for the dashboard's data window again between the first visit's stamp and the stored
// * visit (R295). The install status turns `active` at the stamp, which the server writes before the visit is stored,
// * and the window shows the visit once it is stored, a second or two later. The server keeps a site's window for up to
// * five minutes (pulse-backend's data window cache), so a window read before the visit was stored can say "no data"
// * for that long: every 3 seconds for the first six minutes, then every 30 seconds, and nothing more after 20 minutes
// * than the window's own refresh every five minutes (a first visit that was never stored shows with the next one).
export const WINDOW_ASK = { fastMs: 3_000, fastForMs: 6 * 60_000, slowMs: 30_000, stopAfterMs: 20 * 60_000 } as const

/** How often to ask again, and for how long. */
interface AskCadence {
  fastMs: number
  fastForMs: number
  slowMs: number
  stopAfterMs: number
}

/**
 * Asks again (`ask`) while `waiting`, on `cadence`: fast at first, then slow, then not at all. A hidden tab does not
 * ask, as SWR's own refresh does not; it asks at the next turn once it is shown. The count starts over each time the
 * wait starts again.
 */
function useAskAgainWhile(waiting: boolean, ask: () => unknown, cadence: AskCadence): void {
  useEffect(() => {
    if (!waiting) return
    const opened = Date.now()
    let timer: ReturnType<typeof setTimeout> | undefined
    const next = (): void => {
      const waited = Date.now() - opened
      if (waited >= cadence.stopAfterMs) return
      timer = setTimeout(
        () => {
          if (document.visibilityState !== 'hidden') void ask()
          next()
        },
        waited < cadence.fastForMs ? cadence.fastMs : cadence.slowMs,
      )
    }
    next()
    return () => clearTimeout(timer)
  }, [waiting, ask, cadence])
}

interface PictureRead {
  data?: { screenshot?: string | null } | null
  error?: unknown
  mutate: () => Promise<unknown>
}

/**
 * Asks for the site's picture again while it has none, as PICTURE_ASK says. The asking starts once the first answer is
 * in (an absent picture, or an error) and ends when a picture arrives. `mutate` is SWR's bound one, which asks the
 * server again whatever the read's five-minute dedupe holds.
 */
export function useAskForPictureUntilTaken(preview: PictureRead): void {
  const taken = Boolean(preview.data?.screenshot)
  const answered = preview.data !== undefined || preview.error !== undefined
  useAskAgainWhile(answered && !taken, preview.mutate, PICTURE_ASK)
}

export interface FlowWiring {
  flow: SetupFlow
  site: FlowSite
  /** The person may edit the site: start a check, change its address, save a platform. */
  canEdit: boolean
  /** The site's page as the latest capture took it (a data URI), or null while there is none. */
  preview: string | null
  /** The latest look could not be started (never because the site's checks are past their limit: `flow.limit`). */
  lookFailed: boolean
  /** Whether the first visit has been seen on this screen (the welcome funnel's "continued" event reads it). Stable. */
  firstVisitSeen: () => boolean
  onAddressChanged: () => Promise<void>
}

export function useFlowSite(
  site: Site,
  {
    defaultRoute,
    onSiteChanged,
  }: {
    /** The answer while the address names none (state.ts). */
    defaultRoute?: Route
    /** The site as the server has it after a change of address: the caller's own copy of the site takes it. */
    onSiteChanged: (fresh: Site) => void
  },
): FlowWiring {
  const { addSite } = useSitesCache()
  const { mutate } = useSWRConfig()
  const canEdit = useCan('sites.edit')

  const status = useInstallStatus(site.id, { poll: true })
  // The first visit is in once the dashboard's window shows it (R295): between the stamp and the stored visit the
  // screen asks for the window again, as WINDOW_ASK says, so it says so seconds after the dashboard has the visit.
  const history = useDataWindowRead(site.id, 'dashboard')
  const storing = status.data?.install_status === 'active' && history.window === null && !history.failed
  useAskAgainWhile(storing, history.refresh, WINDOW_ASK)
  const install = useInstallCheck(site.id, canEdit)
  const preview = usePagePreview(site.id)
  useAskForPictureUntilTaken(preview)

  // The platform Pulse found: stored on the site once detection found one, else asked once here (detection started
  // at sign-up may have outlived its wait there; a found platform is stored by the server).
  const stored = site.detected_framework ?? null
  const detection = useSWR(stored ? null : ['detect-framework', site.domain], () => detectFramework(site.domain), {
    revalidateOnFocus: false,
    shouldRetryOnError: false,
    dedupingInterval: 10 * 60 * 1000,
  })
  const detectedId = stored ?? detection.data?.framework ?? null

  // The looks by themselves start the check without a toast: a look that cannot start says so in the check's own
  // panel and is tried again a minute later. The check's state is the one SWR key the banner and Settings share.
  // Past the site's limit (R294) a look is a wait, never a failure: the latest look stays, no look starts until the
  // limit ends, and the panel says when ("Look now" waits too).
  const [starting, setStarting] = useState(false)
  const [lookFailed, setLookFailed] = useState(false)
  const { secondsLeft: limit, start: waitFor } = useCountdown()
  const run = useCallback(async () => {
    setStarting(true)
    try {
      const st = await startInstallCheck(site.id)
      await mutate(['install-check', site.id], st, { revalidate: false })
      setLookFailed(false)
    } catch (e) {
      if (e instanceof InstallCheckLimitError) {
        waitFor(e.retryAfterSeconds)
        setLookFailed(false)
      } else {
        setLookFailed(true)
      }
    } finally {
      setStarting(false)
    }
  }, [site.id, mutate, waitFor])

  // A pick is the site's platform from now on, as the script panel in Settings keeps it: the install page and the
  // dashboard then show the same steps. The caller's site keeps what was found, so the screen can still say which.
  const onPlatform = useCallback(
    (id: string) => {
      trackWelcomePlatformPicked(id)
      if (!canEdit) return
      setSiteFramework(site.id, id)
        .then((r) => void addSite({ ...site, detected_framework: r.detected_framework }))
        .catch(() => toast.error('Could not save your platform'))
    },
    [canEdit, site, addSite],
  )

  const flow = useSetupFlow({
    status: status.data,
    history,
    check: install.check,
    checking: starting || install.check?.status === 'running',
    run,
    limit,
    detectedId,
    canCheck: canEdit,
    onPlatform,
    defaultRoute,
  })

  // The first visit is the verification a person used to give by pressing "Verify installation": the site's mark
  // follows by itself, as on today's install step.
  const firstEventSeen = useRef(false)
  const verified = useRef(false)
  useEffect(() => {
    if (!flow.live) return
    firstEventSeen.current = true
    if (!canEdit || verified.current) return
    verified.current = true
    void verifySite(site.id).catch(() => {
      // Non-fatal: the screen already says the first visit is in, and the mark is set again by the next one.
      verified.current = false
    })
  }, [flow.live, canEdit, site.id])

  // After a change of address: the site as the server has it now (renamed with its address when it was named after
  // it, its platform cleared), and the reads that depend on the address asked again. The server deleted the old
  // address's picture, so the picture is asked again too: none until the new one is drawn, then the new one.
  const changed = useRef(onSiteChanged)
  useEffect(() => {
    changed.current = onSiteChanged
  })
  const refreshStatus = status.mutate
  const refreshPicture = preview.mutate
  const onAddressChanged = useCallback(async () => {
    const fresh = await getSiteFresh(site.id)
    void addSite(fresh)
    changed.current(fresh)
    void refreshStatus()
    void refreshPicture()
    void mutate(['install-check', site.id])
  }, [site.id, addSite, refreshStatus, refreshPicture, mutate])

  const firstVisitSeen = useCallback(() => firstEventSeen.current, [])
  const fs = useMemo(() => flowSite(site), [site])
  return {
    flow,
    site: fs,
    canEdit,
    preview: preview.data?.screenshot ?? null,
    lookFailed,
    firstVisitSeen,
    onAddressChanged,
  }
}
