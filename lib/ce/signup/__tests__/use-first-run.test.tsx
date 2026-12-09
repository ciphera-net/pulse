/**
 * The first run without the right setup code (security review F1; lib/ce/signup/use-first-run.ts). What these pin:
 * - a page the setup status refused says so from the start, on both steps, in the sentence the owner ruled;
 * - the hook sends the page's code with the look-up and the setup, and a refusal of the code by either one turns the
 *   page into the refused page, with no site kept and no other message in its place;
 * - an invited person, who needs no code, never sees any of it.
 * Every request goes to a stubbed fetch.
 */
import type { FormEvent } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/app/actions/auth', () => ({ setSessionAction: vi.fn(async () => ({ success: true })) }))
vi.mock('../land', () => ({ landFirstAccount: vi.fn(async () => '/'), landInvited: vi.fn(async () => '/') }))

import { useFirstRun } from '../use-first-run'
import { WORDS } from '../words'

const CODE = '0123456789abcdef0123456789abcdef'
const submit = { preventDefault() {} } as FormEvent
const fetch = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
const refusal = () =>
  new Response(JSON.stringify({ code: 'setup_code', error: WORDS.setupCode }), {
    status: 403,
    headers: { 'Content-Type': 'application/json' },
  })

function callTo(path: string): RequestInit | undefined {
  return fetch.mock.calls.find(([input]) => String(input) === path)?.[1]
}

beforeEach(() => {
  fetch.mockReset()
  vi.stubGlobal('fetch', fetch)
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }))
  sessionStorage.clear()
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useFirstRun without the right setup code', () => {
  it('says so from the start when the setup status refused the page', () => {
    const { result } = renderHook(() => useFirstRun({ invite: null, setupCode: null, codeRefused: true }))
    expect(result.current.codeRefused).toBe(true)
    expect(result.current.formError).toBe(WORDS.setupCode)
    expect(result.current.stage).toBe('site')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('becomes the refused page when the look-up refuses the code', async () => {
    fetch.mockImplementation(async () => refusal())
    const { result } = renderHook(() => useFirstRun({ invite: null, setupCode: CODE, codeRefused: false }))
    expect(result.current.codeRefused).toBe(false)
    act(() => result.current.typeSite('example.com'))
    act(() => result.current.submitSite(submit))
    await waitFor(() => expect(result.current.codeRefused).toBe(true), { timeout: 3_000 })
    expect((callTo('/api/tools/site-lookup')?.headers ?? {}) as Record<string, string>).toMatchObject({
      'X-Pulse-Setup-Code': CODE,
    })
    // No "could not open" offer to go on with the address: there is no going on without the code.
    expect(result.current.lookup).toEqual({ state: 'idle' })
    expect(result.current.chosen).toBeNull()
    expect(result.current.stage).toBe('site')
  })

  it('becomes the refused page when the setup refuses the code', async () => {
    fetch.mockImplementation(async () => refusal())
    const { result } = renderHook(() => useFirstRun({ invite: null, setupCode: CODE, codeRefused: false }))
    act(() => {
      result.current.setName('Ada')
      result.current.typeEmail('ada@example.com')
      result.current.typePassword('a long enough password')
    })
    act(() => result.current.createAccount(submit))
    await waitFor(() => expect(result.current.codeRefused).toBe(true))
    expect(result.current.formError).toBe(WORDS.setupCode)
    expect(result.current.busy).toBe(false)
    expect((callTo('/api/v1/auth/setup')?.headers ?? {}) as Record<string, string>).toMatchObject({
      'X-Pulse-Setup-Code': CODE,
    })
  })

  it('keeps the refusal on the account step whatever else is refused', async () => {
    fetch.mockImplementation(
      async () => new Response(JSON.stringify({ code: 'email_taken', error: 'That address is used.' }), { status: 409 }),
    )
    const { result } = renderHook(() => useFirstRun({ invite: null, setupCode: null, codeRefused: true }))
    act(() => {
      result.current.typeEmail('ada@example.com')
      result.current.typePassword('a long enough password')
    })
    act(() => result.current.createAccount(submit))
    await waitFor(() => expect(result.current.busy).toBe(false))
    expect(result.current.formError).toBe(WORDS.setupCode)
  })

  it('never touches an invited person', () => {
    fetch.mockImplementation(async () => new Response(null, { status: 404 }))
    const { result } = renderHook(() => useFirstRun({ invite: 'Ab3dEf6hIj9L', setupCode: CODE, codeRefused: true }))
    expect(result.current.codeRefused).toBe(false)
    expect(result.current.setupCode).toBeNull()
    expect(result.current.formError).toBeNull()
  })
})
