'use client'

// Joining a team by invitation (R133, J1 "The sheet"; words R140; the round "Plan, done, invitations"): the sign-in's
// sheet holding the invite, the team's square and name, the role in words, who is signed in, one orange "Join {team}"
// and a quiet line that the team's owner and admins are told. Already a member, a link that no longer works, a link not
// found, a look-up that failed, a failed join and the moment after joining are the same sheet. Below `lg` the glass gives
// way to the page, as the sign-in's does. The lab's drawing: Pulse/docs/data/02-12-2026-onboarding-flow-lab/lab/pdi.tsx
// (PageJ1). Behind the setup flow's beta (R137, app/join/[code]/page.tsx): a signed-out person, and a person new to
// Pulse, keep today's page until the release, but the sheet draws them too.
//
// The faults of today's page it fixes (the round's section 7): a server error, the look-up's limit and a network
// failure no longer read as "not found"; a failed join keeps the invite and its button and says so; after joining, the
// joined team's sites, the team switch tried again before the page leaves; "already a member" from the person's teams
// before any press; signing in never leaves the button dead; "Not you?" signs out and comes back to the link.
import { useRef, useState, type ReactNode } from 'react'
import useSWR from 'swr'
import { Button } from '@ciphera-net/facet'
import { LinkBreak, WifiSlash } from '@phosphor-icons/react'
import type { ApiError } from '@/lib/api/client'
import { getInviteLinkPreview, goneReason, type InviteGoneReason, type InvitePreview } from '@/lib/api/invite-links'
import { getMe } from '@/lib/api/me'
import { initiateOAuthFlow, initiateSignupFlow } from '@/lib/api/oauth'
import { acceptInviteLink } from '@/lib/api/organization'
import { useAuth } from '@/lib/auth/context'
import { rememberReturnTarget } from '@/lib/auth/return-target'
import { activateTeam } from '@/lib/auth/switchOrganization'
import { ME_KEY } from '@/lib/features'
import { AUTHED_HOME } from '@/lib/routes'
import { logger } from '@/lib/utils/logger'
import { GONE_WORDS, ROLE_WORDS, inviteRole, joinRefusal, switchIntoTeam, type InviteRole } from './join'
import { QUIET, SHEET_PANE, SheetHead, SheetPage, StatusWords, WaitBar } from './sheet'
import { TeamMark } from './TeamMark'

/** Every state of the sheet. `email` is who is signed in, when the session names one. */
export type JoinView =
  | { kind: 'invite'; team: string; role: InviteRole; email: string | null }
  | { kind: 'joining'; team: string; role: InviteRole; email: string | null }
  | { kind: 'refused'; team: string; role: InviteRole; email: string | null }
  | { kind: 'signedout'; team: string; role: InviteRole }
  /**
   * After joining, the switch into the team: `auto` while it runs on its own (the sheet then leaves for the team's
   * sites), `stuck` when it failed after its tries (a way to try again), `again` while that try runs.
   */
  | { kind: 'joined'; team: string; switching: 'auto' | 'stuck' | 'again' }
  | { kind: 'member'; team: string; opening: boolean; stuck: boolean }
  | { kind: 'gone'; reason: InviteGoneReason }
  | { kind: 'missing' }
  | { kind: 'failed'; checking: boolean }

const PRIMARY = 'h-12 w-full rounded-none text-[15px] font-semibold'
const STUCK = "Pulse couldn't switch you to the team. Try again in a moment."

/** The team's square as the team menu draws it, one size up for a sheet. */
function Mark({ team }: { team: string }) {
  return <TeamMark name={team} size="h-14 w-14 text-xl" />
}

/** A neutral mark for a link that cannot be shown: a hairline square, the icon in the ink's grey (no tinted panel). */
function LinkMark({ icon }: { icon: ReactNode }) {
  return (
    <span aria-hidden className="flex h-14 w-14 items-center justify-center border border-white/[0.1] bg-white/[0.04] text-neutral-400 [&_svg]:h-6 [&_svg]:w-6" data-link-mark="">
      {icon}
    </span>
  )
}

/**
 * "{verb} {team}" on a button, the team's name cut with an ellipsis when long (the title above holds it whole). The space
 * between the two is a text node as well as the gap, so the button's name reads "Join Acme", never "JoinAcme".
 */
function VerbTeam({ verb, team }: { verb: string; team: string }) {
  return (
    <span className="flex min-w-0 max-w-full items-center justify-center gap-1">
      <span className="shrink-0">{verb}</span>{' '}
      <span className="min-w-0 truncate" data-bounded="">
        {team}
      </span>
    </span>
  )
}

/** The invite's role and who is signed in, in a pane. */
function InviteFacts({ role, email, onNotYou }: { role: InviteRole; email: string | null | undefined; onNotYou?: () => void }) {
  return (
    <div className={`px-4 py-4 text-left ${SHEET_PANE}`} data-invite-facts="">
      <p className="text-sm text-neutral-500">Your role</p>
      <p className="mt-0.5 text-[15px] font-medium text-white" data-join-role={role}>
        {role === 'admin' ? 'Admin' : 'Member'}
      </p>
      <p className="mt-1 text-sm text-neutral-400">{ROLE_WORDS[role]}</p>
      {email && (
        <p className="mt-4 border-t border-white/[0.08] pt-3 text-sm text-neutral-400" data-signed-in="">
          Signed in as <span className="break-all text-white">{email}</span>.{' '}
          <button type="button" onClick={onNotYou} className="text-neutral-300 underline underline-offset-4 hover:text-white" data-not-you="">
            Not you?
          </button>
        </p>
      )}
    </div>
  )
}

/** The way back for a link that cannot be used. */
function GoToPulse({ home }: { home: string }) {
  return (
    <div className="mt-7">
      <p className="text-center">
        <a href={home} className={QUIET} data-join-home="">
          Go to Pulse
        </a>
      </p>
    </div>
  )
}

/** "Open {team}", busy while the switch runs, and what happened when it could not be made. */
function OpenTeam({ team, opening, stuck, onOpen }: { team: string; opening: boolean; stuck: boolean; onOpen?: () => void }) {
  return (
    <>
      <Button onClick={onOpen} isLoading={opening} disabled={opening} className={`mt-7 ${PRIMARY}`} data-join-next="open">
        <VerbTeam verb="Open" team={team} />
      </Button>
      {stuck && (
        <p role="alert" className="mt-2.5 text-center text-sm text-red-400" data-join-stuck="">
          {STUCK}
        </p>
      )}
    </>
  )
}

export interface JoinSheetActions {
  onJoin?: () => void
  onSignIn?: () => void
  onSignUp?: () => void
  onNotYou?: () => void
  onOpen?: () => void
  onCheckAgain?: () => void
}

function JoinBody({ view, home, actions }: { view: JoinView; home: string; actions: JoinSheetActions }) {
  if (view.kind === 'gone' || view.kind === 'missing') {
    return (
      <>
        <SheetHead
          mark={<LinkMark icon={<LinkBreak />} />}
          title={view.kind === 'gone' ? GONE_WORDS[view.reason] : 'Link not found'}
          line={view.kind === 'gone' ? 'Ask the person who sent it for a new link.' : 'This invite link does not exist or has been removed.'}
        />
        <GoToPulse home={home} />
      </>
    )
  }
  if (view.kind === 'failed') {
    return (
      <>
        <SheetHead mark={<LinkMark icon={<WifiSlash />} />} title="Pulse couldn't check this invite" line="The link may still work. Check your connection, then try again." />
        <Button onClick={actions.onCheckAgain} isLoading={view.checking} disabled={view.checking} className={`mt-7 ${PRIMARY}`} data-join-next="check">
          Try again
        </Button>
      </>
    )
  }
  if (view.kind === 'member') {
    return (
      <>
        <SheetHead mark={<Mark team={view.team} />} title={`You're already in ${view.team}`} line="You joined this team before. Its sites are on the dashboard." />
        <OpenTeam team={view.team} opening={view.opening} stuck={view.stuck} onOpen={actions.onOpen} />
      </>
    )
  }
  if (view.kind === 'joined') {
    return (
      <>
        <SheetHead
          mark={<Mark team={view.team} />}
          eyebrow={<StatusWords tone="good" words="Joined" />}
          title={`You're in ${view.team}`}
          line={view.switching === 'auto' ? "Pulse is opening the team's sites." : undefined}
        />
        {view.switching !== 'auto' ? (
          <OpenTeam team={view.team} opening={view.switching === 'again'} stuck={view.switching === 'stuck'} onOpen={actions.onOpen} />
        ) : (
          <div className="mt-7">
            <WaitBar />
          </div>
        )}
      </>
    )
  }
  const signedOut = view.kind === 'signedout'
  const busy = view.kind === 'joining'
  return (
    <>
      <SheetHead mark={<Mark team={view.team} />} title={`Join ${view.team}`} line={`You've been invited to the team as ${view.role === 'admin' ? 'an admin' : 'a member'}.`} />
      <div className="mt-7">
        <InviteFacts role={view.role} email={signedOut ? null : view.email} onNotYou={actions.onNotYou} />
      </div>
      <div className="mt-6">
        {signedOut ? (
          <>
            <Button onClick={actions.onSignIn} className={PRIMARY} data-join-button="signin">
              Sign in to join
            </Button>
            <p className="mt-2.5 text-center text-xs text-neutral-500" data-join-note="">
              You come back to this invite after signing in.
            </p>
            <div className="mt-4">
              <p className="text-center">
                <button type="button" onClick={actions.onSignUp} className={QUIET} data-join-signup="">
                  New to Pulse? Create an account
                </button>
              </p>
            </div>
          </>
        ) : (
          <>
            <Button onClick={actions.onJoin} isLoading={busy} disabled={busy} className={PRIMARY} data-join-button="join">
              {busy ? 'Joining' : <VerbTeam verb="Join" team={view.team} />}
            </Button>
            {view.kind === 'refused' ? (
              <p role="alert" className="mt-2.5 text-center text-sm text-red-400" data-join-refused="">
                Pulse couldn&apos;t add you to the team. Try again in a moment.
              </p>
            ) : (
              <p className="mt-2.5 text-center text-xs text-neutral-500" data-join-note="">
                Pulse tells the team&apos;s owner and admins when you join.
              </p>
            )}
          </>
        )}
      </div>
    </>
  )
}

/** The sheet in one state, its presses handed in. `home` is where "Go to Pulse" leads. */
export function JoinSheet({ view, home = '/', ...actions }: { view: JoinView; home?: string } & JoinSheetActions) {
  return (
    <SheetPage kind="signin" width={512} data="join">
      <div aria-live="polite" data-join-view={view.kind}>
        <JoinBody view={view} home={home} actions={actions} />
      </div>
    </SheetPage>
  )
}

/** What the person has done on the page, beside what the look-up and /me say. */
type Step =
  | { kind: 'idle' }
  | { kind: 'joining' }
  | { kind: 'refused' }
  | { kind: 'joined'; switching: 'auto' | 'stuck' | 'again' }
  | { kind: 'member'; opening: boolean; stuck: boolean }
  | { kind: 'gone'; reason: InviteGoneReason }
  | { kind: 'missing' }

/**
 * Pure: the sheet's state from the look-up (undefined while it runs), who is signed in, whether /me lists the team
 * (null while /me is not known: still read, or failed), and what the person did. Null while there is nothing to show.
 */
export function joinView({
  preview,
  checking,
  signedIn,
  email,
  inTeam,
  meSettled,
  step,
}: {
  preview: InvitePreview | undefined
  checking: boolean
  signedIn: boolean
  email: string | null
  inTeam: boolean | null
  meSettled: boolean
  step: Step
}): JoinView | null {
  if (!preview) return null
  if (preview.kind === 'failed') return { kind: 'failed', checking }
  if (preview.kind === 'missing') return { kind: 'missing' }
  if (preview.kind === 'gone') return { kind: 'gone', reason: preview.reason }
  const team = preview.info.organization_name
  const role = inviteRole(preview.info.role)
  if (step.kind === 'gone') return { kind: 'gone', reason: step.reason }
  if (step.kind === 'missing') return { kind: 'missing' }
  if (step.kind === 'joined') return { kind: 'joined', team, switching: step.switching }
  if (!signedIn) return { kind: 'signedout', team, role }
  if (step.kind === 'member') return { kind: 'member', team, opening: step.opening, stuck: step.stuck }
  // "Already a member" before any press, from the person's own teams (finding 6); a /me that failed leaves it to the
  // join's own answer (409). While /me is still read the sheet waits, so it never shows a button that goes away.
  if (inTeam === null && !meSettled) return null
  if (inTeam) return { kind: 'member', team, opening: false, stuck: false }
  if (step.kind === 'joining') return { kind: 'joining', team, role, email }
  if (step.kind === 'refused') return { kind: 'refused', team, role, email }
  return { kind: 'invite', team, role, email }
}

/**
 * The page's sheet for the invite `code`, with its look-up, the person's teams and its presses. `waiting` is drawn
 * until there is something to show (the page's own loading screen).
 */
export function JoinSheetPage({ code, waiting = null }: { code: string; waiting?: ReactNode }) {
  const { user, logout } = useAuth()
  const back = `/join/${code}`
  const look = useSWR(['invite-link-preview', code], () => getInviteLinkPreview(code), {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    revalidateIfStale: false,
    shouldRetryOnError: false,
  })
  const me = useSWR(user ? ME_KEY : null, () => getMe(), { revalidateOnFocus: false, dedupingInterval: 300_000 })
  const [step, setStep] = useState<Step>({ kind: 'idle' })
  // One press at a time: the join, and the switch into the team.
  const busy = useRef(false)

  const preview = look.data
  const info = preview?.kind === 'ok' ? preview.info : null
  const inTeam = me.data && info ? me.data.teams.some((t) => t.id === info.organization_id) : null
  const view = joinView({
    preview,
    checking: look.isValidating,
    signedIn: !!user,
    email: user?.email || null,
    inTeam,
    meSettled: !user || !!me.error,
    step,
  })
  if (!view) return <>{waiting}</>

  /** Switch into the team, tried again when it fails, then open its sites; when it cannot be made, say so. */
  const openTeam = async (teamId: string, after: 'joined' | 'member') => {
    const ok =
      user?.org_id === teamId ||
      (await switchIntoTeam(activateTeam, teamId, { onFail: (e) => logger.error('Could not switch into the joined team', e) }))
    if (ok) {
      window.location.href = AUTHED_HOME
      return
    }
    busy.current = false
    setStep(after === 'joined' ? { kind: 'joined', switching: 'stuck' } : { kind: 'member', opening: false, stuck: true })
  }

  const signIn = () => {
    rememberReturnTarget(back)
    void initiateOAuthFlow()
  }

  const join = async () => {
    if (busy.current || !info) return
    busy.current = true
    setStep({ kind: 'joining' })
    let joinedTeam: string
    try {
      const result = await acceptInviteLink(code)
      joinedTeam = result.organization_id || info.organization_id
    } catch (err) {
      busy.current = false
      const e = err as Partial<ApiError> | null
      const refusal = joinRefusal(e?.status, e?.data, goneReason)
      if (refusal.kind === 'signin') {
        // The session ended meanwhile: sign in and come back to the invite, as a signed-out press does.
        setStep({ kind: 'idle' })
        signIn()
      } else if (refusal.kind === 'member') setStep({ kind: 'member', opening: false, stuck: false })
      else setStep(refusal)
      return
    }
    setStep({ kind: 'joined', switching: 'auto' })
    await openTeam(joinedTeam, 'joined')
  }

  // "Open {team}": the member's way in, and the way to try the switch again after joining.
  const open = async () => {
    if (busy.current || !info) return
    busy.current = true
    const after = step.kind === 'joined' ? 'joined' : 'member'
    setStep(after === 'joined' ? { kind: 'joined', switching: 'again' } : { kind: 'member', opening: true, stuck: false })
    await openTeam(info.organization_id, after)
  }

  return (
    <JoinSheet
      view={view}
      home={user ? AUTHED_HOME : '/'}
      onJoin={join}
      onSignIn={signIn}
      onSignUp={() => {
        rememberReturnTarget(back)
        void initiateSignupFlow(undefined, { invite: code, from: 'invite' })
      }}
      // "Not you?": sign out, and the sign-in that follows comes back to this invite (the return target outlives the
      // sign-out, as the session takeover's does).
      onNotYou={() => {
        rememberReturnTarget(back)
        logout()
      }}
      onOpen={open}
      onCheckAgain={() => void look.mutate()}
    />
  )
}
