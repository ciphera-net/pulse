'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { buttonVariants } from '@ciphera-net/facet'
import { Files } from '@phosphor-icons/react'
import { useAuth } from '@/lib/auth/context'
import { useCan } from '@/lib/auth/permissions'
import { getScheduleSummary } from '@/lib/api/reports'
import { SETTINGS_PAGES, type SettingsPageKey } from '@/components/settings/nav'
import { KitRow, KitRows, KitSection, KitStatus } from '@/components/settings/kit/Kit'
import { cn } from '@/lib/utils'

/**
 * Reports and invoices (R42, option G): scheduled emails stay where they are made, in Sharing, and this page says so
 * with a row and a button. The row leads with how many run across the team's sites (R24). Invoices have no row since
 * 07-12-2026: they go to the team's owner, and the Billing category caption on the page says so.
 */

function hrefOf(key: SettingsPageKey): string {
  const page = SETTINGS_PAGES.find((p) => p.key === key)
  if (!page) throw new Error(`No settings page "${key}"`)
  return page.href
}

const SHARING_HREF = hrefOf('sharing')
const LINK_BUTTON = cn(buttonVariants({ variant: 'outline', size: 'sm' }))

/** What the row can say about the team's scheduled emails. */
type Running =
  | { kind: 'unread' } // this person may not read them (the list needs analytics.export)
  | { kind: 'counting' }
  | { kind: 'counted'; n: number }
  | { kind: 'failed' }

// Every site's schedules, added up by the server in one read, over the sites this person can open. An answer that is
// not a count is a failed read, never a number on the row.
async function countSchedules(): Promise<number> {
  const { running } = await getScheduleSummary()
  if (!Number.isInteger(running) || running < 0) throw new Error('The scheduled email count is not a count')
  return running
}

function useRunningSchedules(): Running {
  const { user } = useAuth()
  const canRead = useCan('analytics.export')
  // Keyed by team, so another team's count is never shown while this one's is read.
  const { data, error } = useSWR(
    canRead && user ? ['settings-notifications-schedule-count', user.org_id ?? null] : null,
    countSchedules,
    { revalidateOnFocus: false },
  )
  if (!canRead) return { kind: 'unread' }
  if (error) return { kind: 'failed' }
  if (data === undefined) return { kind: 'counting' }
  return { kind: 'counted', n: data }
}

/** The state that leads the row's line (R24); nothing while counting, or for someone who may not read the list. */
function runningStatus(running: Running): ReactNode {
  switch (running.kind) {
    case 'counted':
      return running.n > 0 ? <KitStatus tone="live">{`${running.n} running`}</KitStatus> : <KitStatus tone="off">None yet</KitStatus>
    case 'failed':
      return <KitStatus tone="broken">{"Couldn't count them"}</KitStatus>
    case 'counting':
    case 'unread':
      return null
  }
}

// oneSite (ask 18, 29-11-2026): a team with one site reads "for your site" where several read "for each site".
export function ReportsAndInvoices({ alone, oneSite = false }: { alone: boolean; oneSite?: boolean }) {
  const status = runningStatus(useRunningSchedules())

  return (
    <KitSection
      title="Reports"
      description={alone ? 'You set these up in Sharing.' : 'Your team sets these up in Sharing.'}
      icon={<Files />}
    >
      <KitRows>
        <div data-notif-pointer="schedules">
          <KitRow
            label="Scheduled emails"
            caption={
              <>
                {status}
                {status && ' · '}Growth reports emailed on the 1st, set up for {oneSite ? 'your site' : 'each site'} in Sharing.
              </>
            }
            control={
              <Link href={SHARING_HREF} className={LINK_BUTTON}>
                Open Sharing
              </Link>
            }
          />
        </div>
      </KitRows>
    </KitSection>
  )
}
