'use client'

import Link from 'next/link'
import { PlusIcon } from '@ciphera-net/facet'
import SiteLimitUpgradeButton from '@/components/dashboard/SiteLimitUpgradeButton'

/**
 * The team's site cap as far as the page knows it (01-12-2026). `loading` while the plan is being read: the header
 * shows no count and no upgrade prompt, never a guessed cap (an unread plan used to count as the free plan's 1, so a
 * team with four sites saw "Upgrade for more sites 4/1" until the plan arrived). `none` for an unlimited plan, and for
 * a plan that could not be read: a plain count, since the server enforces the cap on create anyway.
 */
export type SiteCap = { kind: 'loading' } | { kind: 'limit'; limit: number } | { kind: 'none' }

interface FleetHeaderProps {
  /** null while the team's sites are being read (a team switch clears the list): no count is shown. */
  siteCount: number | null
  siteCap: SiteCap
  canCreate: boolean
}

/**
 * The Your Sites header — H2 by decision: title plus ONE fused control,
 * "+ Add site │ N/M" (sentence case since 24-11-2026; chrome hairline,
 * toolbar height, hairline-divided counter). No caption row. At the plan limit
 * the control hands over to the established SiteLimitUpgradeButton (same fused
 * anatomy, upgrade action).
 */
export default function FleetHeader({ siteCount, siteCap, canCreate }: FleetHeaderProps) {
  if (siteCount === null || siteCap.kind === 'loading') {
    return (
      <div className="mb-6 flex items-center justify-between gap-4">
        <h1 className="text-lg font-semibold text-neutral-200">Your Sites</h1>
        {/* The control's place, held empty until both are known, so the row does not change height. */}
        <span aria-hidden="true" className="h-10" />
      </div>
    )
  }
  const siteLimit = siteCap.kind === 'limit' ? siteCap.limit : null
  const counter = siteLimit != null ? `${siteCount}/${siteLimit}` : `${siteCount} ${siteCount === 1 ? 'site' : 'sites'}`

  return (
    <div className="mb-6 flex items-center justify-between gap-4">
      <h1 className="text-lg font-semibold text-neutral-200">Your Sites</h1>
      {siteLimit != null && siteCount >= siteLimit ? (
        <SiteLimitUpgradeButton used={siteCount} limit={siteLimit} />
      ) : canCreate ? (
        <Link
          href="/sites/new"
          className="group inline-flex h-10 items-stretch rounded-none border border-input bg-card text-sm text-neutral-200 transition-colors duration-fast hover:border-line-hover focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          <span className="flex items-center gap-2 pl-4 pr-3 font-medium">
            <PlusIcon className="h-3.5 w-3.5" />
            Add site
          </span>
          <span className="flex items-center border-l border-input px-3 text-xs tabular-nums text-neutral-400">
            {counter}
          </span>
        </Link>
      ) : (
        <span className="inline-flex h-10 items-center rounded-none border border-input bg-card px-3 text-xs tabular-nums text-neutral-400">
          {counter}
        </span>
      )}
    </div>
  )
}
