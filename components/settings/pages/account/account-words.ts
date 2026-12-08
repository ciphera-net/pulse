/**
 * The Account page's facts and sentences that differ by edition, beside Profile's (`profile-words.ts`). This file is
 * Cloud's, word for word. The community build replaces it with
 * `community/components/settings/pages/account/account-words.ts` (Community Edition plan §18, §19: one seam per
 * difference, never a copy of a section).
 */
export interface AccountWords {
  /** Whether an account has a recovery phrase: Cloud's way back in after a forgotten password, which re-wraps the vault. */
  recoveryPhrase: boolean
  /** Whether the server keeps a log of an account's sign-ins and changes for its Security activity section. */
  securityActivity: boolean
  /** Whether adding a passkey asks for the sign-in email: Cloud's session carries no address (zero-knowledge). */
  passkeyAsksEmail: boolean

  /** Sign-in and security: the section's line. */
  signInLine: string | undefined
  /** The password dialog's line under the fields. */
  passwordHint: string
  /** The passkey row: what a passkey does, under its name. */
  passkeyCaption: string
  /** The passkey row with no passkey, after "No passkey yet". */
  passkeyNone: string
  /** Recovery: the section's line once its state is known. */
  recoveryLine: string | undefined
  /** Devices: the section's line. */
  devicesLine: string
  /** The danger zone's row. */
  deleteCaption: string
  /** The delete dialog: what goes with the account. */
  goes: string
  /** The same for somebody in no other team. */
  goesAlone: string
  /** The recovery codes' download: its first line and its file name. */
  codesFileTitle: string
  codesFileName: string
  /** The account server could not be reached or failed (a status of 500 or more). */
  serverDown: string
  /** The dialogs' words for a wrong password, an unreachable server and a refusal. */
  dialogWrong: string
  dialogDown: string
  dialogRefused: string
  /** Adding a passkey, before the device makes it. */
  passkeyBegin: string
  /** Adding a passkey, once the device made it: `name` is the authenticator's, when it named itself. */
  passkeyReady: (name: string | null) => string
  /** Adding a passkey, when the step's fields are empty. */
  passkeyMissing: string

  /** Notifications, Sign-in emails: the section's line; who sends these. */
  signInEmailsLine: string | undefined
  /** Notifications, Sign-in emails: the password switch's label and line. */
  passwordAlertsLabel: string
  passwordAlertsCaption: string
  /** Notifications, Sign-in emails: the two-factor and passkeys switch's line. */
  twoFactorAlertsCaption: string
  /** Whether the server emails a locked account (Cloud's Ciphera ID does, always): its row in Sign-in emails. */
  accountLockedEmail: boolean
}

export const ACCOUNT_WORDS: AccountWords = {
  recoveryPhrase: true,
  securityActivity: true,
  passkeyAsksEmail: true,

  signInLine: 'Your password never leaves your browser. Ciphera checks it with OPAQUE, so its servers never see it.',
  passwordHint: 'At least 12 characters. Your recovery phrase and passkey keep working.',
  passkeyCaption:
    'Sign in with your fingerprint, face or device PIN instead of your password and two-factor code. It also unlocks your encrypted profile.',
  passkeyNone: ' · You can add one. It asks for your email and password once.',
  recoveryLine: 'Ways back in if you forget your password or lose your authenticator app.',
  devicesLine:
    'Every browser signed in to your account. Signing one out ends its sessions in every Ciphera app; a page already open there can keep working for up to 16 minutes.',
  deleteCaption: 'Delete your Ciphera account, here and in every Ciphera app.',
  goes: 'Goes: your Ciphera account and encrypted profile, every signed-in device, your passkey and recovery codes, and your place in every team.',
  goesAlone: 'Goes: your Ciphera account and encrypted profile, every signed-in device, and your passkey and recovery codes.',
  codesFileTitle: 'Ciphera recovery codes',
  codesFileName: 'ciphera-recovery-codes.txt',
  serverDown: "Couldn't reach Ciphera ID. Nothing changed. Try again.",
  dialogWrong: "That email or password didn't match. Nothing was saved.",
  dialogDown: "Couldn't reach Ciphera ID. Nothing was saved. Check your connection and try again.",
  dialogRefused: 'Ciphera ID refused this. Nothing was saved. Try again.',
  passkeyBegin:
    'Your device or password manager makes the passkey first, so you see at once whether it can unlock your profile. Nothing is saved yet.',
  passkeyReady: (name) =>
    `${name ?? 'That passkey'} can unlock your profile. Enter the email and password you sign in with to link it. They're used once.`,
  passkeyMissing: 'Enter the email and password you sign in with.',

  signInEmailsLine: 'Sent by Ciphera ID, the sign-in behind Pulse.',
  passwordAlertsLabel: 'Password and recovery phrase',
  passwordAlertsCaption: 'Your password changed or was reset, or your recovery phrase was used or replaced.',
  twoFactorAlertsCaption: 'Two-factor turned on or off, a passkey added or removed, recovery codes replaced.',
  accountLockedEmail: true,
}
