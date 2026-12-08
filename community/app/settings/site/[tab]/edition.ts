// * The site settings tabs only some editions have, in the Community Edition (replaces app/settings/site/[tab]/
// * edition.ts): none. The AI analyst is a paid feature (plan D12).
import type { ComponentType } from 'react'

export const EDITION_TABS: Record<string, ComponentType<{ siteId: string }>> = {}
