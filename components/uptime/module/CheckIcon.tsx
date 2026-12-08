'use client'
// A check's icon (owner ruling R14: the picker's items carry favicons or icons), as the site picker draws a site's: the
// favicon of the address it checks (the app's SiteFavicon, from Sigil, with its monogram when there is none), and an
// icon for a check whose address would not say what it is (a heartbeat, a domain's expiry: phase 3).
import { CalendarX, Heartbeat } from '@phosphor-icons/react'
import { SiteFavicon } from '@/components/sites/SiteFavicon'
import type { CheckInfo } from './model'

/**
 * The host a check asks, or '' when it has none: the host of an address (a page, a word, an API), or the bare name a port
 * or a DNS check asks (`mail.example.com:587`, `example.com (A record)`).
 */
export const hostOf = (target: string) =>
  target.match(/^https?:\/\/([^/\s:?#]+)/)?.[1] ?? target.match(/^([a-z0-9_-]+(?:\.[a-z0-9_-]+)+)(?=$|[:\s])/i)?.[1] ?? ''

export function CheckIcon({ check }: { check: Pick<CheckInfo, 'kind' | 'name' | 'target'> }) {
  if (check.kind === 'heartbeat' || check.kind === 'expiry') {
    const Mark = check.kind === 'heartbeat' ? Heartbeat : CalendarX
    return (
      <span className="flex h-5 w-5 shrink-0 items-center justify-center bg-neutral-800 text-neutral-400" aria-hidden="true" data-check-icon={check.kind}>
        <Mark weight="bold" className="h-3.5 w-3.5" />
      </span>
    )
  }
  return (
    <span className="block shrink-0" data-check-icon="favicon">
      <SiteFavicon domain={hostOf(check.target)} name={check.name} size={20} className="h-5 w-5 shrink-0 rounded-none object-contain" />
    </span>
  )
}
