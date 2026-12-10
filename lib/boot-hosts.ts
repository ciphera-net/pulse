// * The boot message's outside parts (lib/boot-recovery.ts). In the Community Edition's build
// * community/lib/boot-hosts.ts replaces this file.

/**
 * The message's Geist: the app's own file (latin, weights 100 to 900, `22a5144ee8d83bca-s.p.woff2` on the static host),
 * copied to cdn.ciphera.net so the message keeps its type when the static host is what failed. The name carries the
 * file's hash, so a new copy is a new name. Allowed by font-src (next.config.ts).
 */
export const BOOT_MESSAGE_FONT = 'https://cdn.ciphera.net/pulse/fonts/geist-latin-22a5144ee8d83bca.woff2'
/** The rail's logo (components/dashboard/Sidebar.tsx); hidden if it cannot load either. */
export const BOOT_MESSAGE_LOGO = 'https://cdn.ciphera.net/pulse/pulse_icon_no_margins.png'
/** The message's second link; an empty string leaves it out. */
export const BOOT_MESSAGE_STATUS = 'https://status.ciphera.net'
