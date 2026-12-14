'use client'

import { useState, useEffect, Suspense } from 'react'
import { useParams } from 'next/navigation'
import { Spinner } from '@ciphera-net/facet'
import { API_URL } from '@/lib/api/client'
import { useAuth } from '@/lib/auth/context'
import type { InviteLinkInfo } from '@/lib/api/organization'
import { initiateOAuthFlow, initiateSignupFlow } from '@/lib/api/oauth'
import { rememberReturnTarget } from '@/lib/auth/return-target'
import { JoinSheetPage } from '@/components/setup-flow/JoinSheet'

type PageState =
  | { type: 'loading' }
  | { type: 'valid'; info: InviteLinkInfo }
  | { type: 'expired'; reason: string }
  | { type: 'not_found' }

/** Fetches public invite link details by code (unauthenticated). */
async function getPublicInviteLink(code: string): Promise<InviteLinkInfo> {
  const res = await fetch(`${API_URL}/api/v1/invite-links/${code}`)
  if (res.status === 410) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.reason || 'expired')
  }
  if (!res.ok) throw new Error('NOT_FOUND')
  return res.json()
}

function roleLabel(role: string): string {
  return role.charAt(0).toUpperCase() + role.slice(1).toLowerCase()
}

/** The loading screen: the gate's, the plain page's and the sheet's while there is nothing to show yet. */
function JoinLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-neutral-950">
      <div className="flex flex-col items-center gap-3">
        <Spinner className="w-6 h-6 text-neutral-500" />
        <p className="text-sm text-neutral-500">Pulse is checking this invite link</p>
      </div>
    </div>
  )
}

/**
 * Whether this person gets the invitation sheet (R133, J1; R137): a signed-in person. A signed-out person keeps the
 * plain page, which signs them in or up first. Null while the session is not known.
 */
function useJoinSheet(): boolean | null {
  const { user, loading } = useAuth()
  if (loading) return null
  return !!user
}

function JoinGate() {
  const params = useParams<{ code: string }>()
  const sheet = useJoinSheet()
  if (sheet === null) return <JoinLoading />
  if (sheet && params.code) return <JoinSheetPage code={params.code} waiting={<JoinLoading />} />
  return <SignedOutJoinContent />
}

/** The plain page, for a signed-out person: it signs them in, or up, and brings them back here. */
function SignedOutJoinContent() {
  const params = useParams<{ code: string }>()
  const code = params.code

  // An address with no code is a link not found; one with a code is looked up.
  const [pageState, setPageState] = useState<PageState>(code ? { type: 'loading' } : { type: 'not_found' })

  useEffect(() => {
    if (!code) return

    getPublicInviteLink(code)
      .then((info) => setPageState({ type: 'valid', info }))
      .catch((err) => {
        const msg = err instanceof Error ? err.message : 'NOT_FOUND'
        if (msg === 'NOT_FOUND') {
          setPageState({ type: 'not_found' })
        } else {
          setPageState({ type: 'expired', reason: msg })
        }
      })
  }, [code])

  // Signing in leaves the page and sets no guard: a guard set here outlived the press, so the button did nothing
  // after Back from the sign-in (the round "Plan, done, invitations", finding 7).
  const handleJoin = () => {
    if (pageState.type !== 'valid') return
    rememberReturnTarget(`/join/${code}`)
    initiateOAuthFlow()
  }

  const handleSignup = () => {
    if (!code) return
    rememberReturnTarget(`/join/${code}`)
    initiateSignupFlow(undefined, { from: 'invite' })
  }

  // ── Loading ─────────────────────────────────────────────────────────────────

  if (pageState.type === 'loading') {
    return <JoinLoading />
  }

  // ── Not found ────────────────────────────────────────────────────────────────

  if (pageState.type === 'not_found') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-neutral-950 p-4">
        <div className="w-full max-w-sm rounded-none border border-neutral-800 bg-neutral-900 p-8 space-y-5">
          <div className="flex items-center justify-center w-12 h-12 rounded-none border bg-red-950 border-red-900 mx-auto">
            <svg className="w-5 h-5 text-red-400" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </div>
          <div className="text-center space-y-1">
            <h1 className="text-base font-semibold text-white">Link not found</h1>
            <p className="text-sm text-neutral-400">This invite link does not exist or has been removed.</p>
          </div>
          <a
            href="/"
            className="block w-full rounded-none bg-neutral-800 px-4 py-2.5 text-center text-sm font-medium text-white hover:bg-neutral-700 transition-colors"
          >
            Go to Pulse
          </a>
        </div>
      </div>
    )
  }

  // ── Expired / revoked / exhausted ────────────────────────────────────────────

  if (pageState.type === 'expired') {
    const { reason } = pageState
    const reasonMap: Record<string, string> = {
      expired: 'This invite link has expired.',
      revoked: 'This invite link has been revoked by an admin.',
      exhausted: 'This invite link has reached its maximum number of uses.',
    }
    const message = reasonMap[reason] ?? reason
    return (
      <div className="flex min-h-screen items-center justify-center bg-neutral-950 p-4">
        <div className="w-full max-w-sm rounded-none border border-neutral-800 bg-neutral-900 p-8 space-y-5">
          <div className="flex items-center justify-center w-12 h-12 rounded-none border bg-amber-950 border-amber-900 mx-auto">
            <svg className="w-5 h-5 text-amber-400" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
            </svg>
          </div>
          <div className="text-center space-y-1">
            <h1 className="text-base font-semibold text-white">Invite link unavailable</h1>
            <p className="text-sm text-neutral-400">{message}</p>
          </div>
          <a
            href="/"
            className="block w-full rounded-none bg-neutral-800 px-4 py-2.5 text-center text-sm font-medium text-white hover:bg-neutral-700 transition-colors"
          >
            Go to Pulse
          </a>
        </div>
      </div>
    )
  }

  // ── Valid ─────────────────────────────────────────────────────────────────────

  const { info } = pageState

  return (
    <div className="flex min-h-screen items-center justify-center bg-neutral-950 p-4">
      <div className="w-full max-w-sm rounded-none border border-neutral-800 bg-neutral-900 p-8 space-y-6">
        <div className="space-y-1">
          <h1 className="text-base font-semibold text-white">You&apos;ve been invited</h1>
          <p className="text-sm text-neutral-400">
            Join <span className="text-white font-medium">{info.organization_name}</span> on Pulse.
          </p>
        </div>

        <div className="rounded-none border border-neutral-800 bg-neutral-800/40 p-4 space-y-3">
          <div>
            <div className="text-xs text-neutral-500 mb-0.5">Team</div>
            <div className="text-sm font-medium text-white">{info.organization_name}</div>
          </div>
          <div>
            <div className="text-xs text-neutral-500 mb-1">Role</div>
            <span className="inline-flex items-center rounded-none bg-brand-orange/10 text-brand-ink px-2.5 py-0.5 text-xs font-medium">
              {roleLabel(info.role)}
            </span>
          </div>
        </div>

        <div className="space-y-3">
          <button
            onClick={handleJoin}
            className="w-full rounded-none bg-brand-orange px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-orange/90 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
          >
            Sign in to join
          </button>

          <div className="text-center space-y-1">
            <p className="text-xs text-neutral-500">
              You&apos;ll be redirected to sign in, then brought back here automatically.
            </p>
            <button
              onClick={handleSignup}
              className="text-xs text-neutral-400 hover:text-white transition-colors underline underline-offset-2"
            >
              Don&apos;t have an account? Sign up
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function JoinPage() {
  return (
    <Suspense fallback={
      <div className="flex min-h-screen items-center justify-center bg-neutral-950">
        <Spinner className="w-6 h-6 text-neutral-500" />
      </div>
    }>
      <JoinGate />
    </Suspense>
  )
}
