'use client'

/**
 * The Community Edition's own account sheets (Community Edition plan §18, blocks 2 A, 3 and 5, approved as drawn on
 * 07-12-2026), on the sign-in sheet's real parts (the frame, the title, the quiet link, the waiting bar, the fields and
 * Facet's button):
 *
 * - `/forgot-password`: the email, then "Check your email"; on a server that cannot send email, "Ask the server's
 *   admin" (block 2 A: the server answers `email_not_connected`, so the page needs to ask nothing first).
 * - `/reset-password?token=…`: the new password, then "Your password is changed"; "This link has expired" for a link
 *   that is used or too old. Saving it ends every session.
 * - `/settings/account/email/confirm?token=…`: the change, then "Your email is changed". It works without a session:
 *   the link is the proof.
 */

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { At, Eye, EyeSlash, Lock } from '@phosphor-icons/react'
import { Button } from '@ciphera-net/facet'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ce/ui/input-group'
import PasswordStrengthBar from '@/components/ce/ui/password-strength-bar'
import { Waiting } from '@/components/ce/signup/waiting'
import { confirmEmailChange, requestPasswordReset, resetPassword } from '@/lib/ce/account-client'
import { QuietLink, SheetError, SheetFrame, SheetTitle } from './sheet'

const BUTTON = 'h-12 w-full rounded-none text-[15px] font-semibold'

export function ForgotSheet() {
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'form' | 'sending' | 'sent' | 'noemail'>('form')
  const [error, setError] = useState<string | null>(null)

  const send = async (e: FormEvent) => {
    e.preventDefault()
    if (state === 'sending') return
    setError(null)
    setState('sending')
    const answer = await requestPasswordReset(email.trim())
    if (answer.ok) {
      setState('sent')
    } else if (answer.error.code === 'email_not_connected') {
      setState('noemail')
    } else {
      setError(answer.error.message)
      setState('form')
    }
  }

  if (state === 'sent') {
    return (
      <SheetFrame screen="forgot-sent">
        <SheetTitle title="Check your email" sub="If an account uses that address, a reset link is on its way. It works for 30 minutes." />
        <div className="mt-7 space-y-6" data-ce-sheet="forgot-sent">
          <QuietLink href="/login" id="back">
            Back to sign in
          </QuietLink>
        </div>
      </SheetFrame>
    )
  }
  if (state === 'noemail') {
    return (
      <SheetFrame screen="forgot-noemail">
        <SheetTitle
          title="Ask the server's admin"
          sub="This server cannot send email, so it cannot send you a reset link. Its admin can reset your password for you."
        />
        <div className="mt-7 space-y-6" data-ce-sheet="forgot-noemail">
          <QuietLink href="/login" id="back">
            Back to sign in
          </QuietLink>
        </div>
      </SheetFrame>
    )
  }
  const busy = state === 'sending'
  return (
    <SheetFrame screen="forgot-form">
      <SheetTitle title="Reset your password" sub="Enter the email you sign in with. We will send you a link to choose a new password." />
      <form className="mt-7 space-y-6" onSubmit={send} data-ce-sheet="forgot-form">
        <div>
          <label htmlFor="ce-email" className="mb-1.5 block text-sm font-medium text-neutral-200">
            Email address
          </label>
          <InputGroup>
            <InputGroupAddon align="inline-start">
              <At className="text-neutral-500" />
            </InputGroupAddon>
            <InputGroupInput
              id="ce-email"
              type="email"
              required
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              disabled={busy}
              placeholder="you@example.com"
            />
          </InputGroup>
          {error && <SheetError>{error}</SheetError>}
        </div>
        <Button type="submit" disabled={busy} isLoading={busy} className={BUTTON}>
          Send link
        </Button>
        <QuietLink href="/login" id="back">
          Back to sign in
        </QuietLink>
      </form>
    </SheetFrame>
  )
}

export function ResetSheet({ token }: { token: string | null }) {
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [state, setState] = useState<'form' | 'saving' | 'done' | 'expired'>(token ? 'form' : 'expired')
  const [error, setError] = useState<string | null>(null)

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!token || state === 'saving') return
    setError(null)
    if (password.length < 12) {
      setError('Use at least 12 characters.')
      return
    }
    setState('saving')
    const answer = await resetPassword(token, password)
    if (answer.ok) {
      setPassword('')
      setState('done')
    } else if (answer.error.code === 'invalid_token') {
      setState('expired')
    } else {
      setError(answer.error.message)
      setState('form')
    }
  }

  if (state === 'done') {
    return (
      <SheetFrame screen="reset-done">
        <SheetTitle title="Your password is changed" sub="Sign in with your new password." />
        <div className="mt-7 space-y-6" data-ce-sheet="reset-done">
          <Button className={BUTTON} onClick={() => window.location.assign('/login')}>
            Sign in
          </Button>
        </div>
      </SheetFrame>
    )
  }
  if (state === 'expired') {
    return (
      <SheetFrame screen="reset-expired">
        <SheetTitle title="This link has expired" sub="A reset link works once, for 30 minutes. Ask for a new one." />
        <div className="mt-7 space-y-6" data-ce-sheet="reset-expired">
          <Button className={BUTTON} onClick={() => window.location.assign('/forgot-password')}>
            Send a new link
          </Button>
          <QuietLink href="/login" id="back">
            Back to sign in
          </QuietLink>
        </div>
      </SheetFrame>
    )
  }
  const busy = state === 'saving'
  return (
    <SheetFrame screen="reset-form">
      <SheetTitle title="Choose a new password" sub="Use at least 12 characters. Saving it signs you out on every device." />
      <form className="mt-7 space-y-6" onSubmit={save} data-ce-sheet="reset-form">
        <div>
          <label htmlFor="ce-new-password" className="mb-1.5 block text-sm font-medium text-neutral-200">
            New password
          </label>
          <InputGroup>
            <InputGroupAddon align="inline-start">
              <Lock className="text-neutral-500" />
            </InputGroupAddon>
            <InputGroupInput
              id="ce-new-password"
              type={show ? 'text' : 'password'}
              required
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              disabled={busy}
              placeholder="Minimum 12 characters"
            />
            <InputGroupAddon align="inline-end">
              <button
                type="button"
                onClick={() => setShow((v) => !v)}
                aria-label={show ? 'Hide password' : 'Show password'}
                aria-pressed={show}
                className="-mr-1 rounded-none p-2 text-neutral-500 transition-colors hover:bg-white/[0.04] hover:text-neutral-300"
              >
                {show ? <EyeSlash /> : <Eye />}
              </button>
            </InputGroupAddon>
          </InputGroup>
          <PasswordStrengthBar password={password} />
          {error && <SheetError>{error}</SheetError>}
        </div>
        <Button type="submit" disabled={busy} isLoading={busy} className={BUTTON}>
          Save password
        </Button>
      </form>
    </SheetFrame>
  )
}

export function EmailConfirmSheet({ token }: { token: string | null }) {
  const [state, setState] = useState<'busy' | 'done' | 'expired'>(token ? 'busy' : 'expired')
  const [email, setEmail] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Sent once: a token works once, and React runs an effect twice in development.
  const sent = useRef(false)

  useEffect(() => {
    if (!token || sent.current) return
    sent.current = true
    void confirmEmailChange(token).then((answer) => {
      if (answer.ok) {
        setEmail(answer.value.email)
        setState('done')
      } else if (answer.error.code === 'invalid_token') {
        setState('expired')
      } else {
        setError(answer.error.message)
        setState('expired')
      }
    })
  }, [token])

  if (state === 'busy') {
    return (
      <SheetFrame screen="email-busy">
        <SheetTitle title="Changing your email" sub="This takes a moment." />
        <div className="mt-7" data-ce-sheet="email-busy">
          <Waiting label="Changing your email" hint="a few seconds" />
        </div>
      </SheetFrame>
    )
  }
  if (state === 'expired') {
    return (
      <SheetFrame screen="email-expired">
        <SheetTitle
          title={error ? "Your email wasn't changed" : 'This link has expired'}
          sub={error ?? 'An email change link works once, for 30 minutes. Start the change again from your account settings.'}
        />
        <div className="mt-7 space-y-6" data-ce-sheet="email-expired">
          <Button className={BUTTON} onClick={() => window.location.assign('/settings/account/profile')}>
            Open account settings
          </Button>
        </div>
      </SheetFrame>
    )
  }
  return (
    <SheetFrame screen="email-done">
      <SheetTitle
        title="Your email is changed"
        sub={
          <>
            You now sign in with <span className="font-medium text-neutral-200">{email}</span>.
          </>
        }
      />
      <div className="mt-7 space-y-6" data-ce-sheet="email-done">
        <Button className={BUTTON} onClick={() => window.location.assign('/')}>
          Open Pulse
        </Button>
      </div>
    </SheetFrame>
  )
}
