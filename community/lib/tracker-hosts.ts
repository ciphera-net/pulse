/**
 * The Community Edition's replacement for lib/tracker-hosts.ts. The server serves the tracker (`/script.js`, from the
 * dashboard's own files) and takes its events (`/api/v1/...`) at its one public origin, so the tag names that origin
 * for both: `src`, and `data-api`, since the script's default is Cloud's API. The origin is the page's own in the
 * browser and PUBLIC_URL on the server (community/lib/env.ts).
 *
 * The integrations registry's platform snippets write Cloud's hosts, so this edition shows the universal tag for
 * every platform; it works on all of them.
 */
import { env } from '@/lib/env'

export const SCRIPT_ORIGIN = env.NEXT_PUBLIC_APP_URL

export const EVENTS_ORIGIN = env.NEXT_PUBLIC_APP_URL

export const TAG_NAMES_EVENTS_ORIGIN = true

export const PLATFORM_SNIPPETS = false
