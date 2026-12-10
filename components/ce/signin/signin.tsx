'use client'

/**
 * The Community Edition's sign-in (Community Edition plan §18, block 2 A, as the owner picked it on 07-12-2026): a copy
 * of the Pulse sign-in (id-frontend components/pulse-signin/signin-page.tsx) with only the Community Edition's
 * differences: no Ciphera ID line, no "Create an account" (people join a server by invite), no account chooser, and the
 * code screen names Pulse (the authenticator entry reads "Pulse (host)"). "Forgot password?" stays on every server; its
 * page says what to do when the server cannot send email.
 *
 * The two fields keep the shared page's names, `email` and `password`: the scripted sign-ins the team's checks run fill
 * `#email` and `#password`.
 */

import Link from 'next/link'
import { At, Eye, EyeSlash, Key, Lock, Fingerprint } from '@phosphor-icons/react'
import { Button } from '@ciphera-net/facet'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ce/ui/input-group'
import type { CeSignIn } from '@/lib/ce/signin/use-sign-in'
import { CodeBoxes } from '@/components/ce/signup/code'
import { Waiting } from '@/components/ce/signup/waiting'
import { QuietLink, SheetError, SheetFrame, SheetTitle } from './sheet'

function Or() {
  return (
    <div className="flex items-center gap-4 text-xs text-neutral-500" aria-hidden>
      <span className="h-px flex-1 bg-white/[0.08]" />
      or
      <span className="h-px flex-1 bg-white/[0.08]" />
    </div>
  )
}

/**
 * The email and password, "Forgot password?", the button and, under "or", the passkey. The two fields keep the old
 * page's names, `email` and `password`: the scripted sign-ins the team's checks run fill `#email` and `#password`. The fields are `required` and
 * the browser checks them before the sign-in starts, as the old page had it: the sign-in's hook has no empty-field
 * check of its own, and an empty form would cost a slow key derivation and a call for nothing.
 */
function PasswordForm({ s }: { s: CeSignIn }) {
  const busy = s.loading
  const error = s.error
  return (
    <form onSubmit={s.handleLogin} className="space-y-6" data-si-form="">
      <div className="space-y-4">
        <div>
          <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-neutral-200">
            Email address
          </label>
          <InputGroup>
            <InputGroupAddon align="inline-start">
              <At className="text-neutral-500" />
            </InputGroupAddon>
            <InputGroupInput
              id="email"
              type="email"
              required
              value={s.email}
              onChange={(e) => s.setEmail(e.target.value)}
              autoComplete="email"
              autoFocus
              disabled={busy}
              placeholder="you@example.com"
            />
          </InputGroup>
        </div>
        <div>
          {/* The label row stands above the field while the field comes first in the tab order, before "Forgot
              password?", as on the old page. */}
          <div className="flex flex-col-reverse">
            <InputGroup>
              <InputGroupAddon align="inline-start">
                <Lock className="text-neutral-500" />
              </InputGroupAddon>
              <InputGroupInput
                id="password"
                type={s.showPassword ? 'text' : 'password'}
                required
                value={s.password}
                onChange={(e) => s.setPassword(e.target.value)}
                autoComplete="current-password"
                disabled={busy}
                aria-invalid={!!error || undefined}
                placeholder="Your password"
              />
              <InputGroupAddon align="inline-end">
                <button
                  type="button"
                  onClick={() => s.setShowPassword((v) => !v)}
                  aria-label={s.showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={s.showPassword}
                  className="-mr-1 rounded-none p-2 text-neutral-500 transition-colors hover:bg-white/[0.04] hover:text-neutral-300"
                >
                  {s.showPassword ? <EyeSlash /> : <Eye />}
                </button>
              </InputGroupAddon>
            </InputGroup>
            <div className="mb-1.5 flex items-baseline justify-between gap-4">
              <label htmlFor="password" className="block text-sm font-medium text-neutral-200">
                Password
              </label>
              {/* Block 2 A: the link stays on every server; its page says what to do when the server cannot send email. */}
              <Link
                href="/forgot-password"
                className="rounded-none text-sm text-neutral-400 outline-none transition-colors hover:text-white focus-visible:ring-2 focus-visible:ring-brand-orange/40"
                data-si-forgot=""
              >
                Forgot password?
              </Link>
            </div>
          </div>
          {error && <SheetError>{error}</SheetError>}
        </div>
      </div>
      {busy && <Waiting label="Opening your account" hint="a few seconds" />}
      <Button type="submit" disabled={busy || s.passkeyLoading} isLoading={busy} className="h-12 w-full rounded-none text-[15px] font-semibold">
        {busy ? 'Signing in' : 'Sign in'}
      </Button>
      <Or />
      <Button
        type="button"
        variant="outline"
        onClick={s.handlePasskeyLogin}
        disabled={s.passkeyLoading || busy}
        isLoading={s.passkeyLoading}
        className="h-12 w-full rounded-none text-[15px]"
        data-si-passkey=""
      >
        <span className="inline-flex items-center gap-2">
          <Fingerprint className="size-5" />
          {s.passkeyLoading ? 'Waiting for your passkey' : 'Sign in with a passkey'}
        </span>
      </Button>
    </form>
  )
}

/**
 * The second factor: the six boxes the sign-up page asks its email code in, or a recovery code in one field. The
 * recovery code's field takes the shared sign-in's ref as a prop of its own (`codeInput`), never read off `s` in the
 * JSX: a ref read off the object marks every other read of it in render as a ref read for the React linter.
 */
function SecondFactor({ s, codeInput }: { s: CeSignIn; codeInput: CeSignIn['totpInputRef'] }) {
  const error = s.error
  const back = () => {
    s.setError(null)
    s.setTotpCode('')
    s.setUseRecoveryCode(false)
    s.setShow2FA(false)
  }
  const switchKind = () => {
    s.setError(null)
    s.setTotpCode('')
    s.setUseRecoveryCode((v) => !v)
  }
  if (s.useRecoveryCode) {
    return (
      <>
        <SheetTitle
          heading={s.headingRef}
          title="Enter a recovery code"
          sub="Use one of the recovery codes you saved when you turned on two-factor sign-in. Each code works once."
        />
        <form onSubmit={s.handleLogin} className="mt-7 space-y-6" data-si-recovery-code="">
          <div>
            <label htmlFor="si-recovery-code" className="mb-1.5 block text-sm font-medium text-neutral-200">
              Recovery code
            </label>
            <InputGroup>
              <InputGroupAddon align="inline-start">
                <Key className="text-neutral-500" />
              </InputGroupAddon>
              <InputGroupInput
                id="si-recovery-code"
                ref={codeInput}
                required
                value={s.totpCode}
                onChange={(e) => s.setTotpCode(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                autoFocus
                disabled={s.loading}
                aria-invalid={!!error || undefined}
                className="font-mono"
                placeholder="One of your saved codes"
              />
            </InputGroup>
            {error && <SheetError>{error}</SheetError>}
          </div>
          {s.loading && <Waiting label="Opening your account" hint="a few seconds" />}
          <Button type="submit" disabled={s.loading} isLoading={s.loading} className="h-12 w-full rounded-none text-[15px] font-semibold">
            {s.loading ? 'Signing in' : 'Sign in'}
          </Button>
          <QuietLink onClick={switchKind} id="use-app">
            Use your authenticator app instead
          </QuietLink>
          <QuietLink onClick={back} id="back">
            Back
          </QuietLink>
        </form>
      </>
    )
  }
  return (
    <>
      <SheetTitle heading={s.headingRef} title="Enter your code" sub="Open your authenticator app and enter the 6-digit code it shows for Pulse." />
      <div className="mt-7 space-y-6" data-si-code="">
        {/* The boxes send the code the moment the sixth digit lands, as the sign-up page's email code does. */}
        <CodeBoxes
          status={s.loading ? 'checking' : error ? 'error' : 'idle'}
          message={error ?? ''}
          onChange={() => {
            if (s.error) s.setError(null)
          }}
          onComplete={(code) => void s.submitCode(code)}
          fill
          centered
        />
        {s.loading && <Waiting label="Opening your account" hint="a few seconds" />}
        <QuietLink onClick={switchKind} id="use-recovery">
          Use a recovery code instead
        </QuietLink>
        <QuietLink onClick={back} id="back">
          Back
        </QuietLink>
      </div>
    </>
  )
}

function Sheet({ s }: { s: CeSignIn }) {
  // Signed in on this page: the hand-off to Pulse is under way.
  if (s.signedIn) {
    return (
      <>
        <SheetTitle title="Welcome back" sub="You are signed in." />
        <div className="mt-7" data-si-opening="">
          <Waiting label="Opening Pulse" hint="a few seconds" />
        </div>
      </>
    )
  }
  if (s.show2FA) return <SecondFactor s={s} codeInput={s.totpInputRef} />
  return (
    <>
      <SheetTitle title="Welcome back" sub="Sign in to your Pulse account." />
      <div className="mt-7">
        <PasswordForm s={s} />
      </div>
    </>
  )
}

/** Which screen stands: a new one starts the sheet's arrival again (the sign-up page's steps do the same). */
function sheetKey(s: CeSignIn): string {
  if (s.signedIn) return 'opening'
  if (s.show2FA) return s.useRecoveryCode ? 'recovery-code' : 'code'
  return 'form'
}

export function SignInSheet({ s }: { s: CeSignIn }) {
  return (
    <SheetFrame screen={sheetKey(s)}>
      <Sheet s={s} />
    </SheetFrame>
  )
}
