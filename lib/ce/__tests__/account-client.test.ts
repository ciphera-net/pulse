/**
 * The Community Edition's first-account calls with the setup code (security review F1; lib/ce/account-client.ts).
 * What these pin:
 * - the setup status is asked with the page's code in X-Pulse-Setup-Code, and a code counts as right only when the
 *   server says so in so many words;
 * - the first account is asked for with the code, and the server's refusal of it reaches the page with its code
 *   `setup_code`.
 * Every request goes to a stubbed fetch, and the session cookies to a stubbed server action.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const setSessionAction = vi.fn(async (_access: string, _refresh?: string) => ({ success: true }))
vi.mock('@/app/actions/auth', () => ({
  setSessionAction: (access: string, refresh?: string) => setSessionAction(access, refresh),
}))

import { createFirstAccount, setupStatus } from '../account-client'

const CODE = '0123456789abcdef0123456789abcdef'
const fetch = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()

function answer(status: number, body: unknown) {
  fetch.mockResolvedValueOnce(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
}

function sent(n = 0): { url: string; headers: Record<string, string>; init: RequestInit | undefined } {
  const [input, init] = fetch.mock.calls[n] ?? []
  return { url: String(input), headers: (init?.headers ?? {}) as Record<string, string>, init }
}

beforeEach(() => {
  fetch.mockReset()
  setSessionAction.mockClear()
  vi.stubGlobal('fetch', fetch)
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('setupStatus', () => {
  it('asks with the code and reads whether it is right', async () => {
    answer(200, { setup_required: true, setup_code_valid: true })
    expect(await setupStatus(CODE)).toEqual({ ok: true, value: { required: true, codeValid: true } })
    expect(sent().url).toBe('/api/v1/auth/setup/status')
    expect(sent().headers).toEqual({ 'X-Pulse-Setup-Code': CODE })
  })

  it('asks with no code header without a code', async () => {
    answer(200, { setup_required: true, setup_code_valid: false })
    expect(await setupStatus(null)).toEqual({ ok: true, value: { required: true, codeValid: false } })
    expect(sent().headers).toEqual({})
  })

  it('takes a code as right only when the server says so', async () => {
    answer(200, { setup_required: true })
    expect(await setupStatus(CODE)).toEqual({ ok: true, value: { required: true, codeValid: false } })
    answer(200, { setup_required: true, setup_code_valid: 'true' })
    expect(await setupStatus(CODE)).toEqual({ ok: true, value: { required: true, codeValid: false } })
  })

  it('reads a server that has its first account', async () => {
    answer(200, { setup_required: false })
    expect(await setupStatus(CODE)).toEqual({ ok: true, value: { required: false, codeValid: false } })
  })

  it('reports a server that cannot say', async () => {
    answer(500, { code: 'internal', error: 'Something went wrong.' })
    const got = await setupStatus(CODE)
    expect(got.ok).toBe(false)
  })
})

describe('createFirstAccount', () => {
  it('asks with the code, and keeps the session it gets', async () => {
    answer(201, { access_token: 'access', refresh_token: 'refresh' })
    expect(await createFirstAccount('Ada', 'ada@example.com', 'a long enough password', CODE)).toEqual({
      ok: true,
      value: { kind: 'signed_in' },
    })
    expect(sent().url).toBe('/api/v1/auth/setup')
    expect(sent().init?.method).toBe('POST')
    expect(sent().headers).toEqual({ 'Content-Type': 'application/json', 'X-Pulse-Setup-Code': CODE })
    expect(JSON.parse(String(sent().init?.body))).toEqual({
      name: 'Ada',
      email: 'ada@example.com',
      password: 'a long enough password',
    })
    expect(setSessionAction).toHaveBeenCalledWith('access', 'refresh')
  })

  it('passes the refusal of the code on with its code', async () => {
    answer(403, {
      code: 'setup_code',
      error: "To create the first account, open the address setup.sh printed. It is also in the server's log.",
    })
    const got = await createFirstAccount('Ada', 'ada@example.com', 'a long enough password', null)
    expect(got).toMatchObject({ ok: false, error: { code: 'setup_code', status: 403 } })
    expect(sent().headers).toEqual({ 'Content-Type': 'application/json' })
    expect(setSessionAction).not.toHaveBeenCalled()
  })
})
