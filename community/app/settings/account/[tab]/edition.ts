// * The account settings tabs only some editions have, in the Community Edition (replaces app/settings/account/[tab]/
// * edition.ts): none. A Community Edition server sends no email, so it has no Notifications page, and
// * /settings/account/notifications goes to Account.
import type { ComponentType } from 'react'

export const EDITION_TABS: Record<string, ComponentType> = {}
