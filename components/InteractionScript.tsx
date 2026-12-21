'use client'

import { useEffect } from 'react'
import { usePathname, useSelectedLayoutSegments } from 'next/navigation'
import { isInteractionCaptureRoute } from '@/lib/auth/appRoutes'
import { isAnyStatusRoute } from '@/lib/status-domain'

/**
 * The fence for interaction capture: where the label of a clicked control, how MUCH was copied (never the text) and a
 * form's field count (never a value, never a field name) may be recorded. Inside the app a control's label can be a
 * site or team name, so capture belongs to the signed-out pages only (isInteractionCaptureRoute).
 *
 * Until 21-12-2026 this component also loaded Pulse's companion, script.interactions.js, on those pages. The own tag is
 * Tiptoey's since then (components/PulseOwnTracker.tsx), and its core loads its own companion, on every page, when the
 * Tiptoey site's settings turn interactions on. So the fence is what is left, and it is the whole control.
 *
 * 🔴 On every route that is not a capture route the BODY carries data-pulse-ignore and data-tiptoey-ignore, and the
 * companion skips any target with either on an ancestor. The body and not the app shell, because the menus, dialogs
 * and palette the app portals into <body> sit outside any shell element. A companion loaded on /login keeps its
 * document-level listeners after a client-side navigation into the app, which is why the attribute and not the
 * loading is the fence (security note 20-10-2026, item 2). Keyed on the boundary, so it changes only when a navigation
 * crosses it.
 *
 * The name stays: the root layout and the Community Edition's replacement (community/components/InteractionScript.tsx)
 * refer to it.
 */
const IGNORE_ATTRIBUTES = ['data-pulse-ignore', 'data-tiptoey-ignore'] as const

export default function InteractionScript(): null {
  const pathname = usePathname()
  const segments = useSelectedLayoutSegments()
  // * A status page served on a site's own domain answers at `/`, a capture route on Pulse's host: its matched route
  // * says it is a status page (R25), which never captures.
  const capture = isInteractionCaptureRoute(pathname) && !isAnyStatusRoute(pathname, segments)
  useEffect(() => {
    if (capture) return
    for (const name of IGNORE_ATTRIBUTES) document.body.setAttribute(name, '')
    return () => {
      for (const name of IGNORE_ATTRIBUTES) document.body.removeAttribute(name)
    }
  }, [capture])
  return null
}
