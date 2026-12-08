'use client'

/**
 * The account step's form on the Community Edition's first run and when joining by invite: a copy of the Pulse sign-up
 * page's (id-frontend components/pulse-signup/account-form.tsx) without the bot trap, the security check and the
 * waiting line about the email code.
 */

import { At, Eye, EyeSlash, Lock } from '@phosphor-icons/react'
import { Button } from '@ciphera-net/facet'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ce/ui/input-group'
import PasswordStrengthBar from '@/components/ce/ui/password-strength-bar'
import type { FirstRunFlow } from '@/components/ce/signup/flow'
import { Waiting } from '@/components/ce/signup/waiting'

/**
 * Step 2: the name first and optional, the email, a password of at least 12 characters, and one button. There is no
 * "I am human" tick: the security check runs unseen and shows itself under the password only when it needs the person.
 */
export function CeAccountForm({ flow }: { flow: FirstRunFlow }) {
  // Taken out of the flow before they are handed to `ref` (see SiteField in site.tsx).
  const { bindName, bindEmail } = flow
  return (
    <form onSubmit={flow.createAccount} noValidate className="space-y-6">
      <div className="space-y-4">
        <div>
          <label htmlFor="sf-name" className="mb-1.5 block text-sm font-medium text-neutral-200">
            Your name <span className="font-normal text-neutral-500">Optional</span>
          </label>
          <InputGroup>
            <InputGroupInput
              id="sf-name"
              ref={bindName}
              value={flow.name}
              onChange={(e) => flow.setName(e.target.value)}
              autoComplete="name"
              maxLength={64}
              disabled={flow.busy}
              placeholder="What should we call you?"
            />
          </InputGroup>
        </div>

        <div>
          <label htmlFor="sf-email" className="mb-1.5 block text-sm font-medium text-neutral-200">
            Email address
          </label>
          <InputGroup>
            <InputGroupAddon align="inline-start">
              <At className="text-neutral-500" />
            </InputGroupAddon>
            <InputGroupInput
              id="sf-email"
              ref={bindEmail}
              type="email"
              value={flow.email}
              onChange={(e) => flow.typeEmail(e.target.value)}
              autoComplete="email"
              disabled={flow.busy}
              aria-invalid={!!flow.errors.email || undefined}
              placeholder="you@example.com"
            />
          </InputGroup>
          {flow.errors.email && <p className="mt-1.5 text-sm text-red-400">{flow.errors.email}</p>}
        </div>

        <div>
          <label htmlFor="sf-password" className="mb-1.5 block text-sm font-medium text-neutral-200">
            Password
          </label>
          <InputGroup>
            <InputGroupAddon align="inline-start">
              <Lock className="text-neutral-500" />
            </InputGroupAddon>
            <InputGroupInput
              id="sf-password"
              type={flow.showPassword ? 'text' : 'password'}
              value={flow.password}
              onChange={(e) => flow.typePassword(e.target.value)}
              autoComplete="new-password"
              disabled={flow.busy}
              aria-invalid={!!flow.errors.password || undefined}
              placeholder="Minimum 12 characters"
            />
            <InputGroupAddon align="inline-end">
              <button
                type="button"
                onClick={() => flow.setShowPassword((v) => !v)}
                aria-label={flow.showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={flow.showPassword}
                className="-mr-1 rounded-none p-2 text-neutral-500 transition-colors hover:bg-white/[0.04] hover:text-neutral-300"
              >
                {flow.showPassword ? <EyeSlash /> : <Eye />}
              </button>
            </InputGroupAddon>
          </InputGroup>
          {flow.errors.password ? (
            <p className="mt-1.5 text-sm text-red-400">{flow.errors.password}</p>
          ) : (
            <PasswordStrengthBar password={flow.password} />
          )}
        </div>

      </div>

      {flow.formError && (
        <p role="alert" className="text-sm text-red-400">
          {flow.formError}
        </p>
      )}


      {flow.busy && <Waiting label="Creating your account" hint="a few seconds" />}

      <Button
        type="submit"
        disabled={flow.busy}
        isLoading={flow.busy}
        className="h-12 w-full rounded-none text-[15px] font-semibold transition-all"
      >
        {flow.busy ? 'Creating your account' : 'Create account'}
      </Button>
    </form>
  )
}
