/**
 * Where a site's tag loads the tracker from and where the tracker sends what it counts, for the tag every install
 * screen shows (lib/tracking-script.ts). Cloud: its CDN and its API, which the script uses by default, so Cloud's tag
 * leaves the API out. In the Community Edition's build community/lib/tracker-hosts.ts replaces this file: there the
 * server serves the script and takes its events itself.
 */

/** The origin the tag's `src` names (the script is `/script.js` under it). */
export const SCRIPT_ORIGIN = 'https://js.ciphera.net'

/** The origin the script sends to. */
export const EVENTS_ORIGIN = 'https://pulse-api.ciphera.net'

/** Whether the tag names EVENTS_ORIGIN (`data-api`): not where it is the script's own default. */
export const TAG_NAMES_EVENTS_ORIGIN = false

/**
 * Whether a platform's own wiring (the integrations registry's snippets: next/script and the like) may be shown. The
 * registry writes Cloud's hosts into them, so only Cloud shows them.
 */
export const PLATFORM_SNIPPETS = true
