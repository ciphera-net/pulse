/**
 * The Community Edition's first run and joining by invite: what their parts are handed.
 *
 * A copy, with the Community Edition's differences only, of id-frontend's `components/pulse-signup/flow.ts` (the Pulse
 * sign-up, approved 02-12-2026; owner, 07-12-2026: "same steps or same exact style as the new onboarding/signups
 * screens"). The first person on a new server walks two steps, the site then the account, which becomes the server's
 * admin (Community Edition plan §18, block 1 A). A person joining by invite walks one, the account (block 4). No email
 * code, no recovery phrase, no security check: the server makes the account at once.
 *
 * The parts (the site field, the account form) draw one object, the `FirstRunFlow` below, and call back into it. The
 * hook that runs it is lib/ce/signup/use-first-run.ts.
 */
import type { ClipboardEvent, Dispatch, FormEvent, SetStateAction } from 'react'

/** Where the page is: which site, then the account, then the account is made and Pulse opens. */
export type Stage = 'site' | 'account' | 'ready'

export type Lookup =
  | { state: 'idle' }
  | { state: 'looking'; host: string }
  | { state: 'invalid' }
  | { state: 'unreachable'; host: string }

/** The site the flow goes on with: one the look-up found, or an address the person kept though it did not open. */
export interface ChosenSite {
  host: string
  name: string | null
  /** The platform the site runs on, by its name ("WordPress"), when the look-up could tell. */
  runs: string | null
  /** Where the site's icon is asked for. The part falls back to a globe when it does not load. */
  icon: string | null
  reached: boolean
  /**
   * A ticket to the picture of the site's first screen, from the look-up that found it (lib/ce/signup/picture.ts).
   * In memory only, never in the tab's storage: a site restored after a reload has none.
   */
  picture?: string | null
}

/** The six boxes of a two-step code (the sign-in's second step). */
export type CodeStatus = 'idle' | 'checking' | 'error' | 'success'
export const CODE_LENGTH = 6

export interface FirstRunFlow {
  stage: Stage
  /** Where the stage stands in the walk, counted from zero as Facet's StepIndicator does. */
  step: number
  /** How many steps the walk has: two for the first run, one for an invited person. */
  steps: number
  /** Joining a team by invite: no site is asked for. */
  invited: boolean
  /** The invited team's name, once the server has answered for the code; null until then and for good on no answer. */
  team: string | null
  /**
   * The setup code from the address the first run was opened with (lib/ce/signup/setup-code.ts), sent with each of its
   * calls. Null for an invited person, who needs none, and for a page opened without one.
   */
  setupCode: string | null
  /**
   * The first account cannot be made from this page: it was opened without the right setup code, or the server refused
   * the code it had. Both steps then say so in the ruled sentence (WORDS.setupCode) until the address setup.sh printed
   * is opened. Never for an invited person.
   */
  codeRefused: boolean

  // The site step.
  site: string
  lookup: Lookup
  chosen: ChosenSite | null
  looking: boolean
  bindSite: (el: HTMLInputElement | null) => void
  typeSite: (value: string) => void
  pasteSite: (e: ClipboardEvent<HTMLInputElement>) => void
  blurSite: () => void
  submitSite: (e: FormEvent) => void
  /** The person keeps an address Pulse could not open: look and confirm, never block. */
  keepAddress: () => void
  changeSite: () => void

  // The account step.
  name: string
  setName: (value: string) => void
  email: string
  typeEmail: (value: string) => void
  password: string
  typePassword: (value: string) => void
  showPassword: boolean
  setShowPassword: Dispatch<SetStateAction<boolean>>
  errors: { email?: string; password?: string }
  /** Why the step as a whole was refused, in the server's words or the page's. */
  formError: string | null
  /** The account is being made. */
  busy: boolean
  bindName: (el: HTMLInputElement | null) => void
  bindEmail: (el: HTMLInputElement | null) => void
  createAccount: (e: FormEvent) => void
}

/**
 * What a person typed, as it would be looked up: no scheme, no path, no www. Shown back while the look-up runs. The
 * server does its own, stricter cleaning; this only keeps the page from sending and showing an obvious non-address.
 */
export function tidy(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
    .split(/[/?#]/)[0]
    .replace(/^www\./, '')
}

export const HOST_PATTERN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
