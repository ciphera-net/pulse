// Emailing the signed-in person a link back to a site's setup (pulse-backend `POST /api/v1/sites/:id/setup-link`; the
// setup flow's first screen on a phone, ruling R58: the last step is a script in the site's code, quicker to add on a
// computer).
//
// The server answers 202 `{"sent": true}` once the mail is on its way, and 429 `{"error": "rate_limited",
// "retry_after_seconds": N}` past its limit; anything else is the API's usual error. The contract is new and is read
// in this file only, so a change to it is a change here.
//
// Answers are parsed, never cast (as lib/api/site-address.ts): a shape this file does not know is an error the caller
// sees, not a screen drawn from fields that are not there.
import apiRequest, { ApiError } from './client'

/** The send's answer: the link is on its way, or the person's sends are past the hour's limit for this many seconds. */
export type SetupLinkAnswer = { sent: true } | { sent: false; retryAfterSeconds: number }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function unknownShape(what: string): never {
  throw new Error(`The setup link answer came in a shape this app does not know (${what}).`)
}

/** The seconds to wait: the body's `retry_after_seconds`, else the 429's Retry-After header (the client's `retryAfter`). */
function secondsToWait(data: Record<string, unknown> | undefined): number | null {
  for (const v of [data?.retry_after_seconds, data?.retryAfter]) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v
  }
  return null
}

/**
 * Asks the server to email the signed-in person a link to this site's setup. The 429 is an answer here, never a thrown
 * error. Everything else rejects as every API call does (a network fault, another status as `ApiError`), and so do a
 * 429 that says nothing of how long to wait and an answer in a shape this file does not know.
 */
export async function sendSetupLink(siteId: string): Promise<SetupLinkAnswer> {
  let raw: unknown
  try {
    raw = await apiRequest<unknown>(`/sites/${siteId}/setup-link`, { method: 'POST' })
  } catch (e) {
    if (e instanceof ApiError && e.status === 429) {
      const seconds = secondsToWait(e.data)
      return seconds === null ? unknownShape('a limit with no time to wait') : { sent: false, retryAfterSeconds: seconds }
    }
    throw e
  }
  if (!isRecord(raw) || raw.sent !== true) return unknownShape('not sent')
  return { sent: true }
}
