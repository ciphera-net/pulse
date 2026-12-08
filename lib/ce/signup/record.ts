/**
 * The site the first run's look-up found, kept in the tab, so a reload on the account step comes back to the account
 * step: the site part of the Pulse sign-up page's record (id-frontend lib/pulse-signup/record.ts), unchanged. It is
 * what the look-up answered, nothing private, in `sessionStorage` (this tab, this origin, gone when the tab closes).
 *
 * 🔴 EVERY KEY IS ON A LIST, AND THE WRITER BUILDS ITS OBJECT KEY BY KEY. Reading is strict the other way: a record
 * that is not exactly ours (a wrong shape, an unknown key, an age over its limit) is removed and treated as absent.
 * Storage that cannot be read or written (private mode, a full store) costs the place-keeping and nothing else.
 */
import { isSiteHost } from './site-host'

export const SITE_KEY = 'ciphera.pulse-ce-first-run.site'
/** A chosen site is the look-up's answer; one from another day is looked up again. */
export const SITE_TTL_MS = 12 * 60 * 60 * 1000

export interface StoredSite {
  host: string
  name: string | null
  /** The platform's name ("WordPress"), when the look-up could tell. */
  runs: string | null
  reached: boolean
}

export const SITE_KEYS = ['v', 'host', 'name', 'runs', 'reached', 'at'] as const

const VERSION = 1
const MAX = { name: 80, runs: 40 }

/** The part of `Storage` this needs, so a test can hand it a plain object. */
export interface RecordStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

const isText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= max
const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0
const isLine = (value: unknown, max: number): value is string | null => value === null || isText(value, max)

function hasOnly(value: object, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key))
}

function read(store: RecordStore, key: string): unknown {
  let raw: string | null
  try {
    raw = store.getItem(key)
  } catch {
    return null
  }
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function write(store: RecordStore, key: string, value: object): void {
  try {
    store.setItem(key, JSON.stringify(value))
  } catch {
    // Private mode or a full store: the page works as it always has, without its place kept.
  }
}

function remove(store: RecordStore, key: string): void {
  try {
    store.removeItem(key)
  } catch {
    // Nothing to remove from a store that cannot be reached.
  }
}

export function writeSite(store: RecordStore, site: StoredSite, now: number): void {
  write(store, SITE_KEY, { v: VERSION, host: site.host, name: site.name, runs: site.runs, reached: site.reached, at: now })
}

export function clearSite(store: RecordStore): void {
  remove(store, SITE_KEY)
}

export function readSite(store: RecordStore, now: number): StoredSite | null {
  const value = read(store, SITE_KEY)
  const site = parseSite(value, now)
  if (!site && value !== null) remove(store, SITE_KEY)
  return site
}

function parseSite(value: unknown, now: number): StoredSite | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  if (raw.v !== VERSION || !hasOnly(raw, SITE_KEYS) || !isTime(raw.at)) return null
  const age = now - raw.at
  if (age < 0 || age > SITE_TTL_MS) return null
  if (!isSiteHost(raw.host)) return null
  if (!isLine(raw.name, MAX.name) || !isLine(raw.runs, MAX.runs)) return null
  if (typeof raw.reached !== 'boolean') return null
  return { host: raw.host, name: raw.name, runs: raw.runs, reached: raw.reached }
}
