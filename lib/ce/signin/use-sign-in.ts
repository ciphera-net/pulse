'use client'

/**
 * The Community Edition's sign-in (Community Edition plan §18, block 2 A): the state the sign-in sheet draws, run on
 * this server's own account calls (lib/ce/account-client.ts). The shape follows Cloud's sign-in (id-frontend
 * lib/auth/use-sign-in.ts) where the sheet reads it: the email and password, the second step in six boxes or one
 * recovery code, a passkey. What Cloud adds for Ciphera ID (an account chooser, the OAuth hand-back, the vault) has no
 * counterpart here.
 */

import { useCallback, useRef, useState, type Dispatch, type FormEvent, type RefObject, type SetStateAction } from 'react'
import { signIn, signInSecondStep, signInWithPasskey, type AccountError } from '@/lib/ce/account-client'
import { landSignedIn } from '@/lib/ce/signup/land'

export interface CeSignIn {
  email: string
  setEmail: (value: string) => void
  password: string
  setPassword: (value: string) => void
  showPassword: boolean
  setShowPassword: Dispatch<SetStateAction<boolean>>
  /** A sign-in or a code is being checked. */
  loading: boolean
  /** The last refusal, in the server's words. */
  error: string | null
  setError: (value: string | null) => void
  /** Sends the password, or a recovery code on the second step. */
  handleLogin: (e: FormEvent) => void
  passkeyLoading: boolean
  handlePasskeyLogin: () => void
  /** The second step is asked for. */
  show2FA: boolean
  setShow2FA: (value: boolean) => void
  totpCode: string
  setTotpCode: (value: string) => void
  useRecoveryCode: boolean
  setUseRecoveryCode: Dispatch<SetStateAction<boolean>>
  /** Sends a code from the authenticator app, the moment its sixth digit is in. */
  submitCode: (code: string) => Promise<void>
  totpInputRef: RefObject<HTMLInputElement | null>
  headingRef: RefObject<HTMLHeadingElement | null>
  /** Signed in: Pulse is opening. */
  signedIn: boolean
}

const say = (error: AccountError): string => error.message

export function useCeSignIn(): CeSignIn {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [passkeyLoading, setPasskeyLoading] = useState(false)
  const [show2FA, setShow2FA] = useState(false)
  const [totpCode, setTotpCode] = useState('')
  const [useRecoveryCode, setUseRecoveryCode] = useState(false)
  const [signedIn, setSignedIn] = useState(false)
  const challenge = useRef<string | null>(null)
  const busy = useRef(false)
  const totpInputRef = useRef<HTMLInputElement | null>(null)
  const headingRef = useRef<HTMLHeadingElement | null>(null)

  /** Signed in: the session's cookies are written; open Pulse where the person belongs. */
  const open = useCallback(async () => {
    setSignedIn(true)
    // The password is not kept a moment longer than the sign-in that needed it.
    setPassword('')
    window.location.assign(await landSignedIn())
  }, [])

  const run = useCallback(
    async (attempt: () => Promise<void>) => {
      if (busy.current) return
      busy.current = true
      setLoading(true)
      setError(null)
      try {
        await attempt()
      } finally {
        busy.current = false
        setLoading(false)
      }
    },
    [],
  )

  const second = useCallback(
    (code: { totp: string } | { recovery: string }) =>
      run(async () => {
        const token = challenge.current
        if (!token) {
          // The challenge lives in this page's memory only: after a reload the person starts again.
          setShow2FA(false)
          return
        }
        const answer = await signInSecondStep(token, code)
        if (answer.ok) {
          await open()
          return
        }
        setError(say(answer.error))
        // A challenge the server no longer knows (expired, used) cannot take another code: back to the password.
        if (answer.error.code === 'challenge_expired') {
          challenge.current = null
          setShow2FA(false)
        }
      }),
    [run, open],
  )

  const handleLogin = useCallback(
    (e: FormEvent) => {
      e.preventDefault()
      if (show2FA) {
        if (useRecoveryCode) void second({ recovery: totpCode.trim() })
        return
      }
      void run(async () => {
        const answer = await signIn(email.trim(), password)
        if (!answer.ok) {
          setError(say(answer.error))
          return
        }
        if (answer.value.kind === 'second_step') {
          challenge.current = answer.value.challengeToken
          setTotpCode('')
          setUseRecoveryCode(false)
          setShow2FA(true)
          return
        }
        await open()
      })
    },
    [show2FA, useRecoveryCode, second, totpCode, run, email, password, open],
  )

  const handlePasskeyLogin = useCallback(() => {
    if (busy.current) return
    busy.current = true
    setPasskeyLoading(true)
    setError(null)
    void (async () => {
      try {
        const answer = await signInWithPasskey()
        if (answer.ok) {
          await open()
          return
        }
        setError(say(answer.error))
      } finally {
        busy.current = false
        setPasskeyLoading(false)
      }
    })()
  }, [open])

  return {
    email,
    setEmail,
    password,
    setPassword,
    showPassword,
    setShowPassword,
    loading,
    error,
    setError,
    handleLogin,
    passkeyLoading,
    handlePasskeyLogin,
    show2FA,
    setShow2FA,
    totpCode,
    setTotpCode,
    useRecoveryCode,
    setUseRecoveryCode,
    submitCode: (code: string) => second({ totp: code }),
    totpInputRef,
    headingRef,
    signedIn,
  }
}
