/**
 * The last step of a connection with Google (Search Console, or a Google Analytics import).
 *
 * Google sends the browser back to the API's host, which has no session, so nothing is connected there: it sends the
 * browser on to the site's settings page with `connecting` as the code and a sealed ticket behind the `#`. The page takes
 * the ticket out of the address and brings it here, signed in, and the server finishes the connection for the person
 * who began it (pulse-backend `internal/api/google_door.go`).
 *
 * Apart from `lib/api/gsc.ts`, which the Community Edition does not have: the settings page is shared.
 */
import apiRequest, { ApiError } from './client'

/** The code the way back lands with when there is a ticket to finish. */
export const GOOGLE_CONNECTING = 'connecting'

const TICKET = '#google='

/** The ticket in an address's fragment, or null. */
export function googleTicket(hash: string): string | null {
  return hash.startsWith(TICKET) && hash.length > TICKET.length ? hash.slice(TICKET.length) : null
}

export type GoogleService = 'gsc' | 'ga4'

const PATH: Record<GoogleService, string> = { gsc: 'integrations/gsc/connect', ga4: 'data-imports/ga4/connect' }

/** The server makes its calls to Google one after the other, for at most 45 seconds. */
const CONNECT_TIMEOUT_MS = 50_000

/**
 * Finishes the connection and answers the code of what happened, one the settings page has words for (`connected`,
 * `denied`, …). A ticket is good for one try, so nothing here repeats a request.
 */
export async function finishGoogleConnection(siteId: string, service: GoogleService, ticket: string): Promise<string> {
  try {
    const { result } = await apiRequest<{ result: string }>(`/sites/${siteId}/${PATH[service]}`, {
      method: 'POST',
      body: JSON.stringify({ ticket }),
      signal: AbortSignal.timeout(CONNECT_TIMEOUT_MS),
    })
    return result || 'error'
  } catch (e) {
    return e instanceof ApiError && e.status === 403 ? 'forbidden' : 'error'
  }
}
