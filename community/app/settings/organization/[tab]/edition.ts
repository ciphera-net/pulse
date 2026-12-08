// * The team settings tabs only some editions have, in the Community Edition (replaces app/settings/organization/[tab]/
// * edition.ts): none. It has no billing (plan §9), so /settings/organization/billing goes to the Team page.
import type { ComponentType } from 'react'

export const EDITION_TABS: Record<string, ComponentType> = {}
