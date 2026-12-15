// What the dashboard's error card says and offers when its read fails (ask 35, owner's ruling 15-12-2026: option C).
//
// The server answers an analytics read it cannot serve with a sentence written for the reader (pulse-backend
// respondAnalyticsReadError): a refusal is 422 ("This view can't be built for this range. Choose a shorter range."),
// a temporary failure 503 ("Analytics are temporarily unavailable. Try again in a moment."). lib/api/client.ts keeps
// it on the error as `data.error`. The card used to drop it and show only "HTTP 422". A refusal cannot pass on a
// retry, so for a range longer than 30 days the card's button shows the last 30 days instead, which the server always
// builds; a temporary failure keeps Retry.

import { spanDays, type DateSpan } from '@/lib/view/view'

/** The days the card's way out shows, and the longest range for which it offers nothing new. */
export const FALLBACK_DAYS = 30

/**
 * The statuses whose answers carry a sentence written for the reader: a refusal (422) and a temporary failure (503).
 * Every other answer of these reads carries a message written for a developer (a 400 names the parameter it refused,
 * "interval=hour supports a maximum range of 31 days (requested 400)"; a 500 says "Failed to get dashboard data"), so
 * the card keeps its status line for those.
 */
const WORDED_STATUSES: ReadonlySet<number> = new Set([422, 503])

/**
 * The server's own sentence for a failed read, or null when the answer carried none or is not one the server words for
 * the reader. A sentence without a closing stop gets one, so the reassurance that may follow it reads as its own
 * sentence.
 */
export function failureReason(failure: unknown): string | null {
  const answer = failure as { status?: unknown; data?: { error?: unknown } | null } | null | undefined
  if (typeof answer?.status !== 'number' || !WORDED_STATUSES.has(answer.status)) return null
  const said = answer.data?.error
  if (typeof said !== 'string') return null
  const text = said.trim()
  if (!text) return null
  return /[.!?]$/.test(text) ? text : `${text}.`
}

/**
 * Whether the card offers the last 30 days instead of Retry: only for a refusal (422), whose retry gets the same
 * answer, and only when the refused range is longer than 30 days. A shorter range would not be narrowed by it. A
 * range whose dates do not parse counts as no range (spanDays gives NaN, which is never longer).
 */
export function offersLastThirtyDays(failure: unknown, range: DateSpan | null | undefined): boolean {
  if ((failure as { status?: number } | null | undefined)?.status !== 422 || !range) return false
  return spanDays(range) > FALLBACK_DAYS
}
