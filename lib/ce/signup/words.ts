/**
 * The sentences the Community Edition's first run can say that depend on what happened, from the Pulse sign-up page's
 * own (id-frontend lib/pulse-signup/words.ts): the account step's two field checks as they are, and the two lines that
 * named Ciphera, said of the server instead. A refusal the server explains (an address already used, an invite that no
 * longer works) is shown in the server's own words.
 */
export const WORDS = {
  emailMissing: 'Enter your email address.',
  passwordShort: 'Use at least 12 characters.',
  offline: 'This page could not reach the server. Check your connection and try again.',
  ourSide: 'Something went wrong on the server. Please try again.',
} as const
