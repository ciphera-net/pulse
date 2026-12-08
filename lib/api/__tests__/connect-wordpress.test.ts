// A WordPress site's connection: the four calls of the card at /connect?wordpress=<id> (the contract is section 2 of
// Pulse/docs/plans/08-12-2026-wordpress-connect-build-design.md). What these pin, most damaging first:
//   - the preview and the way back carry NO credential (no Bearer, no cookie, no team): the id is the capability;
//   - Connect sends the outcome the card showed (`expect`, and the site's id with `yours`), so a changed answer is
//     refused by the server instead of acted on, and a 409 carries the new reading;
//   - every answer is parsed, never cast: a shape the card does not know is an error, not a card drawn from nothing.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const apiRequest = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  default: apiRequest,
}))

import { API_URL, ApiError, setAccessToken } from '@/lib/api/client'
import {
  approveWordPressRequest,
  cancelWordPressRequest,
  getWordPressPreview,
  getWordPressRequest,
  outcomeChangedRequest,
  parseWordPressPreview,
  parseWordPressRequest,
} from '../connect'

const ID = 'abcdefghijklmnopqrstuvwxyz'
const TEAM = { id: '11111111-1111-4111-8111-111111111111', name: 'Ciphera' }
const BASE = { host: 'example.com', return_host: 'example.com', expires_at: '2026-12-08T20:10:00Z' }

const fetchMock = vi.fn()
const realFetch = globalThis.fetch

function answer(status: number, body: unknown) {
  return new Response(body === undefined ? null : typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': typeof body === 'string' ? 'text/plain' : 'application/json' },
  })
}

beforeEach(() => {
  apiRequest.mockReset()
  fetchMock.mockReset()
  globalThis.fetch = fetchMock as unknown as typeof fetch
})
afterEach(() => {
  globalThis.fetch = realFetch
  setAccessToken(null)
})

describe('parseWordPressRequest', () => {
  it('reads each outcome the server can answer, with its own field', () => {
    expect(parseWordPressRequest({ ...BASE, team: TEAM, outcome: 'new' })).toEqual({
      host: 'example.com', return_host: 'example.com', team: TEAM, outcome: 'new', site_id: null, limit: null,
    })
    expect(parseWordPressRequest({ ...BASE, team: TEAM, outcome: 'yours', site_id: 's1' })).toMatchObject({ outcome: 'yours', site_id: 's1' })
    expect(parseWordPressRequest({ ...BASE, team: TEAM, outcome: 'limit', limit: { sites: 5, agreed: false } })).toMatchObject({
      outcome: 'limit', limit: { sites: 5, agreed: false },
    })
    for (const outcome of ['pending_deletion', 'taken', 'no_permission', 'not_available', 'not_public'] as const) {
      expect(parseWordPressRequest({ ...BASE, team: TEAM, outcome })).toMatchObject({ outcome, site_id: null, limit: null })
    }
    expect(parseWordPressRequest({ ...BASE, team: null, outcome: 'no_team' })).toMatchObject({ outcome: 'no_team', team: null })
    // * The beta's check and the address's come before the team's, so both can answer without one.
    expect(parseWordPressRequest({ ...BASE, team: null, outcome: 'not_available' })).toMatchObject({ team: null })
    expect(parseWordPressRequest({ ...BASE, team: null, outcome: 'not_public' })).toMatchObject({ team: null })
  })

  it('refuses a shape it does not know rather than drawing a card from it', () => {
    const bad: unknown[] = [
      null,
      'new',
      { ...BASE, team: TEAM, outcome: 'connect_anyway' },
      { ...BASE, team: TEAM },
      { ...BASE, team: TEAM, outcome: 'yours' }, // a site of yours without its id
      { ...BASE, team: TEAM, outcome: 'limit' }, // a limit without its number
      { ...BASE, team: TEAM, outcome: 'limit', limit: { sites: '5', agreed: false } },
      { ...BASE, team: null, outcome: 'new' }, // an outcome that needs a team, without one
      { ...BASE, team: TEAM, outcome: 'no_team' },
      { ...BASE, team: { name: 'Ciphera' }, outcome: 'new' },
      { return_host: 'example.com', team: TEAM, outcome: 'new' },
      { host: 'example.com', team: TEAM, outcome: 'new' },
    ]
    for (const raw of bad) expect(() => parseWordPressRequest(raw)).toThrow(/shape this app does not know/)
  })
})

describe('parseWordPressPreview', () => {
  it('reads the host, where the answer goes, and whether the address is public', () => {
    expect(parseWordPressPreview({ ...BASE, public: true })).toEqual({ host: 'example.com', return_host: 'example.com', public: true })
    expect(parseWordPressPreview({ host: 'example.local', return_host: 'example.local:8080', public: false, expires_at: 'x' })).toEqual({
      host: 'example.local', return_host: 'example.local:8080', public: false,
    })
  })

  it('refuses a preview without its public flag or its host', () => {
    expect(() => parseWordPressPreview({ ...BASE })).toThrow()
    expect(() => parseWordPressPreview({ return_host: 'example.com', public: true })).toThrow()
    expect(() => parseWordPressPreview({ ...BASE, public: 'yes' })).toThrow()
  })
})

describe('the two calls that read no session', () => {
  it('asks for the preview with no credential at all, even with a session in this tab', async () => {
    setAccessToken('a-session-token')
    fetchMock.mockResolvedValue(answer(200, { ...BASE, public: true }))
    await expect(getWordPressPreview(ID)).resolves.toEqual({ host: 'example.com', return_host: 'example.com', public: true })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(`${API_URL}/api/v1/connect/wordpress/requests/${ID}/preview`)
    expect(init.credentials).toBe('omit')
    expect(init.method).toBe('GET')
    const headers = new Headers(init.headers)
    expect(headers.get('Authorization')).toBeNull()
    expect(headers.get('X-Pulse-Team')).toBeNull()
    expect(headers.get('X-CSRF-Token')).toBeNull()
    expect(apiRequest).not.toHaveBeenCalled()
  })

  it('sends the way back as JSON with its reason, and no credential', async () => {
    setAccessToken('a-session-token')
    fetchMock.mockResolvedValue(answer(200, { redirect: 'https://example.com/wp-admin/admin.php?page=pulse-analytics&pulse_error=taken&pulse_state=s' }))
    await expect(cancelWordPressRequest(ID, 'taken')).resolves.toEqual({
      redirect: 'https://example.com/wp-admin/admin.php?page=pulse-analytics&pulse_error=taken&pulse_state=s',
    })
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(`${API_URL}/api/v1/connect/wordpress/requests/${ID}/cancel`)
    expect(init.method).toBe('POST')
    expect(init.credentials).toBe('omit')
    expect(JSON.parse(init.body as string)).toEqual({ reason: 'taken' })
    const headers = new Headers(init.headers)
    expect(headers.get('Content-Type')).toBe('application/json')
    expect(headers.get('Authorization')).toBeNull()
  })

  it('rejects as apiRequest does: the status and the body, and status 0 when nothing answered', async () => {
    fetchMock.mockResolvedValueOnce(answer(404, { error: 'request_expired', message: 'This request has expired.' }))
    const expired = await getWordPressPreview(ID).catch((e) => e)
    expect(expired).toBeInstanceOf(ApiError)
    expect(expired.status).toBe(404)
    expect(expired.data).toMatchObject({ error: 'request_expired' })

    // * The router's own 404 (the kill switch) is not JSON: no code, which is what tells the two apart.
    fetchMock.mockResolvedValueOnce(answer(404, '404 page not found'))
    const routerNotFound = await cancelWordPressRequest(ID, 'cancelled').catch((e) => e)
    expect(routerNotFound.status).toBe(404)
    expect(routerNotFound.data).toEqual({})

    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const offline = await getWordPressPreview(ID).catch((e) => e)
    expect(offline).toBeInstanceOf(ApiError)
    expect(offline.status).toBe(0)
  })

  it('refuses an answer with no address to go back to', async () => {
    fetchMock.mockResolvedValue(answer(200, {}))
    await expect(cancelWordPressRequest(ID, 'cancelled')).rejects.toThrow(/no address to go back to/)
  })

  it('puts the id in the path encoded, never as it came', async () => {
    fetchMock.mockResolvedValue(answer(404, { error: 'request_expired' }))
    await getWordPressPreview('a/../b?c').catch(() => null)
    expect((fetchMock.mock.calls[0] as [string])[0]).toBe(`${API_URL}/api/v1/connect/wordpress/requests/a%2F..%2Fb%3Fc/preview`)
  })
})

describe('the two calls of the session', () => {
  it('reads the request through the session client, never from its two-second copy', async () => {
    apiRequest.mockResolvedValue({ ...BASE, team: TEAM, outcome: 'new' })
    await expect(getWordPressRequest(ID)).resolves.toMatchObject({ outcome: 'new', team: TEAM })
    expect(apiRequest).toHaveBeenCalledWith(`/connect/wordpress/requests/${ID}`, { cache: 'no-store' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sends exactly the outcome the card showed, with the site with "yours"', async () => {
    apiRequest.mockResolvedValue({ redirect: 'https://example.com/wp-admin/admin.php?page=pulse-analytics&pulse_code=c&pulse_state=s', created: true })
    await expect(approveWordPressRequest(ID, { expect: 'new', timezone: 'Europe/Brussels' })).resolves.toEqual({
      redirect: 'https://example.com/wp-admin/admin.php?page=pulse-analytics&pulse_code=c&pulse_state=s',
      created: true,
    })
    expect(apiRequest).toHaveBeenLastCalledWith(`/connect/wordpress/requests/${ID}/approve`, {
      method: 'POST',
      body: JSON.stringify({ expect: 'new', timezone: 'Europe/Brussels' }),
    })
    apiRequest.mockResolvedValue({ redirect: 'https://example.com/x', created: false })
    await approveWordPressRequest(ID, { expect: 'yours', site_id: 's1', timezone: 'Europe/Brussels' })
    expect(JSON.parse(apiRequest.mock.calls[1][1].body)).toEqual({ expect: 'yours', site_id: 's1', timezone: 'Europe/Brussels' })
  })

  it('refuses an approval answer without `created`', async () => {
    apiRequest.mockResolvedValue({ redirect: 'https://example.com/x' })
    await expect(approveWordPressRequest(ID, { expect: 'new', timezone: 'UTC' })).rejects.toThrow(/no created/)
  })
})

describe('outcomeChangedRequest', () => {
  it('reads the request a 409 outcome_changed carries, and nothing else', () => {
    const changed = new ApiError('conflict', 409, { error: 'outcome_changed', message: 'x', request: { ...BASE, team: TEAM, outcome: 'yours', site_id: 's1' } })
    expect(outcomeChangedRequest(changed)).toMatchObject({ outcome: 'yours', site_id: 's1' })
    expect(outcomeChangedRequest(new ApiError('conflict', 409, { error: 'something_else', request: { ...BASE, team: TEAM, outcome: 'new' } }))).toBeNull()
    expect(outcomeChangedRequest(new ApiError('conflict', 409, { error: 'outcome_changed', request: { outcome: 'new' } }))).toBeNull()
    expect(outcomeChangedRequest(new ApiError('gone', 404, { error: 'request_expired' }))).toBeNull()
    expect(outcomeChangedRequest(new Error('boom'))).toBeNull()
  })
})
