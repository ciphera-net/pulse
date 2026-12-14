'use client'

import { useEffect } from 'react'
import { useParams, useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import { EDITION_TABS } from './edition'

// Your two pages of the settings overhaul (PUL-42): Account (profile, sign-in and security, recovery, devices, security
// activity) and Notifications (every email switch, R41), each on today's route. Notifications comes from the edition
// seam (./edition.ts): an edition that sends no email has none.
const AccountPage = dynamic(() => import('@/components/settings/pages/account/AccountPage'))

const TAB_COMPONENTS: Record<string, React.ComponentType> = {
  profile: AccountPage,
  ...EDITION_TABS,
}

/**
 * Routes a page took in, and old slugs: each lands on its page. "security-alerts" folded into Notifications on
 * 16-10-2026 (OPS-17); security and devices are sections of Account.
 * Where the edition has no Notifications, "security-alerts" lands on Account.
 */
const TAB_REDIRECTS: Record<string, string> = {
  security: 'profile',
  devices: 'profile',
  'security-alerts': EDITION_TABS.notifications ? 'notifications' : 'profile',
}

export default function AccountSettingsTabPage() {
  const params = useParams()
  const router = useRouter()
  const tab = params.tab as string
  const TabComponent = TAB_COMPONENTS[tab]

  useEffect(() => {
    const target = TAB_REDIRECTS[tab]
    if (target) router.replace(`/settings/account/${target}${window.location.search}`)
    else if (!TabComponent) router.replace('/settings/account/profile')
  }, [TabComponent, router, tab])

  if (!TabComponent) return null
  return <TabComponent />
}
