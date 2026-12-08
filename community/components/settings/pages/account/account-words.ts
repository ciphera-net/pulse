/**
 * The Community Edition's replacement for components/settings/pages/account/account-words.ts: the Account page on a
 * server with no vault, no recovery phrase and no Ciphera ID (Community Edition plan §18, the Account addendum).
 *
 * The server checks the password itself (POST /auth/reauth), so adding a passkey asks for the password alone, and it
 * keeps no security activity log, so that section is left out.
 */

// The interface is repeated here, not imported: in the Community Edition's own tree this file IS account-words.ts.
export interface AccountWords {
  recoveryPhrase: boolean
  securityActivity: boolean
  passkeyAsksEmail: boolean
  signInLine: string | undefined
  passwordHint: string
  passkeyCaption: string
  passkeyNone: string
  recoveryLine: string | undefined
  devicesLine: string
  deleteCaption: string
  goes: string
  goesAlone: string
  codesFileTitle: string
  codesFileName: string
  serverDown: string
  dialogWrong: string
  dialogDown: string
  dialogRefused: string
  passkeyBegin: string
  passkeyReady: (name: string | null) => string
  passkeyMissing: string
  signInEmailsLine: string | undefined
  passwordAlertsLabel: string
  passwordAlertsCaption: string
  twoFactorAlertsCaption: string
  accountLockedEmail: boolean
}

export const ACCOUNT_WORDS: AccountWords = {
  recoveryPhrase: false,
  securityActivity: false,
  passkeyAsksEmail: false,

  signInLine: undefined,
  passwordHint: 'Use at least 12 characters. Your passkey keeps working.',
  passkeyCaption: 'Sign in with your fingerprint, face or device PIN instead of your password and two-factor code.',
  passkeyNone: ' · You can add one. It asks for your password once.',
  recoveryLine: undefined,
  devicesLine:
    'These are the browsers signed in to your account. Signing one out ends its sessions; a page already open there can keep working for up to 16 minutes.',
  deleteCaption: 'Delete your account on this server.',
  goes: 'Goes: your account, every signed-in device, your passkey and recovery codes, and your place in every team.',
  goesAlone: 'Goes: your account, every signed-in device, and your passkey and recovery codes.',
  codesFileTitle: 'Pulse recovery codes',
  codesFileName: 'pulse-recovery-codes.txt',
  serverDown: "Couldn't reach the server. Nothing changed. Try again.",
  dialogWrong: "That password didn't match. Nothing was saved.",
  dialogDown: "Couldn't reach the server. Nothing was saved. Check your connection and try again.",
  dialogRefused: 'The server refused this. Nothing was saved. Try again.',
  passkeyBegin: 'Your device or password manager makes the passkey first. Nothing is saved yet.',
  passkeyReady: (name) => `${name ?? 'That passkey'} is ready. Enter your password to link it to your account.`,
  passkeyMissing: 'Enter your password.',

  // This server sends these itself; a sign-in with a recovery code is told under the password switch, two-step turned
  // on or off is not emailed, and a locked sign-in is a short wait, never an email.
  signInEmailsLine: undefined,
  passwordAlertsLabel: 'Password and recovery codes',
  passwordAlertsCaption: 'Your password changed or was reset, or a recovery code was used to sign in.',
  twoFactorAlertsCaption: 'A passkey added or removed, or your recovery codes replaced.',
  accountLockedEmail: false,
}
