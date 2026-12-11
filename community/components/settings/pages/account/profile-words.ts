/**
 * The Community Edition's replacement for components/settings/pages/account/profile-words.ts: Profile's sentences on
 * a server with no encrypted vault and no Ciphera ID, as approved (Community Edition plan §18, 07-12-2026). The
 * section's line about encryption has no counterpart here, so it is left out. The server sends no email, so a person
 * changes their address at once, with their password (since 10-12-2026): no link, and no change that waits.
 */

// The interface is repeated here, not imported: in the Community Edition's own tree this file IS profile-words.ts.
export interface ProfileWords {
  avatarCaption: string
  lineLocked: string | undefined
  lineUnlocked: string | undefined
  lineDefault: string | undefined
  nameNotice: string
  emailByLink: boolean
  emailSubmit: string
  emailSubmitting: string
  emailNotice: string
  emailResolved: string | undefined
  pendingWarned: string | undefined
}

export const PROFILE_WORDS: ProfileWords = {
  avatarCaption: 'A random pattern made for your account. Pulse shows it beside your name.',
  lineLocked: undefined,
  lineUnlocked: undefined,
  lineDefault: undefined,
  nameNotice: 'Pulse shows it in your account menu and to your teammates.',
  emailByLink: false,
  emailSubmit: 'Change email',
  emailSubmitting: 'Changing…',
  emailNotice: 'Changing it needs your password. The owners and admins of your teams see it too.',
  emailResolved: undefined,
  pendingWarned: undefined,
}
