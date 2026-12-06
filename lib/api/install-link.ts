// The private link to a site's install page (pulse-backend internal/api/install_link.go and install_page.go; owner
// ruling R12: a link the person sends any way they like, to a page that shows that site's script, its platform's
// steps and whether it is installed, without an account).
//
// Two sides. A site's team reads its link, makes sure the site has one, and switches it off (three routes, for
// whoever may edit the site). Whoever holds the link reads the page and can start the site's install check (two
// routes, no session).
//
// Every answer is parsed, never cast. A shape this file does not know is an error the caller sees, not a screen
// drawn from fields that are not there. And the page's refusals are answers, not errors: a link that has ended and
// a link nobody has are two different things to say to the person who opened it.
import apiRequest, { ApiError } from './client'
import type { InstallCheckState } from './install-check'

// ─── The team's side ─────────────────────────────────────────────────────────

/** A site's install link as it stands. */
export type InstallLink =
  /** The site has no link. */
  | { status: 'none' }
  /** The link opens its page. Whoever holds `url` can open it, until `expires_at`. */
  | { status: 'live'; url: string; expires_at: string }
  /** Its 30 days are over. The next `ensureInstallLink` makes a new one. */
  | { status: 'expired'; expires_at: string }
  /** It was switched off, and stays off until a person asks for a new one (`ensureInstallLink` with `replace`). */
  | { status: 'off' }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)

function unknownShape(what: string): never {
  throw new Error(`The install link answered in a shape this app does not know (${what}).`)
}

/** Reads the server's answer into the union above, or throws when it is not one of its shapes. */
export function parseInstallLink(raw: unknown): InstallLink {
  if (!isRecord(raw)) return unknownShape('not an object')
  switch (raw.status) {
    case 'none':
      return { status: 'none' }
    case 'off':
      return { status: 'off' }
    case 'expired': {
      const expires = text(raw.expires_at)
      return expires ? { status: 'expired', expires_at: expires } : unknownShape('an expired link without its end')
    }
    case 'live': {
      const url = text(raw.url)
      const expires = text(raw.expires_at)
      return url && expires ? { status: 'live', url, expires_at: expires } : unknownShape('a live link without its address or its end')
    }
    default:
      return unknownShape('an unknown status')
  }
}

function linkPath(siteId: string): string {
  return `/sites/${encodeURIComponent(siteId)}/install-link`
}

/** The site's link as it stands. It changes nothing. */
export async function getInstallLink(siteId: string): Promise<InstallLink> {
  return parseInstallLink(await apiRequest<unknown>(linkPath(siteId)))
}

/**
 * Makes sure the site has a live link and answers it: the one it has, or a new one when it has none or when its
 * link has expired. Safe to ask every time a screen opens: a link that was switched off is left off and answered
 * as `off`, so a screen that loads never undoes what a person did on purpose.
 *
 * With `replace` a new link is made whatever the site has: a live one is replaced and stops working at once, and
 * one that was switched off is made again. Only on a person's own request. The server makes at most ten new links
 * a day for one site and answers 429 after that.
 */
export async function ensureInstallLink(siteId: string, options: { replace?: boolean } = {}): Promise<InstallLink> {
  const raw = await apiRequest<unknown>(linkPath(siteId), {
    method: 'POST',
    body: JSON.stringify(options.replace ? { new: true } : {}),
  })
  return parseInstallLink(raw)
}

/** Switches the site's link off. It stops working at once; the answer is the link as it stands afterwards. */
export async function switchOffInstallLink(siteId: string): Promise<InstallLink> {
  return parseInstallLink(await apiRequest<unknown>(linkPath(siteId), { method: 'DELETE' }))
}

// ─── The page's side (no session) ────────────────────────────────────────────

/** A host the site's script ran on while its visits were refused. A hint, never a fact: draw it as text. */
export interface InstallPageSighting {
  host: string
  /** `local`: a person's own machine or network. `other`: another address. */
  kind: 'other' | 'local'
}

/** Everything the install page shows. */
export interface InstallPage {
  site: {
    /** The site's address as it is registered now. */
    host: string
    /** The site's key, which its tag carries. */
    key: string
  }
  /** The platform Pulse found or the team picked, or null. A suggestion: the page offers every platform. */
  platform: string | null
  /** The site has its first visit. */
  installed: boolean
  /** Most recent first. null when the server could not read it, which is not "nowhere". */
  seen_on: InstallPageSighting[] | null
  /** The site's latest install check. null when the server could not read it. */
  check: InstallCheckState | null
  /** When the link stops working. */
  expires_at: string
}

export type InstallPageResult =
  | { status: 'ok'; page: InstallPage }
  /** The link once worked and has expired, was replaced or was switched off: the person asks for a new one. */
  | { status: 'gone' }
  /** No such link. */
  | { status: 'not_found' }
  /** The page is switched off on the server for the moment. */
  | { status: 'paused' }

const CHECK_STATES = ['none', 'running', 'done', 'error']

function parseCheck(raw: unknown): InstallCheckState | null {
  if (raw === null || raw === undefined) return null
  if (!isRecord(raw) || typeof raw.status !== 'string' || !CHECK_STATES.includes(raw.status)) {
    return unknownShape('a check in an unknown state')
  }
  return raw as unknown as InstallCheckState
}

/** Reads the page's answer, or throws when it is not the shape above. Nothing the shape does not name is kept. */
export function parseInstallPage(raw: unknown): InstallPage {
  if (!isRecord(raw)) return unknownShape('not an object')
  const site = raw.site
  const host = isRecord(site) ? text(site.host) : null
  const key = isRecord(site) ? text(site.key) : null
  if (!host || !key) return unknownShape('no site')
  if (typeof raw.installed !== 'boolean') return unknownShape('installed is not yes or no')
  const expires = text(raw.expires_at)
  if (!expires) return unknownShape('no end of the link')
  let seenOn: InstallPageSighting[] | null = null
  if (raw.seen_on !== null && raw.seen_on !== undefined) {
    if (!Array.isArray(raw.seen_on)) return unknownShape('seen_on is not a list')
    seenOn = raw.seen_on.map((s) => {
      const seenHost = isRecord(s) ? text(s.host) : null
      if (!isRecord(s) || !seenHost || (s.kind !== 'other' && s.kind !== 'local')) return unknownShape('a host without its kind')
      return { host: seenHost, kind: s.kind }
    })
  }
  return {
    site: { host, key },
    platform: text(raw.platform),
    installed: raw.installed,
    seen_on: seenOn,
    check: parseCheck(raw.check),
    expires_at: expires,
  }
}

function pagePath(token: string): string {
  return `/public/install/${encodeURIComponent(token)}`
}

/** What a refusal of the page's routes says, or null when the error is none of them. */
function pageRefusal(err: unknown): 'gone' | 'not_found' | 'paused' | null {
  if (!(err instanceof ApiError)) return null
  if (err.status === 404) return 'not_found'
  if (err.status === 410) return 'gone'
  if (err.status === 503 && err.data?.error === 'paused') return 'paused'
  return null
}

/**
 * Reads the install page behind a link. A link that has ended, a link nobody has and a paused page are answers;
 * anything else (a network fault, another status, an answer in an unknown shape) is thrown, because it is not
 * "this link does not work".
 */
export async function readInstallPage(token: string): Promise<InstallPageResult> {
  try {
    // * `cache: 'no-store'`: the edge lets a browser keep the API's answers, and this one changes while the page
    // * is open (installed, the check).
    const raw = await apiRequest<unknown>(pagePath(token), { skipAuthRetry: true, cache: 'no-store' })
    return { status: 'ok', page: parseInstallPage(raw) }
  } catch (err) {
    const refusal = pageRefusal(err)
    if (refusal) return { status: refusal }
    throw err
  }
}

/**
 * The site's latest picture for the page's device: its home page as Pulse's runner drew it, a webp data URI, or null
 * while there is none. A link that cannot open the page is an error here: the page's own read says what it is.
 */
export async function readInstallPagePicture(token: string): Promise<string | null> {
  const raw = await apiRequest<unknown>(`${pagePath(token)}/picture`, { skipAuthRetry: true, cache: 'no-store' })
  if (!isRecord(raw) || !('screenshot' in raw)) return unknownShape('a picture without its field')
  if (raw.screenshot === null) return null
  const shot = text(raw.screenshot)
  return shot && shot.startsWith('data:image/') ? shot : unknownShape('a picture that is not an image')
}

export type InstallPageCheckResult =
  /** The check runs: this request started it, or one was running already. Its result shows on the page's read. */
  | { status: 'running'; check: InstallCheckState }
  /** The page's limit is reached (a few checks an hour for one site). The page's read still works. */
  | { status: 'limited' }
  /** No check can be started right now: the server is busy, or checks are switched off for the moment. */
  | { status: 'unavailable' }
  | { status: 'gone' }
  | { status: 'not_found' }

/**
 * Starts the site's install check from the page. Pulse opens the site's own registered address: nothing the page
 * sends can change which address that is.
 */
export async function startInstallPageCheck(token: string): Promise<InstallPageCheckResult> {
  try {
    const raw = await apiRequest<unknown>(`${pagePath(token)}/check`, { method: 'POST', skipAuthRetry: true })
    const check = parseCheck(raw)
    return check ? { status: 'running', check } : unknownShape('a started check without its state')
  } catch (err) {
    if (err instanceof ApiError) {
      // * A check that runs already answers 409 with that check.
      if (err.status === 409) {
        const check = parseCheck(err.data)
        return check ? { status: 'running', check } : unknownShape('a running check without its state')
      }
      if (err.status === 429) return { status: 'limited' }
      if (err.status === 503) return { status: 'unavailable' }
    }
    const refusal = pageRefusal(err)
    if (refusal === 'gone' || refusal === 'not_found') return { status: refusal }
    throw err
  }
}
