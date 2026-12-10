// * The Community Edition has no plans and no billing (plan §9): this file replaces lib/swr/dashboard-cloud.ts in its
// * build. A team has no subscription, so `data` is null, which every reader takes as "no plan": no plan name, no site
// * cap, no events meter, no plan-bound retention. Nothing is requested (the server has no billing routes).
import type { PriceCatalog, SubscriptionDetails } from '@/lib/api/billing-types'

const NO_SUBSCRIPTION = {
  data: null as SubscriptionDetails | null,
  error: undefined,
  isLoading: false,
  isValidating: false,
  mutate: async (): Promise<SubscriptionDetails | null> => null,
}

/** The team's subscription: none in this edition. One object for every call, so a render never sees a new value. */
export function useSubscription(): typeof NO_SUBSCRIPTION {
  return NO_SUBSCRIPTION
}

/** The team's subscription, read once: none in this edition. */
export async function fetchSubscription(): Promise<SubscriptionDetails | null> {
  return null
}

/** The plans' price catalog: none in this edition. */
export async function fetchCatalog(): Promise<PriceCatalog | undefined> {
  return undefined
}
