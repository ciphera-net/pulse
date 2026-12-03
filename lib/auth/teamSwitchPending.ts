'use client'

import { useSyncExternalStore } from 'react'

/**
 * Whether the account menu's team switch is under way: from the click until the switch has cleared the cache
 * (02-12-2026).
 *
 * The menu goes to Your Sites FIRST and switches once that page is on screen (lib/hooks/useOrgSwitcher.ts, pulse#1154),
 * so for a moment Your Sites renders under the team being LEFT, with that team's site lists still in the cache (the
 * `sites` key names no team). Your Sites must act on nothing it reads in that moment: its one-site rule (R124) opened
 * the old team's only site from the cached list, the switch then landed on that site, and every read of it answered
 * the cross-team 403, so the reader got "This site is in <team>" with the dashboard's error toast (measured on
 * production: Pulse/docs/audits/01-12-2026-dashboard-error-after-team-switch.md, "02-12").
 *
 * A count, so two switches that overlap (a second click supersedes the first) keep it raised until the last one ends.
 */
let pending = 0
const listeners = new Set<() => void>()

function emit(): void {
  listeners.forEach((listener) => listener())
}

/** Raise the signal; call the returned function once the switch has settled, whatever its outcome. Calling it twice is harmless. */
export function beginTeamSwitch(): () => void {
  pending += 1
  emit()
  let ended = false
  return () => {
    if (ended) return
    ended = true
    pending -= 1
    emit()
  }
}

export function isTeamSwitchPending(): boolean {
  return pending > 0
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** True while a switch is under way, re-rendering when one starts or ends. */
export function useTeamSwitchPending(): boolean {
  return useSyncExternalStore(subscribe, isTeamSwitchPending, () => false)
}
