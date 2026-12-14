// Before a site's first visit (R185, R186; the setup flow's beta) the server refuses a new import with 409
// `first_visit_required`. Settings, Data offers no import then, so this is for a request that reaches the server anyway
// (a page drawn before the first visit was known, another tab, an older page): it says the approved line, the same
// words the section shows in place of the sources, on every route an import starts by.

import { describe, expect, it } from 'vitest'
import { ApiError } from '@/lib/api/client'
import { toImportError } from '../client'
import { SERVER_ERROR_CODES } from '../errors'
import { FIRST_VISIT_LINE, ga4CallbackMessage, importErrorMessage, messageInputFromApiError } from '../messages'

const LINE = "Add the script first. After the first visit, you can bring in this site's history from another analytics tool."

describe('first_visit_required', () => {
  it('is a server code, and says the approved line for every source with nothing behind Details', () => {
    expect(SERVER_ERROR_CODES).toContain('first_visit_required')
    expect(FIRST_VISIT_LINE).toBe(LINE)
    for (const source of ['plausible', 'fathom', 'umami', 'simple_analytics', 'matomo', 'ga4']) {
      expect(importErrorMessage({ code: 'first_visit_required' }, source)).toEqual({ text: LINE, details: null })
    }
  })

  it("an upload's refusal (the import library's client) keeps the server's code", () => {
    const e = toImportError({ status: 409, body: { error: LINE, code: 'first_visit_required' }, retryAfterSeconds: null })
    expect(e.code).toBe('first_visit_required')
    expect(e.status).toBe(409)
    // A known code: no unknown-code note for support.
    expect(e.detail.server_code).toBeUndefined()
    expect(importErrorMessage(e, 'plausible')).toEqual({ text: LINE, details: null })
  })

  it("a connect, a Google sign-in start or a confirm (the app's API client) says the same line", () => {
    const input = messageInputFromApiError(new ApiError(LINE, 409, { error: LINE, code: 'first_visit_required' }))
    expect(input.code).toBe('first_visit_required')
    expect(importErrorMessage(input, 'matomo')?.text).toBe(LINE)
    expect(importErrorMessage(input, 'ga4')?.text).toBe(LINE)
  })

  it("GA4's callback, which lands the Google window with ?ga4=first_visit_required, says the same line", () => {
    expect(ga4CallbackMessage('first_visit_required')).toEqual({ text: LINE, details: null })
  })
})
