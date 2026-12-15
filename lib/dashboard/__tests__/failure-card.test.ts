import { describe, expect, it } from 'vitest'
import { FALLBACK_DAYS, failureReason, offersLastThirtyDays } from '@/lib/dashboard/failure-card'

// The server's sentences (pulse-backend respondAnalyticsReadError).
const REFUSED = "This view can't be built for this range. Choose a shorter range."
const TOO_LARGE = 'This range is too large to break down. Choose a shorter range.'
const BUSY = 'Analytics are temporarily unavailable. Try again in a moment.'

describe('failureReason', () => {
  it("is the server's own sentence for a refusal (422) and a temporary failure (503)", () => {
    expect(failureReason({ status: 422, data: { error: REFUSED } })).toBe(REFUSED)
    expect(failureReason({ status: 422, data: { error: TOO_LARGE } })).toBe(TOO_LARGE)
    expect(failureReason({ status: 503, data: { error: BUSY } })).toBe(BUSY)
  })

  it('closes a sentence that has no stop, so the reassurance after it reads as a sentence of its own', () => {
    expect(failureReason({ status: 422, data: { error: 'Choose a shorter range' } })).toBe('Choose a shorter range.')
    expect(failureReason({ status: 503, data: { error: '  Try again in a moment  ' } })).toBe('Try again in a moment.')
    expect(failureReason({ status: 503, data: { error: 'Try again in a moment!' } })).toBe('Try again in a moment!')
  })

  it("is null for any other status: those answers are worded for a developer, and the card keeps its status line", () => {
    expect(failureReason({ status: 400, data: { error: 'interval=hour supports a maximum range of 31 days (requested 400)' } })).toBeNull()
    expect(failureReason({ status: 500, data: { error: 'Failed to get dashboard data' } })).toBeNull()
    expect(failureReason({ status: 401, data: { error: 'Unauthorized' } })).toBeNull()
    expect(failureReason({ status: 429, data: { error: 'Too many requests' } })).toBeNull()
  })

  it('is null when the answer carried no sentence', () => {
    expect(failureReason({ status: 422 })).toBeNull()
    expect(failureReason({ status: 422, data: null })).toBeNull()
    expect(failureReason({ status: 422, data: {} })).toBeNull()
    expect(failureReason({ status: 422, data: { error: '' } })).toBeNull()
    expect(failureReason({ status: 503, data: { error: '   ' } })).toBeNull()
    expect(failureReason({ status: 503, data: { error: 42 } })).toBeNull()
    expect(failureReason({ status: '422', data: { error: REFUSED } })).toBeNull()
    expect(failureReason(new Error('boom'))).toBeNull()
    expect(failureReason(undefined)).toBeNull()
    expect(failureReason(null)).toBeNull()
  })
})

describe('offersLastThirtyDays', () => {
  const refused = { status: 422, data: { error: REFUSED } }

  it('offers the last 30 days for a refused range longer than 30 days', () => {
    expect(FALLBACK_DAYS).toBe(30)
    // 31 days, both ends counted.
    expect(offersLastThirtyDays(refused, { start: '2026-09-20', end: '2026-10-20' })).toBe(true)
    // All time on a site measured since January 2025.
    expect(offersLastThirtyDays(refused, { start: '2025-01-01', end: '2026-10-20' })).toBe(true)
  })

  it('offers nothing new for a refused range of 30 days or less: Retry stays', () => {
    expect(offersLastThirtyDays(refused, { start: '2026-09-21', end: '2026-10-20' })).toBe(false)
    expect(offersLastThirtyDays(refused, { start: '2026-10-14', end: '2026-10-20' })).toBe(false)
    expect(offersLastThirtyDays(refused, { start: '2026-10-20', end: '2026-10-20' })).toBe(false)
  })

  it('offers nothing for any other failure, however long the range: a temporary failure can pass on a retry', () => {
    const year = { start: '2025-10-21', end: '2026-10-20' }
    expect(offersLastThirtyDays({ status: 503, data: { error: BUSY } }, year)).toBe(false)
    expect(offersLastThirtyDays({ status: 500 }, year)).toBe(false)
    expect(offersLastThirtyDays({ status: 400 }, year)).toBe(false)
    expect(offersLastThirtyDays(new Error('boom'), year)).toBe(false)
    expect(offersLastThirtyDays(undefined, year)).toBe(false)
  })

  it('offers nothing without a range it can read', () => {
    expect(offersLastThirtyDays(refused, null)).toBe(false)
    expect(offersLastThirtyDays(refused, undefined)).toBe(false)
    expect(offersLastThirtyDays(refused, { start: 'not-a-day', end: '2026-10-20' })).toBe(false)
  })
})
