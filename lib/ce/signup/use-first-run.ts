'use client'

/**
 * The Community Edition's first run and joining by invite (Community Edition plan §18, blocks 1 and 4): the hook that
 * runs the `FirstRunFlow` its parts draw (components/ce/signup/flow.ts).
 *
 * The site step is the Pulse sign-up page's own (id-frontend lib/pulse-signup/controller.ts, "Step 1: the site"), rule
 * for rule: a pasted address is looked up at once, a typed one when the field is left or the form is sent, a look-up
 * shows for at least 0.6 s, a newer look-up or a keystroke makes an older answer stale, and an address Pulse could not
 * open can be kept (owner ruling R9). The account step makes the account at once: the server's first account
 * (POST /api/v1/auth/setup, which makes it the admin) or an invited person's (POST /api/v1/auth/signup with the code),
 * with no email code, recovery phrase or security check. Then lib/ce/signup/land.ts opens Pulse where Cloud would.
 *
 * The first account takes the setup code (lib/ce/signup/setup-code.ts): the hook sends the code it was handed with the
 * look-up, the picture and the setup, and when the page was opened without the right code (`codeRefused`, from the
 * setup status), or the server refuses the code later, both steps say so in the ruled sentence.
 */

import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type FormEvent } from 'react'
import { createFirstAccount, joinByInvite, type AccountError } from '@/lib/ce/account-client'
import {
  EMAIL_PATTERN,
  HOST_PATTERN,
  tidy,
  type ChosenSite,
  type FirstRunFlow,
  type Lookup,
  type Stage,
} from '@/components/ce/signup/flow'
import { lookUpSite, type LookupAnswer } from './lookup'
import { lookUpTeam } from './invite'
import { landFirstAccount, landInvited } from './land'
import { clearSite, readSite, writeSite, type RecordStore, type StoredSite } from './record'
import { siteIconUrl } from './site-host'
import { WORDS } from './words'

/** A look-up shows for at least this long, so a fast answer does not flash. */
export const LOOKUP_MIN_MS = 600

function tabStore(): RecordStore | null {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

const chosenFrom = (site: StoredSite): ChosenSite => ({ ...site, icon: site.reached ? siteIconUrl(site.host) : null })

/** A refusal in the page's words where it has its own, else in the server's. */
function refusal(error: AccountError): { field?: 'email' | 'password'; message: string } {
  if (error.status === 0) return { message: WORDS.offline }
  if (error.status >= 500) return { message: WORDS.ourSide }
  if (error.code === 'setup_code') return { message: WORDS.setupCode }
  if (error.code === 'invalid_email' || error.code === 'email_taken') return { field: 'email', message: error.message }
  if (error.code === 'invalid_password') return { field: 'password', message: error.message }
  return { message: error.message }
}

export function useFirstRun({
  invite,
  setupCode = null,
  codeRefused: refusedAtOpen = false,
}: {
  invite: string | null
  /** The setup code from the page's address; none for an invited person. */
  setupCode?: string | null
  /** The setup status said the page's code is not the server's (or there is none). */
  codeRefused?: boolean
}): FirstRunFlow {
  const [stage, setStage] = useState<Stage>(invite ? 'account' : 'site')
  const [codeRefused, setCodeRefused] = useState(refusedAtOpen)
  const [team, setTeam] = useState<string | null>(null)
  const [site, setSite] = useState('')
  const [lookup, setLookup] = useState<Lookup>({ state: 'idle' })
  const [chosen, setChosen] = useState<ChosenSite | null>(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const run = useRef(0)
  const submitting = useRef(false)
  const fields = useRef<{ site: HTMLInputElement | null; name: HTMLInputElement | null; email: HTMLInputElement | null }>({
    site: null,
    name: null,
    email: null,
  })
  const focus = useCallback((field: 'site' | 'name', after: number) => {
    window.setTimeout(() => {
      if (field === 'site') {
        fields.current.site?.focus()
        fields.current.site?.select()
      } else if (window.matchMedia('(min-width: 640px)').matches) {
        fields.current.name?.focus()
      }
    }, after)
  }, [])

  // Arriving: an invitation opens the account step with no site at all (R136) and asks the team's name for the line
  // under the title (R148); else a site chosen before a reload comes back on the account step.
  useEffect(() => {
    if (invite) {
      let live = true
      void lookUpTeam(invite, { fetch: (input, init) => window.fetch(input, init) }).then((name) => {
        if (live && name) setTeam(name)
      })
      focus('name', 360)
      return () => {
        live = false
      }
    }
    const store = tabStore()
    const kept = store ? readSite(store, Date.now()) : null
    if (kept) {
      setSite(kept.host)
      setChosen(chosenFrom(kept))
      setStage('account')
      focus('name', 360)
    }
    return undefined
  }, [invite, focus])

  const goOnWith = useCallback(
    (next: ChosenSite) => {
      const store = tabStore()
      if (store) writeSite(store, { host: next.host, name: next.name, runs: next.runs, reached: next.reached }, Date.now())
      setChosen(next)
      setLookup({ state: 'idle' })
      setStage('account')
      focus('name', 360)
    },
    [focus],
  )

  const lookUp = useCallback(
    async (raw: string) => {
      const host = tidy(raw)
      const id = ++run.current
      if (!host || !HOST_PATTERN.test(host)) {
        setLookup({ state: 'invalid' })
        return
      }
      setLookup({ state: 'looking', host })
      const started = Date.now()
      let answer: LookupAnswer
      try {
        answer = await lookUpSite(host, { fetch: (input, init) => window.fetch(input, init), setupCode })
      } catch {
        // The look-up reports its own faults as an address that did not open. This is the belt to those braces.
        answer = { status: 'unreachable', host }
      }
      const wait = LOOKUP_MIN_MS - (Date.now() - started)
      if (wait > 0) await new Promise((resolve) => window.setTimeout(resolve, wait))
      if (id !== run.current) return
      if (answer.status === 'found') {
        goOnWith({
          host: answer.host,
          name: answer.name,
          runs: answer.platform,
          icon: siteIconUrl(answer.host),
          reached: true,
          // In memory only: the tab's record keeps the four fields it names, never the ticket.
          picture: answer.picture,
        })
      } else if (answer.status === 'invalid') {
        setLookup({ state: 'invalid' })
      } else if (answer.status === 'setup_code') {
        // The server will not make the first account for this page: the site step says why (LookupNote).
        setCodeRefused(true)
        setLookup({ state: 'idle' })
      } else {
        setLookup({ state: 'unreachable', host: answer.host })
      }
    },
    [goOnWith, setupCode],
  )

  const createAccount = useCallback(
    (e: FormEvent) => {
      e.preventDefault()
      if (submitting.current) return
      const address = email.trim()
      const next: { email?: string; password?: string } = {}
      if (!EMAIL_PATTERN.test(address)) next.email = WORDS.emailMissing
      if (password.length < 12) next.password = WORDS.passwordShort
      setErrors(next)
      setFormError(null)
      if (next.email || next.password) return
      submitting.current = true
      setBusy(true)
      void (async () => {
        const made = invite
          ? await joinByInvite(invite, name.trim(), address, password)
          : await createFirstAccount(name.trim(), address, password, setupCode)
        if (!made.ok) {
          if (made.error.code === 'setup_code') setCodeRefused(true)
          const why = refusal(made.error)
          if (why.field) setErrors({ [why.field]: why.message })
          else setFormError(why.message)
          setBusy(false)
          submitting.current = false
          return
        }
        // Signed in. The first account sees "Your server is ready" while Pulse opens; an invited person's form stays
        // busy until the invite is accepted and the team opens.
        if (!invite) setStage('ready')
        const store = tabStore()
        if (store) clearSite(store)
        const target = invite ? await landInvited(invite) : await landFirstAccount(chosen?.host ?? null)
        window.location.assign(target)
      })()
    },
    [chosen, email, invite, name, password, setupCode],
  )

  const bindSite = useCallback((el: HTMLInputElement | null) => {
    fields.current.site = el
  }, [])
  const bindName = useCallback((el: HTMLInputElement | null) => {
    fields.current.name = el
  }, [])
  const bindEmail = useCallback((el: HTMLInputElement | null) => {
    fields.current.email = el
  }, [])

  const invited = invite !== null
  const refused = !invited && codeRefused
  return {
    stage,
    step: invited ? 0 : stage === 'site' ? 0 : 1,
    steps: invited ? 1 : 2,
    invited,
    team,
    setupCode: invited ? null : setupCode,
    codeRefused: refused,

    site,
    lookup,
    chosen,
    looking: lookup.state === 'looking',
    bindSite,
    typeSite: (value: string) => {
      if (lookup.state !== 'idle') run.current++
      setSite(value)
      setLookup({ state: 'idle' })
    },
    pasteSite: (e: ClipboardEvent<HTMLInputElement>) => {
      const text = e.clipboardData.getData('text')
      if (!text.trim()) return
      e.preventDefault()
      setSite(text.trim())
      void lookUp(text)
    },
    blurSite: () => {
      if (lookup.state === 'idle' && HOST_PATTERN.test(tidy(site))) void lookUp(site)
    },
    submitSite: (e: FormEvent) => {
      e.preventDefault()
      void lookUp(site)
    },
    keepAddress: () => {
      if (lookup.state !== 'unreachable') return
      goOnWith({ host: lookup.host, name: null, runs: null, icon: null, reached: false })
    },
    changeSite: () => {
      // An invited person was never asked for a site, so there is no way back to that question.
      if (busy || invited) return
      run.current++
      const store = tabStore()
      if (store) clearSite(store)
      setChosen(null)
      setLookup({ state: 'idle' })
      setStage('site')
      focus('site', 80)
    },

    name,
    setName,
    email,
    typeEmail: (value: string) => {
      setEmail(value)
      if (errors.email) setErrors({ ...errors, email: undefined })
    },
    password,
    typePassword: (value: string) => {
      setPassword(value)
      if (errors.password) setErrors({ ...errors, password: undefined })
    },
    showPassword,
    setShowPassword,
    errors,
    // * A page without the right setup code says so on the account step too, whatever else was refused.
    formError: refused ? WORDS.setupCode : formError,
    busy,
    bindName,
    bindEmail,
    createAccount,
  }
}
