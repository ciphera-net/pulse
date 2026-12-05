'use client'

/**
 * Creating a team and moving into it: the one sequence both "Create a team" screens run (`app/setup/org/page.tsx`
 * today, and `components/setup-flow/CreateTeam.tsx` for a team with the setup flow's beta, R83). Kept in one place
 * because its order is the fix of real faults (pulse#730: the new team active BEFORE any other call; PULSE-89: the
 * role from Pulse's own /me, never guessed; the cache-wide clear, or the next screen shows the old team's site).
 *
 * The caller navigates. A thrown error is the create's own (read it with `orgCreateError`); nothing after a failed
 * create runs.
 */
import { useCallback } from 'react'
import { useSearchParams } from 'next/navigation'
import apiRequest, { ApiError } from '@/lib/api/client'
import { getMe, teamRole } from '@/lib/api/me'
import { createOrganization, type Organization } from '@/lib/api/organization'
import { useAuth } from '@/lib/auth/context'
import { activateTeam } from '@/lib/auth/switchOrganization'
import { useSetup } from '@/lib/setup/context'
import { useClearOrgScopedCaches } from '@/lib/swr/org-switch'
import { logger } from '@/lib/utils/logger'
import { trackWelcomeWorkspaceCreated } from '@/lib/welcomeAnalytics'

/** Today's slug: the name in lower case, every other character a hyphen. */
export function slugFromName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'my-organization'
}

/** The server's rule for a slug (pulse-backend validateTeamSlug): lower-case letters, numbers and hyphens, 3 to 30. */
const SLUG_MIN = 3
const SLUG_MAX = 30

/**
 * A slug the server accepts for any name: today's, cut to 30 characters, and "my-team" when what is left is shorter
 * than three (a name of two letters, or of letters outside a to z only). The slug appears nowhere a person reads, so
 * nothing about the name has to be refused for it.
 */
export function teamSlug(name: string): string {
  const slug = slugFromName(name).slice(0, SLUG_MAX).replace(/-+$/, '')
  return slug.length >= SLUG_MIN ? slug : 'my-team'
}

/** `base` with four random letters and digits after it, still inside the server's 30 characters. */
export function withSuffix(base: string, random: () => number = Math.random): string {
  const suffix = Array.from({ length: 4 }, () => '0123456789abcdefghijklmnopqrstuvwxyz'[Math.floor(random() * 36)]).join('')
  return `${base.slice(0, SLUG_MAX - 5).replace(/-+$/, '')}-${suffix}`
}

/** Tries after the first, when the slug is taken: the new screen's name is the person's, the slug is not. */
const TAKEN_SLUG_RETRIES = 3

function slugTaken(err: unknown): boolean {
  return err instanceof ApiError && err.status === 409
}

export interface CreateTeamOptions {
  /**
   * How the slug is made. `today` keeps the classic screen exactly as it was (`slugFromName`, one try, the server's
   * words on a taken slug); `robust` is the new screen's (`teamSlug`, and a taken slug tried again with a suffix).
   */
  slugs?: 'today' | 'robust'
}

export function useCreateTeam({ slugs = 'today' }: CreateTeamOptions = {}): (rawName: string) => Promise<Organization> {
  const searchParams = useSearchParams()
  const { user, login } = useAuth()
  const { setOrg, completeStep } = useSetup()
  const clearOrgScopedCaches = useClearOrgScopedCaches()

  return useCallback(
    async (rawName: string) => {
      const name = rawName.trim()
      let org: Organization
      if (slugs === 'robust') {
        const base = teamSlug(name)
        let attempt = 0
        for (;;) {
          try {
            org = await createOrganization(name, attempt === 0 ? base : withSuffix(base))
            break
          } catch (err) {
            if (!slugTaken(err) || attempt >= TAKEN_SLUG_RETRIES) throw err
            attempt++
          }
        }
      } else {
        org = await createOrganization(name, slugFromName(name))
      }

      // Sets the new team as Pulse's active team (X-Pulse-Team header + the pulse_team cookie) BEFORE the profile
      // fetch below or the site step's listSites() run, or both go out scoped to the team the session WAS on
      // (pulse#730). Throws only if the preference could not be persisted.
      await activateTeam(org.id)

      // * Fix 3 (PULSE-89 review): the role comes from PULSE's own membership table, never from Ciphera ID's
      // * /auth/user/me — id-backend cannot know the role in a team pulse-backend itself just created the membership
      // * row for. Left undefined on any /me failure rather than falling back to a guess; the rehydrate paths
      // * (refresh(), rehydrateRoleSnapshot) fill it in from a later /me read.
      let role: string | undefined
      try {
        role = teamRole(await getMe(), org.id) ?? undefined
      } catch (e) {
        logger.error("Could not resolve the new team's role from /me", e)
      }

      try {
        const fullProfile = await apiRequest<{
          id: string
          email: string
          display_name?: string
          totp_enabled: boolean
          org_id?: string
          role?: string
        }>('/auth/user/me')
        login({
          ...fullProfile,
          email: fullProfile.email || user?.email || '',
          display_name: fullProfile.display_name || user?.display_name,
          // * The team just created and switched into — known outright, never guessed from the token (activateTeam
          // * no longer carries one).
          org_id: org.id,
          role,
        })
      } catch {
        // * The account's own profile does not change when it switches teams; only org_id/role do, and both are
        // * already known here.
        login({ ...user, id: user?.id ?? '', email: user?.email ?? '', totp_enabled: user?.totp_enabled ?? false, org_id: org.id, role })
      }

      setOrg(org.id, name)
      completeStep('org')
      trackWelcomeWorkspaceCreated(Boolean(searchParams.get('plan')))
      // The session now points at the NEW org — every cached fact about the old one is a lie here. Without this, the
      // site step rendered the previous org's site as "Pick up where you left off". The Bearer is already the new
      // org's (above), so the refetch this starts is too, /me included: the new team's betas are read afresh.
      await clearOrgScopedCaches()
      return org
    },
    [slugs, searchParams, user, login, setOrg, completeStep, clearOrgScopedCaches],
  )
}
