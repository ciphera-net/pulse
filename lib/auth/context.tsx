'use client'

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { isSubjectToOnboardingWall } from '@/lib/auth/permissions'
import { useRouter, usePathname, useSelectedLayoutSegments } from 'next/navigation'
import { useSWRConfig } from 'swr'
import apiRequest, {
  setAccessToken,
  setRefreshHandler,
  setActiveTeam,
  getActiveTeam,
  setTeamRecoveryHandler,
  markTeamResolved,
} from '@/lib/api/client'
import { LoadingOverlay, useSessionSync, SessionExpiryWarning, useSessionRefresh } from '@ciphera-net/facet'
import { cdnUrl } from '@/lib/cdn'
import { PULSE_TITLE } from '@/components/PulseWordmark'
import { logoutAction, getSessionAction, setActiveTeamAction } from '@/app/actions/auth'
import { getUserOrganizations, getOrganization, ensureDefaultOrganization } from '@/lib/api/organization'
import { trackSignedUp } from '@/lib/welcomeAnalytics'
import { activateTeam, switchOrganizationSession } from '@/lib/auth/switchOrganization'
import { getMe, pickActiveTeam, teamRole } from '@/lib/api/me'
import { listSites, type Site } from '@/lib/api/sites'
import { logger } from '@/lib/utils/logger'
import { isStatusDomainRoute } from '@/lib/status-domain'
import { forgetVaultKeys, loadVaultKey } from '@/lib/auth/vault-store'
import { openVaultWithKey } from '@/lib/auth/vault-restore'
import { cleanupStaleStorage } from '@/lib/utils/storage-cleanup'
import { forgetAllPendingAuth } from '@/lib/api/oauth-store'
import { isTransientRefreshFailure } from '@/lib/auth/refresh-outcome'
import { reportClientEvent } from '@/lib/utils/clientEvents'
import { isAuthedAppRoute, isExemptFromOnboardingWall, isExemptFromWorkspaceProvisioning } from '@/lib/auth/appRoutes'
import { markOnboardingComplete, onboardingDoneCacheKey, resumeTargetForSites } from '@/lib/auth/landing-target'

interface User {
  id: string
  email: string
  display_name?: string
  totp_enabled: boolean
  /**
   * The stored seed of this person's generated avatar (PUL-21), from
   * id-backend's /auth/user/me: null until they press "Generate a new avatar".
   * Draw with personAvatarSeed({ userId: id, avatarSeed: avatar_seed }).
   * Random and derived from nothing, so not PII: it is a plain server field,
   * never vault data.
   */
  avatar_seed?: string | null
  org_id?: string
  role?: string
  preferences?: {
    email_notifications?: {
      login_alerts: boolean
      password_alerts: boolean
      two_factor_alerts: boolean
    }
  }
}

/**
 * Land vault-opened PII on the session — the two rules worth testing.
 *
 * 🔴 IT MUST NOT LAND ON A DIFFERENT ACCOUNT. The read is async; a person can
 * switch accounts while it is in flight, and inheriting the previous person's
 * name is the exact failure a shared vault store exists to prevent.
 *
 * 🔴 AND IT MUST NOT OVERWRITE AN ADDRESS WE ALREADY HAVE. A ceremony that
 * completed while this was reading is FRESHER than the envelope it opened — the
 * same "never install a stale value over a live one" rule the vault-key holder
 * follows.
 *
 * Exported for its tests; the provider is not renderable without standing up
 * half the app, and mocking that would measure the mocks.
 */
/**
 * Can this browser name the person signed in?
 *
 * 🔴 THREE STATES, AND THE THIRD IS WHY THIS EXISTS. Every surface that shows a
 * name needs to distinguish "we have not looked yet" from "we looked and
 * cannot" — and every one of them was inventing its own answer from
 * `!user.email`, which is trivially true before an async read finishes. That
 * sentinel produced a locked banner for 103ms on the settings screen, and a
 * label over two empty rows in the account menu.
 *
 *   'unknown' — the stored key has not been read, or the vault not yet opened
 *   'open'    — the session can be named
 *   'locked'  — looked, and cannot: no key, or one that will not open this vault
 *
 * ⚠️ 'locked' is the ONLY state a surface may assert anything about. A UI that
 * treats 'unknown' as 'locked' is the bug this replaces.
 */
export type VaultState = 'unknown' | 'open' | 'locked'

/**
 * What this browser keeps of the session across a reload: the user WITHOUT the
 * vault-opened PII.
 *
 * 🔴 THE EMAIL AND DISPLAY NAME LIVE IN MEMORY ONLY. They come out of the
 * zero-knowledge vault; writing them to localStorage would leave the decrypted
 * values readable by anything that can read this origin's storage, long after
 * the vault key is gone. The stored object restores the session on reload and
 * the vault effect in the provider re-merges the PII from the vault.
 *
 * Exported for its tests.
 */
export function persistUser(user: object): void {
  const { email: _email, display_name: _displayName, ...rest } = user as Record<string, unknown>
  void _email
  void _displayName
  localStorage.setItem('user', JSON.stringify(rest))
}

/** Rewrites a 'user' entry stored by an earlier build, which carried the PII. */
export function scrubStoredUserPii(): void {
  const stored = localStorage.getItem('user')
  if (!stored) return
  try {
    const parsed = JSON.parse(stored)
    if (parsed && typeof parsed === 'object' && ('email' in parsed || 'display_name' in parsed)) {
      persistUser(parsed)
    }
  } catch {
    // * Unparseable: nothing here to scrub.
  }
}

/**
 * Empty every Cache Storage cache. The service worker's runtime caches hold
 * pages and API responses fetched under the session that is ending, so they
 * must not outlive it. Environments without Cache Storage (insecure origins,
 * older browsers) have nothing to clear.
 */
export async function clearCacheStorage(): Promise<void> {
  if (typeof caches === 'undefined') return
  try {
    const keys = await caches.keys()
    await Promise.all(keys.map((key) => caches.delete(key)))
  } catch (e) {
    logger.warn('Could not clear Cache Storage at sign-out', e)
  }
}

export function mergeVaultPii(
  prev: User | null,
  forUserId: string,
  pii: { email?: string; display_name?: string },
): User | null {
  if (!prev || prev.id !== forUserId) return prev
  if (prev.email) return prev
  if (!pii.email) return prev
  return { ...prev, email: pii.email, display_name: pii.display_name ?? prev.display_name }
}

interface AuthContextType {
  user: User | null
  /**
   * Whether this browser can name the person — see `VaultState`.
   *
   * 🔑 ONE SOURCE OF TRUTH, DELIBERATELY. Before this, each surface derived its
   * own answer from `!user.email` and each got it wrong in a different way.
   */
  vaultState: VaultState
  loading: boolean
  hadPriorSession: boolean
  /** True while init's transient-failure retry loop is actively trying to
   * restore the session — the state the takeover renders as "Restoring". */
  recovering: boolean
  login: (user: User) => void
  logout: () => void
  refresh: () => Promise<void>
  refreshSession: () => Promise<void>
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  vaultState: 'unknown',
  loading: true,
  hadPriorSession: false,
  recovering: false,
  login: () => {},
  logout: () => {},
  refresh: async () => {},
  refreshSession: async () => {},
})

/**
 * The session as the server sees it, with the in-memory Bearer primed as a side
 * effect (per-app sessions S3). The access token is deliberately STRIPPED from
 * what comes back: every caller stores the result in state and localStorage,
 * and the token must live in neither — lib/api/client.ts holds it, in memory.
 */
type ServerSession = NonNullable<Awaited<ReturnType<typeof getSessionAction>>>
type SessionUser = Omit<ServerSession, 'access_token'>

async function loadSession(): Promise<SessionUser | null> {
  const session = await getSessionAction()
  if (!session) return null
  const { access_token, ...user } = session
  setAccessToken(access_token)
  return user
}

/**
 * This account's role in `teamId`, from Pulse's own /me — never from the
 * token (Phase 2, PULSE-89: the dashboard decides the active team and its
 * role itself). `undefined` on any failure to read /me, same as "not
 * resolved yet".
 */
async function resolveActiveTeamRole(teamId: string): Promise<string | undefined> {
  try {
    const me = await getMe()
    return teamRole(me, teamId) ?? undefined
  } catch (e) {
    logger.error("Could not resolve the active team's role from /me", e)
    return undefined
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [vaultState, setVaultState] = useState<VaultState>('unknown')
  const [loading, setLoading] = useState(true)
  const [hadPriorSession, setHadPriorSession] = useState(false)
  const [recovering, setRecovering] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const router = useRouter()
  const pathname = usePathname()
  // * A status page served on a site's own domain (R25; lib/status-domain.ts), read from the matched route: no session
  // * exists there (Pulse's session cookies belong to Pulse's own host), and the domain answers every server action
  // * with 404 (middleware.ts, statusDomainResponse).
  const onStatusDomain = isStatusDomainRoute(pathname, useSelectedLayoutSegments())
  const { mutate: swrMutate } = useSWRConfig()

  // * Returns WHY a refresh failed, not just that it did.
  // *
  // * `transient` means we never got a verdict — the network was down, the route
  // * 5xx'd, id-backend was mid-rollout. The session may be perfectly valid, so
  // * the caller must retry quietly rather than announce "Session expired". Only
  // * a definitive rejection (the server said the credential is dead) ends the
  // * session. See @ciphera-net/facet useSessionRefresh.
  // * Audit: Infra/Auth/docs/audits/20-08-2026-session-loss-root-cause-audit.md §4 F-G
  // Re-read the ACTIVE TEAM's role into the user snapshot. The slug gates
  // (useIsOwner/useIsAdminOrOwner) read user.role, which is otherwise
  // hydrated only at page init and team switch — without this, a role change
  // stays invisible for the life of the tab while the token quietly rotates
  // every ~13 minutes.
  //
  // 🔴 FROM /me, NEVER FROM THE TOKEN (Phase 2, PULSE-89). refreshToken's own
  // `prime()` already set the in-memory Bearer from the rotated token before
  // this runs — this reads only the active team (the module var, already
  // resolved by init or a switch) and asks Pulse's own membership table for
  // its current role, which reflects a change (an ownership transfer, say)
  // immediately, rather than waiting up to 13 minutes for the next mint.
  const rehydrateRoleSnapshot = useCallback(async () => {
    const active = getActiveTeam()
    if (!active) return
    try {
      const role = await resolveActiveTeamRole(active)
      setUser((prev) => {
        if (!prev) return prev
        if (prev.org_id === active && prev.role === role) return prev
        const merged = { ...prev, org_id: active, role }
        persistUser(merged)
        return merged
      })
    } catch {
      // * Stale build — the snapshot keeps its last value; the next full
      // * navigation re-hydrates from fresh HTML/JS.
    }
  }, [])

  const refreshToken = useCallback(async (signal?: AbortSignal): Promise<{ ok: boolean; transient: boolean }> => {
    const signals = () => ({
      screen_width: window.screen.width,
      screen_height: window.screen.height,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    })
    // * Thread the hook's deadline AbortSignal into the fetch so a refresh the
    // * client has given up on is actually cancelled, not left in flight to
    // * commit a rotation the browser will never receive (the lost-rotation
    // * shape). Audit: 25-08-2026-lost-rotation-reuse-revocation-and-half-state-chrome.md §5.
    //
    // * PULSE OWNS TEAM WRITES NOW (Phase 5, PULSE-92). The route this posts to
    // * no longer forwards an org to id-backend at all, so there is nothing left
    // * to name here — see app/api/auth/refresh/route.ts.
    const post = () =>
      fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        signal,
        body: JSON.stringify(signals()),
      })

    try {
      // * The route answers with the new access token in the body; it becomes
      // * the in-memory Bearer (S3). rehydrateRoleSnapshot primes it too, from
      // * the cookie — the two say the same thing.
      const prime = async (r: Response) => {
        const data = await r.clone().json().catch(() => null)
        if (typeof data?.access_token === 'string' && data.access_token) setAccessToken(data.access_token)
      }

      const res = await post()
      if (res.ok) {
        await prime(res)
        await rehydrateRoleSnapshot()
        return { ok: true, transient: false }
      }

      const data = await res.json().catch(() => null)
      if (data?.retryable) {
        const retry = await post()
        if (retry.ok) {
          await prime(retry)
          await rehydrateRoleSnapshot()
          return { ok: true, transient: false }
        }
        const retryData = await retry.json().catch(() => null)
        return { ok: false, transient: isTransientRefreshFailure(retry.status, retryData) }
      }
      return { ok: false, transient: isTransientRefreshFailure(res.status, data) }
    } catch {
      // * The request never completed. That is a statement about the network,
      // * never about the session.
      return { ok: false, transient: true }
    }
  }, [rehydrateRoleSnapshot])

  const login = (userData: User) => {
    // * Zero-knowledge accounts carry no server-side PII: the column was dropped
    // * (migration 045) and the access token has no email claim. Normalise the
    // * absent email to '' so every consumer takes the documented empty path.
    const enriched = {
      ...userData,
      email: userData.email || '',
      display_name: userData.display_name,
    }
    persistUser(enriched)
    localStorage.setItem('ciphera_token_refreshed_at', Date.now().toString())
    setUser(enriched)
    router.refresh()
    // * Fetch full profile — keep whatever the previous state already held for
    // * the fields the server cannot return.
    apiRequest<User>('/auth/user/me')
      .then((fullProfile) => {
        setUser((prev) => {
          // * org_id/role stay whatever the caller (login's caller) already
          // * resolved — never from THIS response (Phase 2, PULSE-89: the
          // * team resolution owns both, not id-backend's /auth/user/me).
          const merged = {
            ...fullProfile,
            email: fullProfile.email || prev?.email || '',
            display_name: fullProfile.display_name || prev?.display_name,
            org_id: prev?.org_id,
            role: prev?.role,
          }
          persistUser(merged)
          return merged
        })
      })
      .catch((e) => logger.error('Failed to fetch full profile after login', e))
  }

  const logout = useCallback(async () => {
    setIsLoggingOut(true)
    // * Signs out of PULSE: its own family at id-backend, its own cookies. The
    // * ceremony's apex cookies are not ours to expire any more (S3) — the two
    // * document.cookie deletes that used to live here reached across to the
    // * estate's csrf_token, and with it the "already signed in" pass-through
    // * into every other app.
    try {
      const outcome = await logoutAction()
      if (!outcome.revoked && !outcome.already_invalid) {
        reportClientEvent('logout_unconfirmed', String(outcome.status ?? 'unreachable'))
      }
    } catch (e) {
      // * A throw is a TRANSPORT failure, not a refusal: we never got a verdict,
      // * so we know nothing about whether the family was revoked. Reported
      // * rather than swallowed — a discarded response is exactly what let
      // * sign-out revoke nothing in production, undetected, for months.
      logger.error('logoutAction failed; continuing with client-side cleanup', e)
      reportClientEvent('logout_unconfirmed', 'threw')
    }
    setAccessToken(null)
    setActiveTeam(null)
    localStorage.removeItem('user')
    localStorage.removeItem('ciphera_token_refreshed_at')
    localStorage.removeItem('ciphera_last_activity')
    // 🔴 RULE 1 of the vault-key custody decision (owner, 10-09-2026): the
    // stored vault key is cleared HERE, in the same call that ends the session
    // — not "on next load". Sign-out is the moment this device stops being
    // trusted, and a key that survives it is a key nobody chose to keep.
    // Awaited: the navigation below would otherwise race the delete.
    await forgetVaultKeys()
    await clearCacheStorage()
    // * Logout ends with a full navigation to /login, which starts a fresh
    // * attempt. Anything still pending belongs to the session being ended.
    forgetAllPendingAuth()
    Object.keys(localStorage).forEach((key) => {
      if (key.startsWith('cw_auth_') || key.startsWith('cw_pubsub_')) {
        localStorage.removeItem(key)
      }
    })
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      const channel = new BroadcastChannel('ciphera_session')
      channel.postMessage({ type: 'LOGOUT' })
      channel.close()
    }
    // Full page reload ensures the browser sends updated (deleted) cookies
    // to the server. Client-side router.push would race with cookie deletion.
    window.location.href = '/login'
  }, [])

  const { showExpiredModal, refreshWithMutex, refreshDetailed } = useSessionRefresh({
    isAuthenticated: !!user,
    onRefresh: refreshToken,
  })

  // * Inject the DETAILED handler into the API client, not the boolean one — the
  // * client must see `transient` so it does not wipe the cached user on a
  // * network blip. See lib/api/client.ts.
  useEffect(() => {
    setRefreshHandler(refreshDetailed)
    return () => setRefreshHandler(null)
  }, [refreshDetailed])

  /**
   * Open the vault ONCE, here, so the whole app can name the person.
   *
   * 🔴 THE KEY BRIDGE DELIVERED A KEY THAT ONE COMPONENT USED. Until this,
   * `AccountProfileTab` opened the vault into its OWN state — so a
   * zero-knowledge account could be named on exactly one screen, and the
   * account menu rendered "Signed in as" over two empty rows while a perfectly
   * good key sat in IndexedDB. Reported by the owner, 11-09-2026; the write-up
   * is the friction audit §4v.
   *
   * 🔑 NOTHING DOWNSTREAM NEEDS CHANGING. Facet's `UserMenu` already reads
   * `auth.user.display_name` and `auth.user.email`; it was being handed empty
   * ones. Everything reading this context gets the values for free.
   *
   * ⚠️ FAILS SOFT AND SILENTLY TO THE USER, by design: no key, an expired one,
   * or a vault re-sealed in another browser all end with an unnamed session —
   * the state that existed before this, and the one the Settings password
   * prompt exists to resolve. It is logged, never surfaced: a lock that is
   * simply still locked is not an error.
   *
   * ⚠️ It never overwrites an address we already have, and never lands a value
   * on a DIFFERENT account than the one it started for — an account switch
   * mid-flight must not inherit the previous person's name.
   */
  useEffect(() => {
    const id = user?.id
    if (!id) {
      // Signed out: nothing is known about a vault that has no owner.
      setVaultState('unknown')
      return
    }
    // Already named — a ceremony just ran, or a legacy session carries it.
    if (user?.email) {
      setVaultState('open')
      return
    }

    let cancelled = false
    void (async () => {
      /**
       * 🔴 EVERY PATH OUT OF HERE SETS A STATE. An early return that leaves
       * `vaultState` at 'unknown' is a surface waiting forever for an answer
       * that already arrived — which, for anything rendering a loading
       * treatment, is worse than the wrong answer because it never resolves.
       */
      try {
        const key = await loadVaultKey(id)
        if (cancelled) return
        if (!key) { setVaultState('locked'); return }

        const pii = await openVaultWithKey(key)
        if (cancelled) return
        if (!pii?.email) { setVaultState('locked'); return }

        setUser((prev) => mergeVaultPii(prev, id, pii))
        setVaultState('open')
      } catch (e) {
        // A key that will not open this vault — re-sealed elsewhere, or for
        // another account. Locked is the honest answer, and the password prompt
        // is the way out of it.
        logger.warn('vault: could not open this account’s vault for the session', e)
        if (!cancelled) setVaultState('locked')
      }
    })()
    return () => { cancelled = true }
  }, [user?.id, user?.email])

  const refresh = useCallback(async () => {
    try {
      await loadSession()
      const userData = await apiRequest<User>('/auth/user/me')
      // * org_id/role come from the ACTIVE TEAM and /me — never from the
      // * token (Phase 2, PULSE-89). This is what makes handleTransfer's
      // * post-transfer refresh() actually show the new role: pulse-backend
      // * checks it per request now, so there is a live answer to ask for
      // * instead of waiting on the next token mint.
      const active = getActiveTeam()
      const role = active ? await resolveActiveTeamRole(active) : undefined

      setUser((prev) => {
        // * For ZKE users the server returns empty email/display_name.
        // * Prefer server → state → empty.
        const merged = {
          ...userData,
          email: userData.email || prev?.email || '',
          display_name: userData.display_name || prev?.display_name,
          org_id: active ?? prev?.org_id,
          role: active ? role : prev?.role,
        }
        persistUser(merged)
        return merged
      })
    } catch (e) {
      logger.error('Failed to refresh user data', e)
    }
    // * Clear SWR cache so stale data isn't served after token refresh.
    // * The data is set to undefined synchronously and every mounted key
    // * refetches under the token loadSession() just primed. The workspace
    // * switch (lib/hooks/useOrgSwitcher.ts) relies on THIS as its cache purge —
    // * a second cache-wide mutate stacked after it with `revalidate: false`
    // * makes SWR discard these refetches and start none (pulse#730).
    swrMutate(() => true, undefined, { revalidate: true })
    router.refresh()
  }, [router, swrMutate])

  // Rotate the token, THEN re-hydrate. The plain refresh() re-reads the
  // CURRENT cookie, which after a server-side role change (ownership
  // transfer) still carries the old role — only a rotation mints a cookie
  // from the server's truth. Callers that changed their own role go through
  // this, not refresh().
  const refreshSession = useCallback(async () => {
      await refreshWithMutex()
      await refresh()
  }, [refreshWithMutex, refresh])

  // * Team recovery (Phase 2, PULSE-89). pulse-api's team-shaped 403 (missing
  // * header, not a member, team deleted) calls this — see lib/api/client.ts's
  // * setTeamRecoveryHandler for the fire-and-forget/single-flight/throttle
  // * rules; this is only the RESOLUTION, run at most once per throttle
  // * window.
  useEffect(() => {
    const recoverTeam = async () => {
      const before = getActiveTeam()
      try {
        const me = await getMe()
        // * Fix 2 (PULSE-89 review): re-read AFTER the /me round trip, not
        // * only at the start. activateTeam's own serialisation (see
        // * switchOrganization.ts) stops two switches from interleaving their
        // * WRITES, but this decision was made from a snapshot that can go
        // * stale during the network round trip above — a person's own
        // * switch (or another recovery run) can complete while this request
        // * was in flight. If the active team no longer matches what this
        // * decision was based on, whatever changed it already knows better
        // * than a stale /me read; do nothing rather than undo it.
        const current = getActiveTeam()
        if (current !== before) return
        const next = pickActiveTeam(me, current)
        if (next && next !== current) {
          logger.warn('team recovery: switching the active team', { from: current, to: next })
          await switchOrganizationSession(next, refresh)
        } else if (next === null) {
          // * No membership left anywhere — the same state a brand-new
          // * zero-teams account is in. Clear the preference and drop org_id
          // * so the existing zero-teams branch above provisions a workspace.
          logger.warn('team recovery: no team left; clearing the active team', { from: current })
          setActiveTeam(null)
          await setActiveTeamAction(null)
          setUser((prev) => (prev ? { ...prev, org_id: undefined } : prev))
        }
      } catch (e) {
        logger.error('team recovery failed', e)
      }
    }
    setTeamRecoveryHandler(recoverTeam)
    return () => setTeamRecoveryHandler(null)
  }, [refresh])

  // Initial load
  useEffect(() => {
    const init = async () => {
        cleanupStaleStorage()

        // * 1. Check server-side session (cookies). Never on a status page on a site's own domain: there is no session
        // * to find there, and Next's action client never reads the domain's 404, so the request stayed open in the
        // * browser and the console showed a failed load on the customer's domain (measured 11-12-2026).
        let session: Awaited<ReturnType<typeof loadSession>> = null
        if (!onStatusDomain) {
          try {
            session = await loadSession()
          } catch {
            // * Stale build — treat as no session. The login page will redirect
            // * to the auth service via window.location.href (full navigation),
            // * which fetches fresh HTML/JS from the server on return.
          }
        }

        // * 2. If no access_token but user was previously logged in, try refresh.
        // *
        // * 🔴 On a TRANSIENT failure (network down, 5xx, timeout) this retries on
        // * a backoff while `loading` holds — it does NOT null the user. A wake-time
        // * blip used to take the definitive path here, wipe the cached user, and
        // * leave the context logged-out for the life of the browser profile with
        // * no way back. Only the server saying "this credential is dead" ends the
        // * session; an unreachable server proves nothing.
        // * Audit: 25-08-2026-lost-rotation-reuse-revocation-and-half-state-chrome.md §3, §5.3
        if (typeof window !== 'undefined') scrubStoredUserPii()
        const cachedUser = typeof window !== 'undefined' ? localStorage.getItem('user') : null
        let definitiveReject = false
        if (!session && cachedUser) {
          setHadPriorSession(true)
          const INIT_BACKOFF_MS = [5_000, 15_000, 45_000, 60_000]
          for (let attempt = 0; ; attempt++) {
            const outcome = await refreshDetailed()
            if (outcome.ok) {
              try {
                session = await loadSession()
              } catch {
                // * Stale build — fall through (cache kept: the refresh proved
                // * the session alive; a full navigation re-hydrates).
              }
              break
            }
            if (!outcome.transient) {
              definitiveReject = true
              break
            }
            // * Entering the retry loop: surface it, so app routes can render
            // * the "Restoring your session" takeover instead of a blank frame.
            setRecovering(true)
            // * Transient: wait out the backoff, but return early the moment the
            // * browser reports the network back.
            const delay = INIT_BACKOFF_MS[Math.min(attempt, INIT_BACKOFF_MS.length - 1)]
            await new Promise<void>((resolve) => {
              const timer = setTimeout(() => {
                window.removeEventListener('online', onOnline)
                resolve()
              }, delay)
              const onOnline = () => {
                clearTimeout(timer)
                window.removeEventListener('online', onOnline)
                resolve()
              }
              window.addEventListener('online', onOnline)
            })
          }
          setRecovering(false)
        }

        if (session) {
            setUser(session)
            persistUser(session)
            localStorage.setItem('ciphera_token_refreshed_at', Date.now().toString())

            // * PULSE DECIDES THE ACTIVE TEAM (Phase 2, PULSE-89). session.org_id
            // * is only this browser's PREFERENCE (the pulse_team cookie) —
            // * /me is the membership truth. A device with no or a stale cookie
            // * is aligned here: activateTeam records Pulse's own preference.
            //
            // 🔴 FIX 1 (PULSE-89 review): the team-readiness gate
            // (lib/api/client.ts) resolves the MOMENT the team is known, not
            // only once /me has confirmed it. A cookie-borne preference is a
            // KNOWN team — every pulse-api request a component fires from
            // here on may carry it, even while /me is still validating it.
            // Without this, a full page load with a perfectly good
            // pulse_team cookie still blocked every early request for the
            // full round trip to /me.
            if (session.org_id) {
              setActiveTeam(session.org_id)
              markTeamResolved()
            }

            let activeOrgId: string | undefined
            let activeRole: string | undefined
            try {
              const me = await getMe()
              const active = pickActiveTeam(me, session.org_id ?? null)
              if (active && active !== session.org_id) {
                try {
                  await activateTeam(active)
                } catch (e) {
                  // * activateTeam sets the in-memory active team before it can
                  // * fail — only the pulse_team cookie may not have persisted.
                  // * Not fatal: the choice still works for this tab, and
                  // * resolves again on the next load.
                  logger.error('Could not persist the active team preference', e)
                }
              }
              setActiveTeam(active)
              // * No-op if the cookie already resolved it above. Otherwise
              // * this IS the first resolution — including a genuine
              // * `active === null` (the zero-team case): never leave the
              // * gate hanging on "no team", or the provisioning flow below
              // * would wait out the full 10s timeout on its own first call.
              markTeamResolved()
              activeOrgId = active ?? undefined
              activeRole = active ? teamRole(me, active) ?? undefined : undefined
            } catch (e) {
              logger.error('Could not resolve the active team from /me', e)
              setActiveTeam(session.org_id ?? null)
              // * Best-effort resolution; a wrong team self-heals via team
              // * recovery on the first team-shaped 403. Still resolves the
              // * gate — a request must not wait 10s for a /me that already
              // * failed once.
              markTeamResolved()
              activeOrgId = session.org_id
              // * role stays undefined — the recovery handler re-resolves on
              // * the first team-shaped 403.
            }

            // * Fetch full profile from API; org_id/role come from the team
            // * resolution above, never from this response.
            // * For ZKE users the server returns empty email/display_name — preserve
            // * the values from the session (JWT payload).
            try {
              const userData = await apiRequest<User>('/auth/user/me')
              // * The stored user carries no email or name (persistUser); the
              // * vault effect below re-merges them in memory.
              const merged = {
                ...userData,
                email: userData.email || session.email,
                display_name: userData.display_name,
                org_id: activeOrgId,
                role: activeRole,
              }
              // * Keep what the vault effect may already have named in memory.
              setUser((prev) => prev && prev.id === merged.id
                ? { ...merged, email: merged.email || prev.email, display_name: merged.display_name || prev.display_name }
                : merged)
              persistUser(merged)
            } catch (e) {
              logger.error('Failed to fetch full profile', e)
              setUser((prev) => (prev ? { ...prev, org_id: activeOrgId, role: activeRole } : prev))
            }
        } else {
            // * Fix 1 (PULSE-89 review): no session at all — logged out, or
            // * a marketing page. Nothing here will ever resolve a team, so
            // * resolve the gate right now rather than make every early
            // * pulse-api request on the page wait out the full 10s
            // * safety-net timeout for a session that does not exist.
            markTeamResolved()

            // * No session. Wipe the cache ONLY when the server definitively
            // * rejected the credential (or there was never a cached user).
            // * After an ok-refresh-but-stale-build, or with no verdict at all,
            // * the cache is the recovery path's seed — destroying it makes the
            // * logged-out state permanent.
            if (!cachedUser || definitiveReject) {
              localStorage.removeItem('user')
            }
            // The session is GONE, not merely interrupted — so the vault key
            // goes with it. Deliberately NOT done on the expiry/takeover path
            // below, where the recovery effect can bring the session back and
            // re-locking would cost a password for a blip.
            if (definitiveReject) void forgetVaultKeys()
            if (definitiveReject && cachedUser) {
              reportClientEvent('session_lost_on_live_tab', 'init_definitive_reject')
            }
            setUser(null)
        }

        setLoading(false)
    }
    init()
  }, [])

  // * Durable session-history signal for the takeover: a 1-year cookie set on
  // * every authenticated session, NEVER cleared by logout. It only says "this
  // * browser has signed in before" — display-only, no auth weight — and it is
  // * what lets the takeover tell "signed out" from "never signed in" after
  // * every fragile in-memory flag is gone (cross-tab logout, cache wipe).
  // * Audit: 25-08-2026-lost-rotation-reuse-revocation-and-half-state-chrome.md §5.2
  useEffect(() => {
    if (user && typeof document !== 'undefined') {
      document.cookie = 'pulse_had_session=1; Max-Age=31536000; Path=/; SameSite=Lax'
    }
  }, [user])

  // * A DEFINITIVE session death on an app route ends the session in state, so
  // * the route renders the takeover — the one thing a dead session shows
  // * (design D, approved 26-08-2026). The facet modal remains the surface for
  // * marketing routes, where there is no app chrome to take over; it clears
  // * itself when isAuthenticated flips false.
  useEffect(() => {
    if (showExpiredModal && pathname && isAuthedAppRoute(pathname)) {
      localStorage.removeItem('user')
      setUser(null)
    }
  }, [showExpiredModal, pathname])

  // * RECOVERY PATH. Once the context flipped to logged-out, nothing used to
  // * ever re-check: `user` went null, useSessionRefresh unmounted, and data
  // * hooks kept succeeding or failing on their own — the context could not
  // * come back even when the session was fine (another tab refreshed it, the
  // * network returned, the cookie jar is valid again). Re-probe the session on
  // * the signals that it may be back; on success the user is restored in place.
  // * Audit: 25-08-2026-lost-rotation-reuse-revocation-and-half-state-chrome.md §3, §5.3
  useEffect(() => {
    if (user || loading || !hadPriorSession || typeof window === 'undefined') return
    let cancelled = false
    let probing = false
    const tryRecover = async () => {
      if (cancelled || probing) return
      probing = true
      try {
        let session = await loadSession().catch(() => null)
        if (!session) {
          // * No live access token — the refresh cookie may still be good.
          const outcome = await refreshDetailed()
          if (outcome.ok) {
            session = await loadSession().catch(() => null)
          }
        }
        if (!cancelled && session) {
          persistUser(session)
          localStorage.setItem('ciphera_token_refreshed_at', Date.now().toString())
          setUser(session)
          reportClientEvent('session_recovered_on_live_tab')
        }
      } finally {
        probing = false
      }
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') void tryRecover()
    }
    const onStorage = (e: StorageEvent) => {
      // * Another tab on this origin refreshed successfully — its token is in
      // * the shared jar, so this tab's session is live again.
      if (e.key === 'ciphera_token_refreshed_at' && e.newValue) void tryRecover()
    }
    const onOnline = () => void tryRecover()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('storage', onStorage)
    window.addEventListener('online', onOnline)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('online', onOnline)
    }
  }, [user, loading, hadPriorSession, refreshDetailed])

  // * Telemetry: the moment the expiry modal goes up IS "a session was lost on
  // * a live tab" — the event the 25-08 incident had to be reconstructed
  // * without. Counted, not screenshotted, from now on.
  useEffect(() => {
    if (showExpiredModal) {
      reportClientEvent('session_lost_on_live_tab', 'expiry_modal_shown')
    }
  }, [showExpiredModal])

  // * Sync session across browser tabs using BroadcastChannel
  useSessionSync({
    onLogout: () => {
      setAccessToken(null)
      setActiveTeam(null)
      localStorage.removeItem('user')
      localStorage.removeItem('ciphera_token_refreshed_at')
      localStorage.removeItem('ciphera_last_activity')
      // A sibling tab signed out, which is a sign-out. Same rule 1.
      void forgetVaultKeys()
      void clearCacheStorage()
      setUser(null)
      // * hadPriorSession deliberately NOT cleared: this browser demonstrably
      // * had a session (a sibling tab just ended it). Clearing it here was one
      // * of the two paths into the marketing-over-app franken-state. The
      // * durable pulse_had_session cookie is the takeover's real signal now.
      router.push('/')
      router.refresh()
    },
    onLogin: (userData) => {
      setUser(userData as User)
      router.refresh()
    },
    onRefresh: () => {
      refresh()
    },
  })

  // * Stable primitives for the effect dependency array — avoids re-running
  // * on every render when the `user` object reference changes.
  const isAuthenticated = !!user
  const userOrgId = user?.org_id
  // * Same reason as the two above: a primitive, so the wall effect does not
  // * re-run on every render just because the `user` object identity changed.
  const userRole = user?.role

  // * Organization Wall & Auto-Switch
  useEffect(() => {
    const checkOrg = async () => {
      if (!loading && isAuthenticated) {
        if (pathname?.startsWith('/auth/callback')) return

        try {
          const organizations = await getUserOrganizations()

          if (organizations.length === 0) {
            // 🔴 THE /join EXEMPTION IS LOAD-BEARING, TWICE OVER. It already
            // stopped somebody deciding whether to accept an invite from being
            // bounced into the wizard; now it also stops them being handed a
            // stray workspace of their own seconds before they join somebody
            // else's. /setup is exempt for the same reason it always was.
            // /connect joins them (PULSE-41): it provisions for itself, in the open.
            if (isExemptFromWorkspaceProvisioning(pathname)) return

            // The catch-all. The auth callback provisions on the way in, so
            // this normally finds a workspace already there; it covers the
            // paths that skip the callback, and a callback whose call failed.
            // Idempotent server-side, so firing both is free.
            try {
              const ensured = await ensureDefaultOrganization()
              // A sign-up the callback did not provision (lib/welcomeAnalytics.ts).
              if (ensured.created) trackSignedUp()
              // Records the new team as Pulse's own active-team preference
              // (X-Pulse-Team header + the pulse_team cookie). Throws only if
              // the preference could not be persisted.
              await activateTeam(ensured.organization.id)
              const role = await resolveActiveTeamRole(ensured.organization.id)
              const merged = { ...user, id: user?.id ?? '', email: user?.email ?? '', totp_enabled: user?.totp_enabled ?? false, org_id: ensured.organization.id, role }
              setUser(merged)
              persistUser(merged)
              // 🔴 An org-context switch, so the cache goes with it. The
              // shared org list (lib/swr/organizations.ts) is keyed by user,
              // not org, and may already hold the empty answer this branch
              // just made untrue: without the purge the new workspace never
              // reaches the user menu and the team-state signal stays wrong
              // until a full reload. Bearer and session are the new org's by
              // now, which is the purge's precondition (lib/swr/org-switch.ts).
              swrMutate(() => true, undefined, { revalidate: true })
              router.refresh()
              return
            } catch (e) {
              // Never strand somebody with no way forward: the manual form is
              // still there, and it is now a genuine fallback rather than the
              // first thing a new person meets.
              logger.error('Could not provision a default workspace', e)
              router.push('/setup/org')
              return
            }
          }

          // * Onboarding lock: if current org hasn't completed onboarding, redirect to setup.
          // * /settings/* is EXEMPT (ruled C1, 25-08-2026): the wall used to gate every
          // * app route, so an org abandoned mid-wizard could not be managed or even
          // * DELETED — the danger zone sat behind the wall it needed to escape.
          // 🔴 THE WALL ONLY BINDS SOMEONE WHO CAN CLEAR IT (05-09-2026).
          //
          // onboarding_completed_at is an ORG-level flag, but ciphera-id lets
          // ONLY the owner write it (CompleteOnboardingHandler hard-403s
          // role != "owner"). So walling a non-owner pointed them at a wizard
          // whose final step they are refused, forever: walked through
          // /setup/site, /setup/install and /setup/plan — a BILLING step — then
          // bounced back, with the 403 swallowed and no error ever rendered.
          // Self-removal is blocked server-side and there is no leave-org
          // client, so the only exit was /settings/*, or deleting the account.
          //
          // Measured 05-09: population zero (no org has >1 member and no invite
          // link has ever been created) — but the invite flow IS shipped and
          // mounted (id-backend main.go: the public /invite-links/:code GET, the
          // accept POST, and owner/admin CRUD; pulse-frontend's own
          // InviteLinksSection creates them from the wall-EXEMPT /settings). It
          // is one invitation away, and the invite handlers never look at
          // onboarding state.
          //
          // ⚠️ Deliberately relaxed only on POSITIVE evidence. An absent role is
          // still walled, exactly as before: we skip the wall when we KNOW the
          // viewer is not the owner, never merely because we failed to find out.
          // 🔴 `/join` IS EXEMPT HERE TOO. The zero-orgs branch above has
          // always exempted it; this one did not — so somebody who already has
          // a workspace of their own, abandoned mid-wizard, and then clicks a
          // colleague's invite link was bounced OUT of the invite and into
          // their own unfinished setup. They accepted nothing, and the link
          // they were sent appeared to be broken.
          // * /connect (the MCP consent page) is exempt too: see
          // * isExemptFromOnboardingWall for why each route is on the list.
          if (
            userOrgId &&
            isSubjectToOnboardingWall(userRole) &&
            !isExemptFromOnboardingWall(pathname)
          ) {
            const cacheKey = onboardingDoneCacheKey(userOrgId)
            const cached = typeof window !== 'undefined' && localStorage.getItem(cacheKey)
            if (!cached) {
              try {
                const org = await getOrganization(userOrgId)
                if (!org.onboarding_completed_at) {
                  // * Resume at the step the org's sites imply, computed from
                  // * server state — the fixed '/setup/site' target invited a
                  // * duplicate site from every org that already had one.
                  // *
                  // * 🔑 ONE DEFINITION. The auth callback resolves the same
                  // * destination before it lands, so this mapping lives in
                  // * lib/auth/landing-target.ts and neither caller owns a copy.
                  //
                  // 🔴 THE WALL'S REAL QUESTION IS "CAN THIS WORKSPACE RECEIVE
                  // DATA YET" (11-09-2026), not "did somebody finish the
                  // wizard". Until today the only writer of the flag was
                  // /setup/done, AFTER payment state settles — so the wall was
                  // cleared only by completing a funnel that ends in a PRICING
                  // decision, and a stranger who would not pick a plan and
                  // could not install was locked out of the product entirely.
                  // Measured: pomofocus.io, Pulse's first external signup,
                  // reached /sites, was pushed back to /setup/install two
                  // seconds later, and never returned.
                  //
                  // A site IS that moment, so a site-owning org passes and its
                  // flag is healed forward in the background. The flag stays a
                  // one-way door (ciphera-id's UPDATE ... WHERE ... IS NULL);
                  // only its trigger moved.
                  let sites: Site[] | null = null
                  try {
                    sites = await listSites()
                  } catch {
                    // ⚠️ DO NOT FALL BACK TO THE WIZARD. A sites fetch that
                    // failed says nothing about whether this org has a site,
                    // and pushing on no evidence is how the wall produced a
                    // redirect that read as the app glitching. The wall
                    // re-asks on the next route; letting the page render is
                    // the safe wrong answer, and usually the right one.
                  }
                  if (sites) {
                    const target = resumeTargetForSites(sites)
                    if (target) {
                      router.push(target)
                      return
                    }
                    // A site exists. Record it and let them through — never
                    // await, because nothing about this person's navigation
                    // should wait on a write they did not ask for.
                    void markOnboardingComplete(userOrgId)
                  }
                } else {
                  localStorage.setItem(cacheKey, '1')
                }
              } catch {
                // org fetch failed — don't block
              }
            }
          }

          // * If user has organizations but no context (org_id), switch to the first one
          if (!userOrgId && organizations.length > 0) {
             const firstOrg = organizations[0]

             try {
                 // Records the team as Pulse's own active-team preference —
                 // see the zero-teams branch above.
                 await activateTeam(firstOrg.organization_id)
                 const role = await resolveActiveTeamRole(firstOrg.organization_id)
                 try {
                   const fullProfile = await apiRequest<{ id: string; email: string; display_name?: string; totp_enabled: boolean; org_id?: string; role?: string }>('/auth/user/me')
                   // * For ZKE users, preserve existing PII when server returns empty values.
                   // * org_id/role come from the team resolution above, never from
                   // * this response.
                   const merged = {
                     ...fullProfile,
                     email: fullProfile.email || user?.email,
                     display_name: fullProfile.display_name || user?.display_name,
                     org_id: firstOrg.organization_id,
                     role,
                   }
                   setUser(merged)
                   persistUser(merged)
                 } catch {
                   // * The account's own profile does not change when it
                   // * switches teams; only org_id/role do, and both are
                   // * already known here.
                   const merged = { ...user, id: user?.id ?? '', email: user?.email ?? '', totp_enabled: user?.totp_enabled ?? false, org_id: firstOrg.organization_id, role }
                   setUser(merged)
                   persistUser(merged)
                 }
                 // * Same org-context switch, same purge as the branch above.
                 swrMutate(() => true, undefined, { revalidate: true })
                 router.refresh()
             } catch (e) {
                 logger.error('Failed to auto-switch context', e)
             }
          }
        } catch (e) {
          logger.error("Failed to fetch organizations", e)
        }
      }
    }
    
    checkOrg()
  }, [loading, isAuthenticated, userOrgId, userRole, pathname, router, swrMutate])

  return (
    <AuthContext.Provider value={{ user, vaultState, loading, hadPriorSession, recovering, login, logout, refresh, refreshSession }}>
      {isLoggingOut && <LoadingOverlay logoSrc={cdnUrl('/pulse_icon_no_margins.png')} title={PULSE_TITLE} />}
      {/* On app routes the takeover IS the expired surface — the modal would be
          a second voice over it. It stays for marketing routes. */}
      <SessionExpiryWarning
        show={showExpiredModal && !(pathname && isAuthedAppRoute(pathname))}
        onSignIn={logout}
      />
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
