/**
 * Account, Profile: the sentences that differ by edition, in one place. Cloud's are below, word for word as they were
 * (the two notices are NAMES_WORDS', which other surfaces share); the Community Edition replaces this file
 * (community/components/settings/pages/account/profile-words.ts) with the wording approved for a server that has no
 * encrypted vault and no Ciphera ID (Community Edition plan §18, 07-12-2026).
 */

import { NAMES_WORDS } from '@/components/settings/names/words'

export interface ProfileWords {
  avatarCaption: string
  /** The section's line while the name and email are locked; none where there is no vault. */
  lineLocked: string | undefined
  /** The section's line while a key is kept on this device; none where there is no vault. */
  lineUnlocked: string | undefined
  /** The section's line otherwise; none where there is no vault. */
  lineDefault: string | undefined
  nameNotice: string
  /**
   * Whether an email change finishes from a link sent to the new address (Cloud), or is made at once after the password
   * check (the Community Edition, which sends no email). Without links no change ever waits, so none is asked about.
   */
  emailByLink: boolean
  /** The email form's button, and its words while the change is on its way. */
  emailSubmit: string
  emailSubmitting: string
  emailNotice: string
  /** After a waiting change was confirmed or expired elsewhere; none where a change is made at once. */
  emailResolved: string | undefined
  /** Under a waiting change: the current address is warned too; none where a change is made at once. */
  pendingWarned: string | undefined
}

export const PROFILE_WORDS: ProfileWords = {
  avatarCaption: 'A random pattern made for your account. Shown in Pulse, and on Ciphera ID when you pick an account.',
  lineLocked:
    'Your name and email are locked. Enter your password to see them in this browser. Pulse then keeps the key on this device for up to 30 days, until you lock it or sign out.',
  lineUnlocked: 'Unlocked on this device. Your name and email are decrypted here only.',
  lineDefault:
    "Your name and email are stored encrypted, and only you can unlock them. Ciphera's mail service keeps its own encrypted copy of your address to send you email.",
  nameNotice: NAMES_WORDS.notice,
  emailByLink: true,
  emailSubmit: 'Send link',
  emailSubmitting: 'Sending…',
  emailNotice: NAMES_WORDS.emailNotice,
  emailResolved: 'That change was confirmed or it expired. Unlock to see your address.',
  pendingWarned: "Ciphera ID also emails your current address, in case it wasn't you.",
}
