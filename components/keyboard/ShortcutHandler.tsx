'use client'

import { useEffect, useRef } from 'react'
import { useRouter, useParams } from 'next/navigation'
import { hasFeature, type Feature } from '@/lib/edition'

type SitePage = 'dashboard' | 'pages' | 'journeys' | 'visitors' | 'funnels' | 'search' | 'cdn' | 'uptime' | 'pagespeed'

// ⚠️ `g p` MOVED from Performance to Pages on 22-09-2026 (PULSE-18), and
// Performance took `g r`. Pages is a daily analytics destination and Performance
// is an occasional infrastructure one, so Pages holds the mnemonic. This is the
// kind of change that is invisible until somebody's muscle memory lands on the
// wrong screen — it is called out in the PR for exactly that reason.
//
// 🔴 THIS TABLE HAS THREE SIBLINGS AND NOTHING CROSS-CHECKS THEM: Sidebar's
// NAV_GROUPS and NAV_SHORTCUTS, and CommandPalette's SITE_PAGES. A key added
// here and nowhere else silently disagrees with the label the user was shown.
const ALL_SITE_KEYS: Record<string, SitePage> = {
  d: 'dashboard',
  p: 'pages',
  j: 'journeys',
  v: 'visitors',
  f: 'funnels',
  s: 'search',
  c: 'cdn',
  u: 'uptime',
  r: 'pagespeed',
}

// * The keys of this edition: Search, uptime, page speed and CDN only where it has them (lib/edition).
const KEY_FEATURE: Partial<Record<SitePage, Feature>> = { search: 'search', cdn: 'cdn', uptime: 'uptime', pagespeed: 'performance' }
export const SITE_KEY_MAP: Record<string, SitePage> = Object.fromEntries(
  Object.entries(ALL_SITE_KEYS).filter(([, page]) => {
    const feature = KEY_FEATURE[page]
    return !feature || hasFeature(feature)
  }),
)

/**
 * Global keyboard shortcut handler for logged-in app surfaces.
 * Mounted inside DashboardShell so it's active everywhere under
 * a site layout + home dashboard, but NOT on marketing or /auth pages.
 *
 * Shortcut grammar:
 * - `g X` (g-prefix within 1.5s): navigate. Requires siteId for site-scoped keys.
 *   - g h = /sites (home)
 *   - g i = /integrations
 *   - g d/p/j/v/f/s/c/u/r = site pages (no-op when no siteId in scope)
 * - `?` = open shortcuts overlay
 * - `,` = open unified settings
 *
 * Excluded when focus is inside inputs/textareas/contenteditable. Modifier-key
 * combos (⌘/Ctrl/Alt) are reserved for future use (e.g., ⌘K command palette).
 */
export function ShortcutHandler({
  onShowOverlay,
  onOpenPalette,
}: {
  onShowOverlay: () => void
  onOpenPalette: () => void
}) {
  const router = useRouter()
  const params = useParams()
  const gPressedAt = useRef<number | null>(null)
  const siteId = params?.id as string | undefined

  useEffect(() => {
    function handler(e: KeyboardEvent) {
      const target = e.target as HTMLElement

      // ⌘K / Ctrl+K — open command palette (works even in inputs)
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        onOpenPalette()
        return
      }

      // Ignore other shortcuts while user is typing
      if (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable
      ) return
      // Reserve remaining modifier combos
      if (e.metaKey || e.ctrlKey || e.altKey) return

      // ? — open shortcuts overlay
      if (e.key === '?') {
        e.preventDefault()
        onShowOverlay()
        return
      }

      // , — go to settings
      if (e.key === ',') {
        e.preventDefault()
        router.push('/settings/site/general')
        return
      }

      // g-prefix buffer
      const now = Date.now()
      if (e.key === 'g') {
        gPressedAt.current = now
        return
      }

      if (gPressedAt.current && now - gPressedAt.current < 1500) {
        const key = e.key.toLowerCase()
        gPressedAt.current = null

        if (key === 'h') {
          e.preventDefault()
          router.push('/sites')
          return
        }
        if (key === 'i' && hasFeature('guides')) {
          e.preventDefault()
          router.push('/integrations')
          return
        }
        if (siteId && SITE_KEY_MAP[key]) {
          e.preventDefault()
          const page = SITE_KEY_MAP[key]
          router.push(page === 'dashboard' ? `/sites/${siteId}` : `/sites/${siteId}/${page}`)
        }
      }
    }

    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [router, siteId, onShowOverlay, onOpenPalette])

  return null
}
