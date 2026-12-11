import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { markTeamResolved, setRefreshHandler } from '@/lib/api/client'
import { performOpaqueReauth, performSessionOpaqueReauth } from '@/community/lib/auth/tessera/opaque-reauth'
import { InvalidCredentialsError } from '@/community/lib/auth/tessera/errors'

/**
 * The Community Edition's password check before a change (community/lib/auth/tessera/opaque-reauth.ts): POST
 * /auth/reauth with the password, which answers a single-use token, or 401 `wrong_password` and one failure in the
 * sign-in limit (10 in 15 minutes). The real API client sends it, with a session renewal that would succeed standing
 * by: a wrong password must not be taken for an expired session, renewed and sent a second time. Fetch is stubbed: no
 * request leaves the test.
 */

const refresh = vi.fn(async () => ({ ok: true, transient: false }))
let realFetch: typeof fetch

beforeEach(() => {
  markTeamResolved()
  setRefreshHandler(refresh)
  refresh.mockClear()
  realFetch = global.fetch
})
afterEach(() => {
  global.fetch = realFetch
  setRefreshHandler(null)
})

const answer = (status: number, body: unknown) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))

const reauthPosts = (fetchMock: ReturnType<typeof answer>) =>
  (fetchMock.mock.calls as unknown as [string, RequestInit][]).filter(([url]) => String(url).endsWith('/auth/reauth'))

describe('the password check before a change, in the Community Edition', () => {
  it.each([
    ['performSessionOpaqueReauth', () => performSessionOpaqueReauth({ password: 'typo', purpose: 'eml' })],
    ['performOpaqueReauth', () => performOpaqueReauth({ password: 'typo', purpose: 'del' })],
  ])('%s sends a wrong password once: no session renewal, no second POST, and the wrong-password error', async (_name, check) => {
    const fetchMock = answer(401, { error: 'The password is not right.', code: 'wrong_password' })
    global.fetch = fetchMock as unknown as typeof fetch
    await expect(check()).rejects.toBeInstanceOf(InvalidCredentialsError)
    expect(reauthPosts(fetchMock)).toHaveLength(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(refresh).not.toHaveBeenCalled()
  })

  it('answers the token of a right password, from one POST naming the purpose', async () => {
    const fetchMock = answer(200, { reauth_token: 'token-1', expires_in: 300 })
    global.fetch = fetchMock as unknown as typeof fetch
    await expect(performSessionOpaqueReauth({ password: 'right', purpose: 'pky' })).resolves.toBe('token-1')
    const posts = reauthPosts(fetchMock)
    expect(posts).toHaveLength(1)
    expect(posts[0][1].method).toBe('POST')
    expect(JSON.parse(String(posts[0][1].body))).toEqual({ password: 'right', purpose: 'pky' })
  })
})
