// The private link to a site's install page: the team's three routes and the page's two, each answer parsed into
// one union. The answers below are the server's own JSON (pulse-backend internal/api/install_link.go and
// install_page.go leave out every field that has nothing to say).
import { describe, it, expect, vi, beforeEach } from 'vitest'

const apiRequest = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  default: apiRequest,
}))

import { ApiError } from '@/lib/api/client'
import {
  ensureInstallLink,
  getInstallLink,
  parseInstallLink,
  parseInstallPage,
  readInstallPage,
  startInstallPageCheck,
  switchOffInstallLink,
} from '../install-link'

beforeEach(() => apiRequest.mockReset())

const SITE = '11111111-1111-4111-8111-111111111111'
const TOKEN = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCdE'
const LIVE = { status: 'live', url: `https://pulse.ciphera.net/install/${TOKEN}`, expires_at: '2027-01-03T12:00:00Z' }
const PAGE = {
  site: { host: 'example.com', key: '0123456789abcdef' },
  platform: 'wordpress',
  installed: false,
  seen_on: [
    { host: 'staging.example.org', kind: 'other' },
    { host: 'localhost', kind: 'local' },
  ],
  check: { status: 'none' },
  expires_at: '2027-01-03T12:00:00Z',
}

describe('parseInstallLink', () => {
  it('reads each state a link can be in', () => {
    expect(parseInstallLink({ status: 'none' })).toEqual({ status: 'none' })
    expect(parseInstallLink({ status: 'off' })).toEqual({ status: 'off' })
    expect(parseInstallLink(LIVE)).toEqual(LIVE)
    expect(parseInstallLink({ status: 'expired', expires_at: '2026-11-01T00:00:00Z' })).toEqual({
      status: 'expired',
      expires_at: '2026-11-01T00:00:00Z',
    })
  })

  it('keeps nothing the union does not name', () => {
    expect(parseInstallLink({ ...LIVE, token_hash: 'leaked', created_by: 'leaked' })).toEqual(LIVE)
    expect(parseInstallLink({ status: 'off', url: 'https://pulse.ciphera.net/install/old' })).toEqual({ status: 'off' })
  })

  it('throws on a shape it does not know, so no screen shows a link that is not there', () => {
    const unknown: unknown[] = [
      null,
      'live',
      [],
      {},
      { status: 'live' },
      { status: 'live', url: LIVE.url },
      { status: 'live', expires_at: LIVE.expires_at },
      { status: 'live', url: '', expires_at: LIVE.expires_at },
      { status: 'expired' },
      { status: 'revoked' },
    ]
    for (const raw of unknown) {
      expect(() => parseInstallLink(raw), JSON.stringify(raw)).toThrow(/a shape this app does not know/)
    }
  })
})

describe("the team's three routes", () => {
  it('reads the link as it stands', async () => {
    apiRequest.mockResolvedValueOnce({ status: 'none' })
    await expect(getInstallLink(SITE)).resolves.toEqual({ status: 'none' })
    expect(apiRequest).toHaveBeenCalledWith(`/sites/${SITE}/install-link`)
  })

  it('makes sure the site has a link with an empty request, and replaces one only when asked to', async () => {
    apiRequest.mockResolvedValue(LIVE)
    await expect(ensureInstallLink(SITE)).resolves.toEqual(LIVE)
    expect(apiRequest).toHaveBeenLastCalledWith(`/sites/${SITE}/install-link`, { method: 'POST', body: '{}' })
    await ensureInstallLink(SITE, { replace: false })
    expect(apiRequest).toHaveBeenLastCalledWith(`/sites/${SITE}/install-link`, { method: 'POST', body: '{}' })
    await ensureInstallLink(SITE, { replace: true })
    expect(apiRequest).toHaveBeenLastCalledWith(`/sites/${SITE}/install-link`, { method: 'POST', body: '{"new":true}' })
  })

  it('answers a link that was switched off as off, and makes none in its place unless asked to', async () => {
    apiRequest.mockResolvedValueOnce({ status: 'off' })
    await expect(ensureInstallLink(SITE)).resolves.toEqual({ status: 'off' })
    expect(apiRequest).toHaveBeenLastCalledWith(`/sites/${SITE}/install-link`, { method: 'POST', body: '{}' })
  })

  it('switches the link off and answers the link as it stands afterwards', async () => {
    apiRequest.mockResolvedValueOnce({ status: 'off' })
    await expect(switchOffInstallLink(SITE)).resolves.toEqual({ status: 'off' })
    expect(apiRequest).toHaveBeenCalledWith(`/sites/${SITE}/install-link`, { method: 'DELETE' })
  })

  it('rejects with the API error as it is (the limit of new links a day is one), and with a shape error for an answer it cannot read', async () => {
    const limited = new ApiError('limited', 429, { error: 'limited' })
    apiRequest.mockRejectedValueOnce(limited)
    await expect(ensureInstallLink(SITE, { replace: true })).rejects.toBe(limited)
    apiRequest.mockResolvedValueOnce({ status: 'live' })
    await expect(getInstallLink(SITE)).rejects.toThrow(/a shape this app does not know/)
  })
})

describe('parseInstallPage', () => {
  it('reads the page as the server answers it', () => {
    expect(parseInstallPage(PAGE)).toEqual(PAGE)
  })

  it('reads what the server could not read as null, and a site without a platform as null', () => {
    expect(parseInstallPage({ ...PAGE, platform: null, seen_on: null, check: null })).toEqual({
      ...PAGE,
      platform: null,
      seen_on: null,
      check: null,
    })
    expect(parseInstallPage({ ...PAGE, seen_on: [] }).seen_on).toEqual([])
  })

  it('keeps a check with its steps as it came', () => {
    const check = {
      status: 'done',
      host: 'example.com',
      started_at: '2026-12-04T12:00:00Z',
      finished_at: '2026-12-04T12:00:09Z',
      passed: false,
      steps: [{ key: 'page', state: 'fail', cause: 'unreachable' }],
    }
    expect(parseInstallPage({ ...PAGE, check }).check).toEqual(check)
  })

  it('keeps nothing the shape does not name', () => {
    const parsed = parseInstallPage({
      ...PAGE,
      name: 'leaked',
      organization_id: 'leaked',
      site: { ...PAGE.site, id: 'leaked', timezone: 'leaked' },
      seen_on: [{ host: 'localhost', kind: 'local', events: 7, last_seen_at: 'leaked' }],
    })
    expect(parsed).toEqual({ ...PAGE, seen_on: [{ host: 'localhost', kind: 'local' }] })
  })

  it('throws on a shape it does not know', () => {
    const unknown: unknown[] = [
      null,
      [],
      {},
      { ...PAGE, site: undefined },
      { ...PAGE, site: { host: 'example.com' } },
      { ...PAGE, site: { host: '', key: '0123456789abcdef' } },
      { ...PAGE, installed: 'yes' },
      { ...PAGE, expires_at: undefined },
      { ...PAGE, seen_on: 'localhost' },
      { ...PAGE, seen_on: [{ host: 'localhost' }] },
      { ...PAGE, seen_on: [{ host: 'localhost', kind: 'elsewhere' }] },
      { ...PAGE, check: { status: 'maybe' } },
      { ...PAGE, check: 'none' },
    ]
    for (const raw of unknown) {
      expect(() => parseInstallPage(raw), JSON.stringify(raw)).toThrow(/a shape this app does not know/)
    }
  })
})

describe('readInstallPage', () => {
  it('asks without a session and without a stored copy, and parses the answer', async () => {
    apiRequest.mockResolvedValueOnce(PAGE)
    await expect(readInstallPage(TOKEN)).resolves.toEqual({ status: 'ok', page: PAGE })
    expect(apiRequest).toHaveBeenCalledWith(`/public/install/${TOKEN}`, { skipAuthRetry: true, cache: 'no-store' })
  })

  it('writes the token into the path as one segment, whatever it holds', async () => {
    apiRequest.mockResolvedValueOnce(PAGE)
    await readInstallPage('a/b?c#d')
    expect(apiRequest.mock.calls[0][0]).toBe('/public/install/a%2Fb%3Fc%23d')
  })

  it('answers a link that ended, a link nobody has and a paused page as what they are', async () => {
    apiRequest.mockRejectedValueOnce(new ApiError('gone', 410, { error: 'gone' }))
    await expect(readInstallPage(TOKEN)).resolves.toEqual({ status: 'gone' })
    apiRequest.mockRejectedValueOnce(new ApiError('not_found', 404, { error: 'not_found' }))
    await expect(readInstallPage(TOKEN)).resolves.toEqual({ status: 'not_found' })
    apiRequest.mockRejectedValueOnce(new ApiError('paused', 503, { error: 'paused' }))
    await expect(readInstallPage(TOKEN)).resolves.toEqual({ status: 'paused' })
  })

  it('throws everything else: a fault is not "this link does not work"', async () => {
    const down = new Error('offline')
    apiRequest.mockRejectedValueOnce(down)
    await expect(readInstallPage(TOKEN)).rejects.toBe(down)
    const fault = new ApiError('Failed to load the page', 500, { error: 'Failed to load the page' })
    apiRequest.mockRejectedValueOnce(fault)
    await expect(readInstallPage(TOKEN)).rejects.toBe(fault)
    const busy = new ApiError('busy', 503, { error: 'busy' })
    apiRequest.mockRejectedValueOnce(busy)
    await expect(readInstallPage(TOKEN)).rejects.toBe(busy)
    apiRequest.mockResolvedValueOnce({ ...PAGE, installed: 'yes' })
    await expect(readInstallPage(TOKEN)).rejects.toThrow(/a shape this app does not know/)
  })
})

describe('startInstallPageCheck', () => {
  const running = { status: 'running', host: 'example.com', started_at: '2026-12-04T12:00:00Z' }

  it('starts the check with nothing in the request but the token', async () => {
    apiRequest.mockResolvedValueOnce(running)
    await expect(startInstallPageCheck(TOKEN)).resolves.toEqual({ status: 'running', check: running })
    expect(apiRequest).toHaveBeenCalledWith(`/public/install/${TOKEN}/check`, { method: 'POST', skipAuthRetry: true })
  })

  it('answers a check that runs already with that check', async () => {
    apiRequest.mockRejectedValueOnce(new ApiError('conflict', 409, running))
    await expect(startInstallPageCheck(TOKEN)).resolves.toEqual({ status: 'running', check: running })
  })

  it('answers each refusal as what it is', async () => {
    apiRequest.mockRejectedValueOnce(new ApiError('limited', 429, { error: 'limited' }))
    await expect(startInstallPageCheck(TOKEN)).resolves.toEqual({ status: 'limited' })
    for (const error of ['paused', 'busy', 'unavailable']) {
      apiRequest.mockRejectedValueOnce(new ApiError(error, 503, { error }))
      await expect(startInstallPageCheck(TOKEN)).resolves.toEqual({ status: 'unavailable' })
    }
    apiRequest.mockRejectedValueOnce(new ApiError('gone', 410, { error: 'gone' }))
    await expect(startInstallPageCheck(TOKEN)).resolves.toEqual({ status: 'gone' })
    apiRequest.mockRejectedValueOnce(new ApiError('not_found', 404, { error: 'not_found' }))
    await expect(startInstallPageCheck(TOKEN)).resolves.toEqual({ status: 'not_found' })
  })

  it('throws a fault, and an answer it cannot read', async () => {
    const fault = new ApiError('Failed to load the page', 500, { error: 'Failed to load the page' })
    apiRequest.mockRejectedValueOnce(fault)
    await expect(startInstallPageCheck(TOKEN)).rejects.toBe(fault)
    apiRequest.mockResolvedValueOnce({ status: 'maybe' })
    await expect(startInstallPageCheck(TOKEN)).rejects.toThrow(/a shape this app does not know/)
    apiRequest.mockRejectedValueOnce(new ApiError('conflict', 409, { error: 'conflict' }))
    await expect(startInstallPageCheck(TOKEN)).rejects.toThrow(/a shape this app does not know/)
  })
})
