'use client'

import { useFeature } from '@/lib/features'
import { useOptionalSiteScope } from '@/lib/scope/SiteScope'

/** The Bots widget's beta flag (pulse-backend internal/features: BotsWidget). */
export const BOTS_WIDGET_FLAG = 'bots-widget'

/**
 * Whether this dashboard may draw and offer the Bots widget (the beta bots-widget): `true` for a member of a team
 * with the beta, `false` without it, `null` while /me has not answered (nothing shows until it is `true`).
 *
 * On a share link and the demo it is `undefined`: a public page offers no beta and cannot ask whether the site's team
 * has it, so a widget the team placed is drawn and its read decides (the server answers it only while the team has the
 * beta; the widget then draws nothing).
 *
 * Read here, in a file of its own, so the dashboard's frame files ask about no flag (no-beta.test.ts).
 */
export function useBotsWidgetBeta(): boolean | null | undefined {
  const isPublic = useOptionalSiteScope()?.mode === 'public'
  const on = useFeature(BOTS_WIDGET_FLAG)
  // Released to every team (07-12-2026, lib/features RELEASED_FLAGS): true on a public page too.
  return isPublic && on !== true ? undefined : on
}
