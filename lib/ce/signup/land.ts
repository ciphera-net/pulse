/**
 * Where a person goes once the Community Edition has made their account and signed them in: the same calls Cloud's
 * sign-in callback makes for a new account (app/auth/callback/page.tsx), composed here because that page is Cloud's.
 *
 * - The server's first account: its team is made (`ensureDefaultOrganization`) and opened, then the site chosen on the
 *   first step is added, so Pulse opens on the setup flow's install step (owner, §18 block 1). A site that could not be
 *   added opens the site step with the address filled in and the reason under it, as in Cloud.
 * - A person joining by invite: the invite is accepted and its team opened, as the line under the step's title says
 *   ("Set up your sign-in, then join {team}."). An invite that no longer works opens its own page, which says why.
 *
 * - A sign-in: a stored return (an invite, a deep link) wins, as in Cloud; else the person's team is found or made and
 *   opened, and the page their role and the team's setup call for opens (the callback's own rules).
 *
 * A failure here never undoes the sign-in: the person is signed in, and the setup flow or the invite page repairs what
 * did not happen.
 */
import { acceptInviteLink, ensureDefaultOrganization, shouldProvisionWorkspace } from '@/lib/api/organization'
import { getMe, teamRole } from '@/lib/api/me'
import { activateTeam } from '@/lib/auth/switchOrganization'
import { resolveLandingTarget } from '@/lib/auth/landing-target'
import { claimReturnTarget, peekReturnTarget } from '@/lib/auth/return-target'
import { safeRedirectUrl } from '@/lib/utils/safe-redirect'
import { SETUP_INSTALL_PATH, SETUP_SITE_PATH, addChosenSite, rememberSiteHandoff } from '@/lib/setup/chosen-site'
import { logger } from '@/lib/utils/logger'

const HOME = '/'

/** The first account: the team, then the chosen site; answers the address to open. */
export async function landFirstAccount(site: string | null): Promise<string> {
  let orgId: string
  let landing: string | null
  try {
    const ensured = await ensureDefaultOrganization()
    orgId = ensured.organization.id
    await activateTeam(orgId)
    landing = await resolveLandingTarget({ orgId, role: undefined, createdWorkspace: ensured.created })
  } catch (e) {
    // The setup flow's own wall makes the team on the next page.
    logger.error('Could not make the first team', e)
    return HOME
  }
  if (landing === SETUP_SITE_PATH && site) {
    try {
      const outcome = await addChosenSite(site, orgId)
      if (outcome.added) return SETUP_INSTALL_PATH
      rememberSiteHandoff(site, outcome.message)
    } catch (e) {
      logger.error('Could not add the site chosen on the first run', e)
    }
  }
  return landing ?? HOME
}

/** A person who joined by invite: the invite accepted and its team opened; answers the address to open. */
export async function landInvited(code: string): Promise<string> {
  try {
    const result = await acceptInviteLink(code)
    try {
      await activateTeam(result.organization_id)
    } catch (e) {
      logger.error('Could not switch into the joined team', e)
    }
    return HOME
  } catch (e) {
    // The invite page says why (expired, revoked, already a member) and offers what is left.
    logger.error('Could not accept the invite after joining', e)
    return `/join/${encodeURIComponent(code)}`
  }
}

/** A person who signed in on the sign-in page; answers the address to open. */
export async function landSignedIn(): Promise<string> {
  // PEEK first: provisioning is skipped for a sign-in on its way to an invite, whose page joins the team itself.
  const stored = peekReturnTarget()
  let landing: string | null = null
  if (shouldProvisionWorkspace(stored)) {
    try {
      const ensured = await ensureDefaultOrganization()
      const orgId = ensured.organization.id
      await activateTeam(orgId)
      let role: string | undefined
      if (!ensured.created) {
        try {
          role = teamRole(await getMe(), orgId) ?? undefined
        } catch (e) {
          logger.error("Could not resolve this team's role from /me", e)
        }
      }
      landing = await resolveLandingTarget({ orgId, role, createdWorkspace: ensured.created })
    } catch (e) {
      // Not fatal: the org wall makes the team on the next page.
      logger.error('Could not open a team after signing in', e)
    }
  }
  const target = landing ?? HOME
  const claimed = claimReturnTarget()
  return claimed ? safeRedirectUrl(claimed, target) : target
}
