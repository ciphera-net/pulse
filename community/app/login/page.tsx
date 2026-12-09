'use client'

/**
 * The Community Edition's replacement for app/login/page.tsx (Community Edition plan §18, §19). Cloud's `/login` sends
 * the browser to Ciphera ID; a Community Edition server signs people in here:
 *
 * - a new server, with no account yet, opens on the first run (the site, then the admin's account). Making that account
 *   takes the setup code in the address setup.sh printed, `/login?code=…` (lib/ce/signup/setup-code.ts): the page asks
 *   the server whether its code is right as it opens, and without it the first run says where to find the address;
 * - `?invite=<code>`, from an invite's page, opens that invite's one-step sign-up;
 * - else the sign-in.
 *
 * `returnTo` is kept as Cloud keeps it (validated, then remembered), so a cold visit to a deep link comes back to it.
 */

import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { rememberReturnTarget } from '@/lib/auth/return-target'
import { safeRedirectUrl } from '@/lib/utils/safe-redirect'
import { setupStatus } from '@/lib/ce/account-client'
import { isInviteCode } from '@/lib/ce/signup/invite'
import { setupCodeFrom } from '@/lib/ce/signup/setup-code'
import { useFirstRun } from '@/lib/ce/signup/use-first-run'
import { useCeSignIn } from '@/lib/ce/signin/use-sign-in'
import { FirstRun } from '@/components/ce/signup/first-run'
import { SignInSheet } from '@/components/ce/signin/signin'
import { SheetFrame } from '@/components/ce/signin/sheet'

function FirstRunPage({
  invite,
  setupCode = null,
  codeRefused = false,
}: {
  invite: string | null
  setupCode?: string | null
  codeRefused?: boolean
}) {
  return <FirstRun flow={useFirstRun({ invite, setupCode, codeRefused })} />
}

function SignInPage() {
  return <SignInSheet s={useCeSignIn()} />
}

function Login() {
  const searchParams = useSearchParams()
  const [mode, setMode] = useState<'reading' | 'first-run' | 'sign-in'>('reading')
  const [codeRefused, setCodeRefused] = useState(false)
  const invite = searchParams.get('invite')
  const invited = isInviteCode(invite) ? invite : null
  const setupCode = setupCodeFrom(searchParams)

  useEffect(() => {
    const wanted = searchParams.get('returnTo')
    if (wanted) {
      const safe = safeRedirectUrl(wanted)
      if (safe !== '/') {
        try {
          rememberReturnTarget(safe)
        } catch {
          // Storage unavailable: the sign-in lands on its own destination.
        }
      }
    }
  }, [searchParams])

  useEffect(() => {
    let live = true
    void setupStatus(setupCode).then((answer) => {
      if (!live) return
      // A server that cannot say leaves the sign-in to say what is wrong when it is used.
      if (answer.ok && answer.value.required) {
        setCodeRefused(!answer.value.codeValid)
        setMode('first-run')
      } else {
        setMode('sign-in')
      }
    })
    return () => {
      live = false
    }
  }, [setupCode])

  // While the server is asked, the page stands with nothing in the middle, so neither screen flashes on the way.
  if (mode === 'reading') return <SheetFrame screen="reading">{null}</SheetFrame>
  if (mode === 'first-run') return <FirstRunPage invite={null} setupCode={setupCode} codeRefused={codeRefused} />
  if (invited) return <FirstRunPage invite={invited} />
  return <SignInPage />
}

export default function LoginPage() {
  // useSearchParams cannot sit in a route's default export: the production build needs a Suspense boundary.
  return (
    <Suspense fallback={<SheetFrame screen="reading">{null}</SheetFrame>}>
      <Login />
    </Suspense>
  )
}
