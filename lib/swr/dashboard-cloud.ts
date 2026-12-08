// * Cloud's billing read: the team's subscription. lib/swr/dashboard.ts re-exports it; the Community Edition's build
// * replaces this file with community/lib/swr/dashboard-cloud.ts, where a team has no plan (Community Edition plan, §9).
import useSWR from 'swr'
import { useAuth } from '@/lib/auth/context'
import { useOptionalSiteScope } from '@/lib/scope/SiteScope'
import { siteReadAvailable, withAvailability } from '@/lib/swr/site-read'
import { dashboardSWRConfig } from '@/lib/swr/config'
import { getCatalog, getSubscription, type PriceCatalog, type SubscriptionDetails } from '@/lib/api/billing'

const fetchers = {
  subscription: () => getSubscription(),
}

// * Hook for subscription details (changes rarely).
// * Returns null key when not authenticated to avoid 401 on public pages.
// * Route class `member` (no site, no public route): never read under a public scope, so a signed-in
// * visitor on /demo does not send their billing read from a public page.
export function useSubscription() {
  const { user } = useAuth()
  const available = siteReadAvailable(useOptionalSiteScope(), null, 'member')
  const swr = useSWR<SubscriptionDetails>(
    available && user ? 'subscription' : null,
    () => fetchers.subscription(),
    {
      ...dashboardSWRConfig,
      refreshInterval: 5 * 60 * 1000,
      dedupingInterval: 30 * 1000,
    }
  )
  return withAvailability(swr, available)
}

/**
 * The team's subscription, read once (the payment check after a checkout). Typed with null because the Community
 * Edition's twin answers null (no plan); Cloud's never does.
 */
export function fetchSubscription(): Promise<SubscriptionDetails | null> {
  return getSubscription()
}

/** The plans' price catalog (the payment's sheet after set-up). The Community Edition's twin answers none. */
export function fetchCatalog(): Promise<PriceCatalog | undefined> {
  return getCatalog()
}
