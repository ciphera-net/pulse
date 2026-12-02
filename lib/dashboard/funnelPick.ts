'use client'

import { useCallback, useState, useSyncExternalStore } from 'react'

// The funnel a person picked in the dashboard's Funnels block, kept per site in this browser (02-12-2026): leaving
// the dashboard, switching teams or reloading brings the same funnel back. Nothing is sent anywhere; a browser that
// keeps no storage (a private window) keeps the pick for the visit only. A remembered funnel that no longer exists is
// the caller's to ignore (the block falls back to its busiest funnel).

const KEY = (siteId: string) => `pulse_funnel_block:${siteId}`

export function readFunnelPick(siteId: string): string | null {
  if (typeof window === 'undefined' || !siteId) return null
  try {
    return localStorage.getItem(KEY(siteId))
  } catch {
    return null
  }
}

export function writeFunnelPick(siteId: string, funnelId: string): void {
  if (typeof window === 'undefined' || !siteId) return
  try {
    localStorage.setItem(KEY(siteId), funnelId)
  } catch {
    /* storage unavailable: the pick lasts this visit */
  }
}

function subscribeNever(): () => void {
  return () => {}
}

/**
 * The picked funnel for a site and the way to pick one. The stored value is read through useSyncExternalStore with a
 * null server snapshot, so the server render and the first browser render agree, and the browser's value follows.
 */
export function useFunnelPick(siteId: string): [string | null, (funnelId: string) => void] {
  const [picks, setPicks] = useState<Record<string, string>>({})
  const remembered = useSyncExternalStore(subscribeNever, () => readFunnelPick(siteId), () => null)
  const pick = useCallback((funnelId: string) => {
    setPicks((p) => ({ ...p, [siteId]: funnelId }))
    writeFunnelPick(siteId, funnelId)
  }, [siteId])
  return [siteId in picks ? picks[siteId] : remembered, pick]
}
