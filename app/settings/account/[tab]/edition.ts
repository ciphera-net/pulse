// * The account settings tabs only some editions have: Notifications, the page of every email switch, is Cloud's (the
// * Community Edition sends no email since 10-12-2026). The Community Edition's build replaces this file with
// * community/app/settings/account/[tab]/edition.ts.
import type { ComponentType } from 'react'
import dynamic from 'next/dynamic'

export const EDITION_TABS: Record<string, ComponentType> = {
  notifications: dynamic(() => import('@/components/settings/pages/notifications/NotificationsPage')),
}
