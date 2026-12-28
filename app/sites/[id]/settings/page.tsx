'use client'

import { useParams, useSearchParams, useRouter } from 'next/navigation'
import { useEffect, useRef } from 'react'
import SettingsLoadingState from '@/components/settings/SettingsLoadingState'
import { finishGoogleConnection, GOOGLE_CONNECTING, googleTicket, type GoogleService } from '@/lib/api/google-connect'

const TAB_MAP: Record<string, string> = {
  general:       'general',
  visibility:    'visibility',
  data:          'privacy',
  privacy:       'privacy',
  bot:           'general',
  // Events was called Goals until 17-11-2026 (R69): the first-conversion email's link says ?tab=goals.
  goals:         'events',
  events:        'events',
  integrations:  'integrations',
  // PULSE-121, design §3.10c M13-h: the M13 import notifications' link_url is
  // `/sites/:id/settings?tab=import` (pulse-backend's ImportTabURL). Import is
  // part of Data since the settings overhaul.
  import:        'integrations',
}

export default function SiteSettingsRedirect() {
  const params = useParams()
  const siteId = params.id as string
  const searchParams = useSearchParams()
  const router = useRouter()
  // Back from Google with something to finish: which connection, or null.
  const connecting: GoogleService | null =
    searchParams.get('gsc') === GOOGLE_CONNECTING ? 'gsc' : searchParams.get('ga4') === GOOGLE_CONNECTING ? 'ga4' : null
  const finishing = useRef(false)

  useEffect(() => {
    sessionStorage.setItem('pulse_active_site', siteId)
    // The connection is made here and not where Google sent the browser: only this page knows who is signed in. Then
    // Data says what happened, as it says every other code.
    if (connecting) {
      if (finishing.current) return
      finishing.current = true
      const ticket = googleTicket(window.location.hash)
      // Taken out of the address at once, so neither a reload nor the history brings it again.
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
      const finished = ticket ? finishGoogleConnection(siteId, connecting, ticket) : Promise.resolve('error')
      void finished.then((code) => router.replace(`/settings/site/integrations?${connecting}=${encodeURIComponent(code)}`))
      return
    }
    const gsc = searchParams.get('gsc')
    if (gsc) {
      router.replace(`/settings/site/integrations?gsc=${encodeURIComponent(gsc)}`)
      return
    }
    // M5 (PULSE-140), design §3.12m5a constraint 1: GA4's callback lands the
    // Google popup here with `?tab=import&ga4=<code>`. The Import tab says the
    // code, so it must survive the redirect, as `gsc` does. Data reads both.
    const ga4 = searchParams.get('ga4')
    if (ga4) {
      router.replace(`/settings/site/integrations?ga4=${encodeURIComponent(ga4)}`)
      return
    }
    const tabParam = searchParams.get('tab')
    const tab = tabParam ? (TAB_MAP[tabParam] ?? 'general') : 'general'
    router.replace(`/settings/site/${tab}`)
  }, [siteId, searchParams, router, connecting])

  return connecting ? <SettingsLoadingState rows={6} /> : null
}
