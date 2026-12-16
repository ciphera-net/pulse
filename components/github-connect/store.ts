'use client'

// What the GitHub screens show for a site in this tab: one entry per site, in sessionStorage, so a reload keeps the
// person where they were and nothing outlives the tab. The entry holds the request's id (worth nothing without the
// person's own session, S1), where the screens stand, a fixed outcome when there is one, and the pull request once it
// is opened. GitHub's code never goes into storage: it waits in this module's memory (pendingValues) until the
// verification takes it, and a reload drops it.
import { useCallback, useSyncExternalStore } from 'react'
import { gitHubPullUrlOf, type GitHubFrom, type GitHubReturnValues } from '@/lib/api/github-connect'

/** Where the screens stand: the setup's route card, or Site settings' Tracking script (R309). */
export type GitHubPlace = 'setup' | 'settings'

/** A screen that needs no request behind it: what the way in or a return was answered. */
export type GitHubOutcome =
  | 'paused'
  | 'no_permission'
  | 'limited'
  | 'unavailable'
  | 'expired'
  | 'cancelled'
  | 'asked'
  | 'none'
  | 'github_failed'

export interface GitHubOpened {
  number: number
  /** The pull request's address as the server last gave it (5.7 answers null inside its minute). */
  url: string | null
  /** The file it adds, as the preview showed it. */
  path: string | null
  /**
   * The branch it stands on, as an answer named it: the open's (5.6), or the site's link (5.7) for a pull request this
   * tab did not open. null while no answer has named one.
   */
  branch: string | null
}

export interface GitHubFlowEntry {
  siteId: string
  place: GitHubPlace
  /** The request (5.1's id), while there is one. */
  rid: string | null
  from: GitHubFrom | null
  outcome: GitHubOutcome | null
  opened: GitHubOpened | null
  /** When the entry was written (ms). */
  at: number
}

const KEY = (siteId: string) => `pulse_github_flow:${siteId}`
/** An entry older than this is gone: the request ends after 30 minutes, and a pull request lives on in 5.7. */
const MAX_AGE_MS = 6 * 60 * 60 * 1000
/**
 * A `paused` outcome is kept for a minute only. The kill switch is lifted without a word to the tab, so a reload after
 * that asks again instead of saying "paused" for hours; while the page stays open, the screen keeps it (measured in
 * the switch's trial on production, 16-12-2026).
 */
const PAUSED_MAX_AGE_MS = 60 * 1000

const listeners = new Set<() => void>()
const cache = new Map<string, { raw: string | null; entry: GitHubFlowEntry | null }>()
/** Entries a tab whose storage cannot be written keeps for the page's life. */
const memory = new Map<string, GitHubFlowEntry>()

function read(siteId: string): GitHubFlowEntry | null {
  const held = memory.get(siteId)
  if (held) return held
  let raw: string | null = null
  try {
    raw = sessionStorage.getItem(KEY(siteId))
  } catch {
    raw = null
  }
  const hit = cache.get(siteId)
  if (hit && hit.raw === raw) return hit.entry
  const entry = parseEntry(raw, siteId)
  cache.set(siteId, { raw, entry })
  return entry
}

const PLACES: readonly GitHubPlace[] = ['setup', 'settings']
const OUTCOMES: readonly GitHubOutcome[] = ['paused', 'no_permission', 'limited', 'unavailable', 'expired', 'cancelled', 'asked', 'none', 'github_failed']

/** An entry read back from storage, checked field by field: anything else is no entry. */
export function parseEntry(raw: string | null, siteId: string, now = Date.now()): GitHubFlowEntry | null {
  if (!raw) return null
  let v: unknown
  try {
    v = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof v !== 'object' || v === null) return null
  const e = v as Record<string, unknown>
  if (e.siteId !== siteId || !PLACES.includes(e.place as GitHubPlace) || typeof e.at !== 'number' || now - e.at > MAX_AGE_MS) return null
  const rid = typeof e.rid === 'string' && /^[a-z2-7]{26}$/.test(e.rid) ? e.rid : null
  const from = e.from === 'setup' || e.from === 'settings' ? e.from : null
  const kept = OUTCOMES.includes(e.outcome as GitHubOutcome) ? (e.outcome as GitHubOutcome) : null
  const outcome = kept === 'paused' && now - e.at > PAUSED_MAX_AGE_MS ? null : kept
  let opened: GitHubOpened | null = null
  if (typeof e.opened === 'object' && e.opened !== null) {
    const o = e.opened as Record<string, unknown>
    if (typeof o.number === 'number' && Number.isInteger(o.number) && o.number > 0) {
      opened = {
        number: o.number,
        // Only GitHub's own address of a pull request becomes a link (final review F4): the tab's storage can be edited.
        url: gitHubPullUrlOf(o.url),
        path: typeof o.path === 'string' ? o.path : null,
        // An entry written before the open's answer named its branch has none: the screen reads 5.7's.
        branch: typeof o.branch === 'string' && o.branch !== '' ? o.branch : null,
      }
    }
  }
  if (!rid && !outcome && !opened) return null
  return { siteId, place: e.place as GitHubPlace, rid, from, outcome, opened, at: e.at }
}

function emit() {
  for (const l of listeners) l()
}

export function writeFlow(entry: Omit<GitHubFlowEntry, 'at'> & { at?: number }) {
  const full: GitHubFlowEntry = { ...entry, at: entry.at ?? Date.now() }
  try {
    sessionStorage.setItem(KEY(entry.siteId), JSON.stringify(full))
    memory.delete(entry.siteId)
  } catch {
    // Storage that cannot be written costs the reload only: the screens read the page's memory instead.
    memory.set(entry.siteId, full)
  }
  emit()
}

export function endFlow(siteId: string) {
  try {
    sessionStorage.removeItem(KEY(siteId))
  } catch {
    // Nothing was stored.
  }
  memory.delete(siteId)
  cache.delete(siteId)
  emit()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The site's entry in this tab, or null. Changes as the screens write it. */
export function useGitHubFlow(siteId: string): GitHubFlowEntry | null {
  const get = useCallback(() => read(siteId), [siteId])
  return useSyncExternalStore(subscribe, get, () => null)
}

// ------------------------------------------------------------------ GitHub's values, in memory only

const pending = new Map<string, GitHubReturnValues>()

/** Holds what the callback passed for request `rid` until the verification takes it. */
export function holdReturnValues(rid: string, values: GitHubReturnValues) {
  pending.set(rid, values)
}

/** Takes the values for `rid` once: the code is tried once (S17), and a second caller gets nothing. */
export function takeReturnValues(rid: string): GitHubReturnValues | null {
  const values = pending.get(rid) ?? null
  pending.delete(rid)
  return values
}

/** Whether values wait for `rid` (a verification is still to be sent). */
export const hasReturnValues = (rid: string) => pending.has(rid)

/** Tests only: forgets every entry and value. */
export function resetGitHubFlowsForTest() {
  pending.clear()
  cache.clear()
  memory.clear()
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i)
      if (k && k.startsWith('pulse_github_flow:')) sessionStorage.removeItem(k)
    }
  } catch {
    // No storage in this environment.
  }
  emit()
}
