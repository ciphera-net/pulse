'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { AUTH_ERROR_MESSAGES, Button, Select, toast } from '@ciphera-net/facet'
import { ArrowsLeftRight, ClockCountdown, ShieldWarning, Warning } from '@phosphor-icons/react'
import { AppLink } from '@/components/AppLink'
import { AppMark } from '@/components/connect/AppMark'
import { ConnectFrame, ConnectLoading, PulseMark, leaveFor } from '@/components/connect/frame'
import { EmptyRow, PanelRow, PanelRows } from '@/components/settings/panels'
import { SiteFavicon } from '@/components/sites/SiteFavicon'
import { ApiError } from '@/lib/api/client'
import {
  approveWordPressRequest,
  cancelWordPressRequest,
  getWordPressPreview,
  getWordPressRequest,
  outcomeChangedRequest,
  type WordPressApproval,
  type WordPressCancelReason,
  type WordPressOutcome,
  type WordPressPreview,
  type WordPressRequest,
} from '@/lib/api/connect'
import { initiateOAuthFlow, initiateSignupFlow } from '@/lib/api/oauth'
import { ensureDefaultOrganization, getUserOrganizations, type OrganizationMember } from '@/lib/api/organization'
import { lookupSite, type SiteLookup } from '@/lib/api/site-lookup'
import { listSites, type Site } from '@/lib/api/sites'
import { useAuth } from '@/lib/auth/context'
import { markOnboardingComplete } from '@/lib/auth/landing-target'
import { useCan } from '@/lib/auth/permissions'
import { rememberReturnTarget } from '@/lib/auth/return-target'
import { switchOrganizationSession } from '@/lib/auth/switchOrganization'
import { docsUrl } from '@/lib/docs'
import { hasFeature } from '@/lib/edition'
import { getIntegration } from '@/lib/integrations'
import { limitLines, siteNameFor } from '@/lib/setup/add-site'
import { AGREED_LIMIT_NOTICE } from '@/lib/site-limit'
import { logger } from '@/lib/utils/logger'
import { browserTimeZone } from '@/lib/utils/timezones'
import { trackSignedUp, trackWelcomeSiteAdded } from '@/lib/welcomeAnalytics'

/**
 * /connect?wordpress=<id>: the card a WordPress administrator meets after pressing "Connect to Pulse" in the Pulse
 * Analytics plugin (step 6 of the setup overhaul). Look A (R207), the words as drawn (R214, R215), one button on a
 * card that cannot connect (R213), the card for a Pulse that takes no connections (R218), a first team for a person
 * who has none (R220), behind the `setup-flow` beta (R197), which the server reads: it answers `not_available` while
 * the beta is off for this person and team. Contract and states: Pulse/docs/plans/08-12-2026-wordpress-connect-build-design.md
 * (sections 2 and 4); the approved words per state: Pulse/docs/plans/08-12-2026-wordpress-connect-round.md (section 4).
 *
 * The assistants' consent card reworded for a site: the site's mark beside Pulse's (its icon or its monogram, never
 * the WordPress logo), the request line naming where the answer goes, the site as a settings row, the outcome as one
 * line with a dot (colour in the dot only), "WordPress gets" and "It cannot", the account, and Cancel and Connect side
 * by side. The SERVER decides what connecting would do; the card draws that answer and sends back the one it showed
 * (`expect`), so an answer that changed since is refused (409) and drawn again, never acted on.
 *
 * It leaves for WordPress only through the address a 200 from the server carries, and only through `leaveFor` (http
 * and https only): the plugin's own admin page, with a one-time code or a reason.
 */

/** The ids authorize parks a request under are 128-bit base32. A value that is plainly not one is never asked about. */
const REQUEST_ID = /^[A-Za-z0-9]{16,64}$/

/** How long the card waits for Pulse's look at a new site (its name, what it runs on) before it shows without it. */
export const LOOK_BUDGET_MS = 3000

const LASTS = 'The connection lasts until you disconnect it in WordPress or in Pulse.'

/** The site as its row shows it. Its name is a stranger's text, drawn as text. */
type Shown = { name: string; line: string | null }

type Busy = null | 'switch' | 'connect' | 'cancel'

type Card =
  | { kind: 'loading' }
  | { kind: 'expired' }
  | { kind: 'paused' }
  | { kind: 'failed' }
  | { kind: 'signed-out'; preview: WordPressPreview }
  | { kind: 'ready'; req: WordPressRequest; site: Shown; eligible: OrganizationMember[]; firstSite: boolean }

/** The outcomes a card ends with "Back to WordPress" on (R213), and the reason the plugin is told. */
const BACK: Partial<Record<WordPressOutcome, WordPressCancelReason>> = {
  pending_deletion: 'pending_deletion',
  limit: 'limit',
  taken: 'taken',
  not_public: 'not_public',
  no_permission: 'no_permission',
}

/** Owner and admin hold `sites.create` and `integrations.manage` (a team's roles, R1); the server re-checks on Connect. */
function mayConnect(m: OrganizationMember): boolean {
  return m.role === 'owner' || m.role === 'admin'
}

function errorCode(err: unknown): string | null {
  const code = err instanceof ApiError ? err.data?.error : undefined
  return typeof code === 'string' ? code : null
}

/**
 * The card an error stands for. 404 `request_expired` is unknown, used or expired (one answer for all three); a 404
 * without it is the router's, which is what every route of the surface answers while its kill switch is engaged.
 * 503 is Pulse not answering for the request, and `not_available` the beta. Anything else may pass: "could not load".
 */
function cardForError(err: unknown): 'expired' | 'paused' | 'failed' {
  if (!(err instanceof ApiError)) return 'failed'
  if (err.status === 404) return errorCode(err) === 'request_expired' ? 'expired' : 'paused'
  if (err.status === 503) return 'paused'
  if (err.status === 403 && errorCode(err) === 'not_available') return 'paused'
  return 'failed'
}

/** The app's own words for a failed call (a network fault, a refusal by number, a server error). */
function failureMessage(err: unknown): string {
  return err instanceof ApiError && err.status !== 403 ? err.message : AUTH_ERROR_MESSAGES.GENERIC
}

/** Resolves with the promise's value, or with null once `ms` have passed. */
function within<T>(work: Promise<T | null>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms)
    work.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      () => {
        clearTimeout(timer)
        resolve(null)
      },
    )
  })
}

/** The look-up's line (the add-site flow's): what the site runs on when Pulse found it, else its address under a name. */
function lineFor(host: string, name: string, platform: string | null): string | null {
  if (platform) return `${host} runs on ${platform}`
  return name !== host ? host : null
}

/** A new site as Pulse's look found it, or null when the look found nothing to show (never a reason to stop). */
function fromLook(host: string, answer: SiteLookup): Shown | null {
  if (answer.add !== 'ok' || answer.look.status !== 'found') return null
  const name = siteNameFor(host, answer.look.name)
  return { name, line: lineFor(host, name, answer.look.platform?.name ?? null) }
}

/** The team's own site, as its list has it. */
function fromSite(host: string, site: Site): Shown {
  const name = site.name.trim() || host
  const platform = site.detected_framework ? (getIntegration(site.detected_framework)?.name ?? null) : null
  return { name, line: lineFor(host, name, platform) }
}

export function WordPressConnect({ value }: { value: string }) {
  // * The two answers authorize sends instead of a request: Pulse is not taking connections, or the request was not one.
  if (value === 'unavailable') return <Paused />
  if (!REQUEST_ID.test(value)) return <Expired />
  return <RequestCard id={value} />
}

function RequestCard({ id }: { id: string }) {
  const auth = useAuth()
  const { user, loading: authLoading, vaultState } = auth
  const [card, setCard] = useState<Card>({ kind: 'loading' })
  const [busy, setBusy] = useState<Busy>(null)
  // * The team picked in the Team row, shown while the session moves to it and the request is read again.
  const [picked, setPicked] = useState<string | null>(null)
  const acting = useRef(false)
  // * Each read is numbered: an answer for a read that a newer one replaced is dropped.
  const run = useRef(0)
  // * What Pulse's look found per address, kept so a read after a team switch or a 409 does not look again.
  const looks = useRef(new Map<string, Shown>())

  const lookFor = useCallback((host: string): Promise<Shown | null> => {
    const kept = looks.current.get(host)
    if (kept) return Promise.resolve(kept)
    const asked = lookupSite(host).then(
      (answer) => {
        const shown = fromLook(host, answer)
        if (shown) looks.current.set(host, shown)
        return shown
      },
      () => null,
    )
    return within(asked, LOOK_BUDGET_MS)
  }, [])

  /** The card for a request, with what its row shows. `eligible`: the teams where the person may connect. */
  const ready = useCallback(
    async (req: WordPressRequest, eligible: OrganizationMember[]): Promise<Card> => {
      if (req.outcome === 'not_available') return { kind: 'paused' }
      const bare: Shown = { name: req.host, line: null }
      if (req.outcome === 'new') {
        const [look, sites] = await Promise.all([lookFor(req.host), listSites().catch(() => null)])
        return { kind: 'ready', req, site: look ?? bare, eligible, firstSite: sites !== null && sites.length === 0 }
      }
      if (req.outcome === 'yours') {
        const sites = await listSites().catch(() => null)
        const site = sites?.find((s) => s.id === req.site_id)
        return { kind: 'ready', req, site: site ? fromSite(req.host, site) : bare, eligible, firstSite: false }
      }
      return { kind: 'ready', req, site: bare, eligible, firstSite: false }
    },
    [lookFor],
  )

  const readSignedOut = useCallback(async () => {
    const mine = ++run.current
    setCard({ kind: 'loading' })
    try {
      const preview = await getWordPressPreview(id)
      if (run.current === mine) setCard({ kind: 'signed-out', preview })
    } catch (err) {
      if (run.current !== mine) return
      logger.error('connect: the WordPress request failed to load signed out', err)
      setCard({ kind: cardForError(err) })
    }
  }, [id])

  /** Read the request for the session's team. `quiet` keeps the card drawn while it reads (a team switch). */
  const read = useCallback(
    async (quiet = false) => {
      const mine = ++run.current
      if (!quiet) setCard({ kind: 'loading' })
      const teams = () => getUserOrganizations().catch(() => null)
      try {
        let [req, orgs] = await Promise.all([getWordPressRequest(id), teams()])
        if (req.outcome === 'no_team') {
          // * R220: somebody signed in with no team gets a first team here, as the assistants' consent does, and is
          // * counted as a sign-up when this made the account's first one, before any site is added.
          const ensured = await ensureDefaultOrganization()
          if (ensured.created) trackSignedUp()
          await switchOrganizationSession(ensured.organization.id, auth.refresh)
          ;[req, orgs] = await Promise.all([getWordPressRequest(id), teams()])
          if (req.outcome === 'no_team') throw new Error('the session has no team after one was made for it')
        }
        const next = await ready(req, (orgs ?? []).filter(mayConnect))
        if (run.current === mine) setCard(next)
      } catch (err) {
        if (run.current !== mine) return
        if (err instanceof ApiError && err.status === 401) {
          void readSignedOut()
          return
        }
        logger.error('connect: the WordPress request failed to load', err)
        setCard({ kind: cardForError(err) })
      }
    },
    [id, ready, readSignedOut, auth.refresh],
  )

  useEffect(() => {
    if (authLoading) return
    if (!user) void readSignedOut()
    else void read()
    // * user?.id, not user: a team switch re-hydrates the user object and must not read the request again by itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, user?.id, id])

  const chooseTeam = async (next: string) => {
    if (card.kind !== 'ready' || !next || next === card.req.team?.id || acting.current || busy) return
    acting.current = true
    setBusy('switch')
    setPicked(next)
    try {
      // * Without leaving the page: the request lives in this address.
      await switchOrganizationSession(next, auth.refresh)
      await read(true)
    } catch (err) {
      logger.error('connect: team switch failed', err)
      toast.error("Couldn't switch to that team. Try again.")
    }
    setPicked(null)
    acting.current = false
    setBusy(null)
  }

  /** What a refused Connect or Back to WordPress leaves on the screen. */
  const refused = async (err: unknown, eligible: OrganizationMember[]) => {
    const changed = outcomeChangedRequest(err)
    if (changed) {
      // * The answer changed since the card was drawn, and nothing was done: draw the new one (S13).
      if (changed.outcome === 'no_team') await read(true)
      else setCard(await ready(changed, eligible))
      return
    }
    if (err instanceof ApiError && err.status === 401) {
      void readSignedOut()
      return
    }
    const kind = cardForError(err)
    if (kind !== 'failed') {
      setCard({ kind })
      return
    }
    // * A refusal of the person's rights: what connecting would do has changed, read it again.
    if (err instanceof ApiError && err.status === 403) {
      await read(true)
      return
    }
    toast.error(failureMessage(err))
  }

  const connect = async () => {
    if (card.kind !== 'ready' || acting.current || busy) return
    const { req, firstSite, eligible } = card
    const timezone = browserTimeZone()
    const approval: WordPressApproval | null =
      req.outcome === 'new'
        ? { expect: 'new', timezone }
        : req.outcome === 'yours' && req.site_id
          ? { expect: 'yours', site_id: req.site_id, timezone }
          : null
    if (!approval) return
    acting.current = true
    setBusy('connect')
    try {
      const { redirect, created } = await approveWordPressRequest(id, approval)
      if (created) {
        // * Counted as a site added at sign-up is (lib/setup/chosen-site.ts addChosenSite): the funnel's event, and the
        // * team's onboarding when this is its first site. Before leaving: a navigation cancels an unfinished write.
        trackWelcomeSiteAdded()
        if (firstSite && req.team) await markOnboardingComplete(req.team.id)
      }
      if (leaveFor(redirect)) return // * the browser is leaving; the buttons stay disabled
      logger.error('connect: the approval answered an address this page does not leave for')
      toast.error(AUTH_ERROR_MESSAGES.GENERIC)
    } catch (err) {
      await refused(err, eligible)
    }
    acting.current = false
    setBusy(null)
  }

  const sendBack = async (reason: WordPressCancelReason) => {
    if (acting.current || busy) return
    const eligible = card.kind === 'ready' ? card.eligible : []
    acting.current = true
    setBusy('cancel')
    try {
      const { redirect } = await cancelWordPressRequest(id, reason)
      if (leaveFor(redirect)) return
      logger.error('connect: the way back answered an address this page does not leave for')
      toast.error(AUTH_ERROR_MESSAGES.GENERIC)
    } catch (err) {
      await refused(err, eligible)
    }
    acting.current = false
    setBusy(null)
  }

  const signUp = (host: string) => {
    rememberReturnTarget(`/connect?wordpress=${encodeURIComponent(id)}`)
    // * The sign-up page opens with the address looked up, and the callback adds the site to the new team.
    void initiateSignupFlow('/auth/callback', { site: host, from: 'wordpress' })
  }

  const signIn = () => {
    rememberReturnTarget(`/connect?wordpress=${encodeURIComponent(id)}`)
    void initiateOAuthFlow()
  }

  // * The account line names who is signed in (S4): the card waits until the vault has answered whether it can.
  if (card.kind === 'loading' || authLoading || (card.kind === 'ready' && vaultState === 'unknown')) return <ConnectLoading />
  if (card.kind === 'expired') return <Expired />
  if (card.kind === 'paused') return <Paused />
  if (card.kind === 'failed') return <Failed onRetry={() => void (user ? read() : readSignedOut())} />

  if (card.kind === 'signed-out') {
    const { preview } = card
    if (!preview.public) {
      return (
        <Decision
          host={preview.host}
          returnHost={preview.return_host}
          outcome="not_public"
          teamName={null}
          site={{ name: preview.host, line: null }}
          limit={null}
          account={null}
          teamRow={null}
          busy={busy}
          onConnect={connect}
          onSendBack={sendBack}
        />
      )
    }
    return (
      <ConnectFrame mark={<PairMark host={preview.host} name={preview.host} publicHost />}>
        <div className="break-words">
          <EmptyRow
            title={`Connect ${preview.host} to Pulse`}
            caption="You need a Pulse account to connect this WordPress site. Create one or sign in, and Pulse brings you back here to approve."
            action={
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => signUp(preview.host)}>
                  Create an account
                </Button>
                <Button variant="outline" size="sm" onClick={signIn}>
                  Sign in
                </Button>
              </div>
            }
          />
        </div>
      </ConnectFrame>
    )
  }

  const { req, site, eligible } = card
  const teamName = req.team ? req.team.name || 'Untitled team' : null
  const account = vaultState === 'open' && user?.email ? `You are signed in as ${user.email}.` : teamName ? `You are signed in to ${teamName}.` : null
  // * The Team row (D5): when the person may connect in a team other than this one, they may move to it here.
  const sessionTeam = req.team?.id ?? null
  const showTeam =
    req.outcome !== 'not_public' && (eligible.length > 1 || (eligible.length === 1 && eligible[0].organization_id !== sessionTeam))
  const chosen = picked ?? sessionTeam
  const teamRow = showTeam ? (
    <div className="border-t border-border px-5 py-4">
      <label htmlFor="connect-wordpress-team" className="block text-sm font-medium text-foreground">
        Team
      </label>
      <div className="mt-1.5">
        <Select
          id="connect-wordpress-team"
          aria-label="Team"
          className="w-full"
          value={chosen && eligible.some((m) => m.organization_id === chosen) ? chosen : ''}
          placeholder="Choose a team"
          options={eligible.map((m) => ({ value: m.organization_id, label: m.organization_name || 'Untitled team' }))}
          onChange={(v) => void chooseTeam(v)}
        />
      </div>
    </div>
  ) : null

  return (
    <Decision
      host={req.host}
      returnHost={req.return_host}
      outcome={req.outcome}
      teamName={teamName}
      site={site}
      limit={req.limit}
      account={account}
      teamRow={teamRow}
      busy={busy}
      onConnect={connect}
      onSendBack={sendBack}
    />
  )
}

/** The site's mark: its icon when the address is public and Pulse can read one, else its monogram. */
function SiteMark({ host, name, size, publicHost }: { host: string; name: string; size: 32 | 36; publicHost: boolean }) {
  if (!publicHost) return <AppMark name={name} brand={null} size={size} />
  return <SiteFavicon domain={host} name={name} size={size} className="shrink-0" />
}

function PairMark({ host, name, publicHost }: { host: string; name: string; publicHost: boolean }) {
  return (
    <>
      <SiteMark host={host} name={name} size={36} publicHost={publicHost} />
      <ArrowsLeftRight aria-hidden className="h-4 w-4 text-muted-foreground" />
      <PulseMark />
    </>
  )
}

/** The outcome as one line with a dot: green when the site can connect, amber when it cannot. */
function Outcome({ tone, lead, line, action }: { tone: 'ok' | 'stop'; lead: string; line?: string | null; action?: ReactNode }) {
  return (
    <div className="border-t border-border px-5 py-4" data-wp-outcome={tone}>
      <div className="flex items-start gap-2">
        <span aria-hidden className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${tone === 'ok' ? 'bg-pos' : 'bg-amber-400'}`} />
        <div className="min-w-0">
          <p className="text-sm text-foreground">{lead}</p>
          {line && <p className="mt-1 text-sm text-muted-foreground">{line}</p>}
          {action && <div className="mt-3">{action}</div>}
        </div>
      </div>
    </div>
  )
}

/** "See the plans", where the add-site flow sends a team at its plan's limit. */
function PlansButton() {
  const canBilling = useCan('billing.view')
  return (
    <Button asChild variant="outline" size="sm">
      <AppLink href={canBilling ? '/settings/organization/billing' : '/pricing'}>See the plans</AppLink>
    </Button>
  )
}

function OutcomeFor({ outcome, host, teamName, limit }: { outcome: WordPressOutcome; host: string; teamName: string | null; limit: WordPressRequest['limit'] }) {
  switch (outcome) {
    case 'new':
      return <Outcome tone="ok" lead={`Pulse adds ${host} to ${teamName} as a new site.`} />
    case 'yours':
      return <Outcome tone="ok" lead={`${host} is already one of your sites.`} line="The plugin connects to it, and its numbers stay as they are." />
    case 'pending_deletion':
      return (
        <Outcome
          tone="stop"
          lead={`${host} is in your bin.`}
          line="You deleted it recently. Restore it from your sites, then connect again from WordPress."
          action={
            <Button asChild variant="outline" size="sm">
              <AppLink href="/">Open your sites</AppLink>
            </Button>
          }
        />
      )
    case 'limit': {
      const { lead, more } = limitLines(limit ?? { sites: 0, agreed: false }, AGREED_LIMIT_NOTICE)
      return <Outcome tone="stop" lead={lead} line={more} action={limit && !limit.agreed && hasFeature('billing') ? <PlansButton /> : null} />
    }
    case 'taken':
      return <Outcome tone="stop" lead={`${host} is already on Pulse in another team.`} line="Ask an admin of that team for a seat, then connect again from WordPress." />
    case 'not_public':
      return (
        <Outcome
          tone="stop"
          lead={`Pulse cannot count ${host}.`}
          line="Visitors cannot reach this address, so there is nothing to count yet. Connect the site again once it is live at its public address."
          action={
            <Button asChild variant="outline" size="sm">
              <a href={docsUrl('wordpress-plugin')} target="_blank" rel="noopener noreferrer">
                Set it up by hand
              </a>
            </Button>
          }
        />
      )
    case 'no_permission':
      // * The assistants' card's own device for a person without the role: the row with the shield.
      return (
        <EmptyRow
          className="border-t border-border"
          icon={<ShieldWarning />}
          title={`You cannot connect sites to ${teamName}`}
          caption={`Connecting a site needs the Owner or Admin role. Ask an owner or admin of ${teamName} to connect ${host}.`}
        />
      )
    default:
      return null
  }
}

/** The card with a decision on it: the request, the site, what connecting would do, and the way out of it. */
function Decision({
  host,
  returnHost,
  outcome,
  teamName,
  site,
  limit,
  account,
  teamRow,
  busy,
  onConnect,
  onSendBack,
}: {
  host: string
  returnHost: string
  outcome: WordPressOutcome
  teamName: string | null
  site: Shown
  limit: WordPressRequest['limit']
  /** "You are signed in as …", or null for nobody signed in. */
  account: string | null
  teamRow: ReactNode
  busy: Busy
  onConnect: () => void
  onSendBack: (reason: WordPressCancelReason) => void
}) {
  const publicHost = outcome !== 'not_public'
  const ok = outcome === 'new' || outcome === 'yours'
  const back = BACK[outcome]
  return (
    <ConnectFrame mark={<PairMark host={host} name={site.name} publicHost={publicHost} />}>
      {/* * A host can be 253 characters with no space in it: long words break rather than push the card wider. */}
      <div className="break-words">
        <div className="space-y-2 px-5 pb-4 pt-5">
          <h1 className="text-lg tracking-tight text-foreground">
            Connect <span className="font-semibold">{host}</span> to Pulse
          </h1>
          <p className="text-sm text-muted-foreground">
            This request comes from the WordPress plugin on {returnHost}, and your answer sends you back there.
          </p>
        </div>

        {teamRow}

        <PanelRows className="border-t border-border">
          <PanelRow leading={<SiteMark host={host} name={site.name} size={32} publicHost={publicHost} />} label={site.name} caption={site.line} />
        </PanelRows>

        <OutcomeFor outcome={outcome} host={host} teamName={teamName} limit={limit} />

        {ok && (
          <div className="space-y-3 border-t border-border px-5 py-4">
            <div>
              <p className="text-xs text-muted-foreground">WordPress gets</p>
              <p className="mt-0.5 text-sm text-foreground">This site&apos;s key for the Pulse script, and a way to see whether visits arrive.</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">It cannot</p>
              <p className="mt-0.5 text-sm text-foreground">Read your visitor numbers or change anything in Pulse.</p>
            </div>
          </div>
        )}

        <div className="border-t border-border px-5 py-4">
          {account && <p className="text-xs text-muted-foreground">{ok ? `${account} ${LASTS}` : account}</p>}
          {ok ? (
            <div className={account ? 'mt-3 grid grid-cols-2 gap-2' : 'grid grid-cols-2 gap-2'}>
              <Button variant="outline" className="w-full" onClick={() => onSendBack('cancelled')} disabled={busy !== null} isLoading={busy === 'cancel'}>
                Cancel
              </Button>
              <Button className="w-full" onClick={onConnect} disabled={busy !== null} isLoading={busy === 'connect'}>
                Connect
              </Button>
            </div>
          ) : back ? (
            <div className={account ? 'mt-3' : undefined}>
              <Button variant="outline" className="w-full" onClick={() => onSendBack(back)} disabled={busy !== null} isLoading={busy === 'cancel'}>
                Back to WordPress
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </ConnectFrame>
  )
}

function Expired() {
  const router = useRouter()
  return (
    <ConnectFrame mark={<PulseMark />}>
      <EmptyRow
        icon={<ClockCountdown />}
        title="This connection request has expired"
        caption="A request works once, for 30 minutes. Go back to your WordPress admin and press Connect to Pulse again."
        action={
          <Button variant="outline" size="sm" onClick={() => router.push('/')}>
            Go to Pulse
          </Button>
        }
      />
    </ConnectFrame>
  )
}

/** R218: the expired card's frame, when Pulse is not taking connections (its switch, a store that does not answer, the beta). */
function Paused() {
  const router = useRouter()
  return (
    <ConnectFrame mark={<PulseMark />}>
      <EmptyRow
        icon={<ClockCountdown />}
        title="Pulse is not taking new connections right now"
        caption="Go back to your WordPress admin and try again later."
        action={
          <Button variant="outline" size="sm" onClick={() => router.push('/')}>
            Go to Pulse
          </Button>
        }
      />
    </ConnectFrame>
  )
}

/** The page's own card for a read that failed in a way that may pass. */
function Failed({ onRetry }: { onRetry: () => void }) {
  return (
    <ConnectFrame mark={<PulseMark />}>
      <EmptyRow
        icon={<Warning />}
        title="Couldn't load this connection request"
        caption="This is usually temporary. Try again in a moment; the request stays open for a few minutes."
        action={
          <Button variant="outline" size="sm" onClick={onRetry}>
            Try again
          </Button>
        }
      />
    </ConnectFrame>
  )
}
