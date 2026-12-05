'use client'

// What a setup screen reads and starts for one site, shared by the setup screen on `/setup/install` (parts 1 and 2)
// and the dashboard with the setup inside (part 4, the flow plan's section 7.2): the install status (polled while the
// first visit is awaited), the install check and its looks, the page preview, the platform, the verified mark at the
// first visit, and a change of the site's address.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { toast } from '@ciphera-net/facet'
import { detectFramework, getSiteFresh, setSiteFramework, verifySite, type Site } from '@/lib/api/sites'
import { startInstallCheck } from '@/lib/api/install-check'
import { useCan } from '@/lib/auth/permissions'
import { useInstallStatus, usePagePreview } from '@/lib/swr/dashboard'
import { useInstallCheck } from '@/lib/swr/install-check'
import { useSitesCache } from '@/lib/swr/sites'
import { trackWelcomePlatformPicked } from '@/lib/welcomeAnalytics'
import type { FlowSite } from './data'
import { useSetupFlow, type Route, type SetupFlow } from './state'

export const flowSite = (site: Site): FlowSite => ({ id: site.id, domain: site.domain, name: site.name, siteKey: site.site_key ?? null })

export interface FlowWiring {
  flow: SetupFlow
  site: FlowSite
  /** The person may edit the site: start a check, change its address, save a platform. */
  canEdit: boolean
  /** The site's page as the latest capture took it (a data URI), or null while there is none. */
  preview: string | null
  /** The latest look could not be started. */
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
  const install = useInstallCheck(site.id, canEdit)
  const preview = usePagePreview(site.id)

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
  const [starting, setStarting] = useState(false)
  const [lookFailed, setLookFailed] = useState(false)
  const run = useCallback(async () => {
    setStarting(true)
    try {
      const st = await startInstallCheck(site.id)
      await mutate(['install-check', site.id], st, { revalidate: false })
      setLookFailed(false)
    } catch {
      setLookFailed(true)
    } finally {
      setStarting(false)
    }
  }, [site.id, mutate])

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
    check: install.check,
    checking: starting || install.check?.status === 'running',
    run,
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
  // it, its platform cleared), and the reads that depend on the address asked again.
  const changed = useRef(onSiteChanged)
  useEffect(() => {
    changed.current = onSiteChanged
  })
  const refreshStatus = status.mutate
  const onAddressChanged = useCallback(async () => {
    const fresh = await getSiteFresh(site.id)
    void addSite(fresh)
    changed.current(fresh)
    void refreshStatus()
    void mutate(['install-check', site.id])
  }, [site.id, addSite, refreshStatus, mutate])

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
