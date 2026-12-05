// Changing a site's address until its first visit: the answers of POST /sites/:id/address/lookup and
// PUT /sites/:id/address, parsed into their unions. The answers below are the server's own JSON (pulse-backend
// internal/api/site_address.go leaves out every field that has nothing to say).
import { describe, it, expect, vi, beforeEach } from 'vitest'

const apiRequest = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  default: apiRequest,
}))

import { ApiError } from '@/lib/api/client'
import { changeSiteAddress, lookupSiteAddress, parseSiteAddressLookup } from '../site-address'

const SITE = '0a000000-0000-4000-8000-000000000001'
const OTHER = '0a000000-0000-4000-8000-000000000005'

beforeEach(() => apiRequest.mockReset())

describe('parseSiteAddressLookup', () => {
  it('reads a change that would be made, with what was found at the new address', () => {
    expect(
      parseSiteAddressLookup({ host: 'new.com', change: 'ok', look: { status: 'found', name: 'New', platform: { id: 'wordpress', name: 'WordPress' } } }),
    ).toEqual({
      change: 'ok',
      host: 'new.com',
      look: { status: 'found', name: 'New', platform: { id: 'wordpress', name: 'WordPress' }, final_host: null },
    })
    expect(parseSiteAddressLookup({ host: 'new.com', change: 'ok', look: { status: 'unchecked', reason: 'paused' } })).toEqual({
      change: 'ok',
      host: 'new.com',
      look: { status: 'unchecked', reason: 'paused' },
    })
  })

  it('reads each reason a change would not be made', () => {
    expect(parseSiteAddressLookup({ change: 'invalid' })).toEqual({ change: 'invalid' })
    expect(parseSiteAddressLookup({ host: 'old.com', change: 'same' })).toEqual({ change: 'same', host: 'old.com' })
    expect(parseSiteAddressLookup({ host: 'new.com', change: 'locked' })).toEqual({ change: 'locked', host: 'new.com' })
    expect(parseSiteAddressLookup({ host: 'new.com', change: 'attached', attached: ['search_console', 'import'] })).toEqual({
      change: 'attached',
      host: 'new.com',
      attached: ['search_console', 'import'],
    })
    expect(parseSiteAddressLookup({ host: 'mine.com', change: 'yours', site_id: OTHER })).toEqual({ change: 'yours', host: 'mine.com', site_id: OTHER })
    expect(parseSiteAddressLookup({ host: 'binned.com', change: 'pending_deletion' })).toEqual({ change: 'pending_deletion', host: 'binned.com' })
    expect(parseSiteAddressLookup({ host: 'theirs.com', change: 'taken' })).toEqual({ change: 'taken', host: 'theirs.com' })
  })

  it('keeps nothing the union does not name', () => {
    expect(parseSiteAddressLookup({ host: 'theirs.com', change: 'taken', site_id: 'leaked', organization_id: 'leaked' })).toEqual({
      change: 'taken',
      host: 'theirs.com',
    })
  })

  it('throws on a shape it does not know, so no screen is drawn from fields that are not there', () => {
    const unknown: unknown[] = [
      null,
      'ok',
      [],
      {},
      { change: 'ok' },
      { change: 'ok', host: '' },
      { change: 'ok', host: 'new.com' },
      { change: 'ok', host: 'new.com', look: {} },
      { change: 'ok', host: 'new.com', look: { status: 'unchecked', reason: 'tired' } },
      { change: 'yours', host: 'mine.com' },
      { change: 'attached', host: 'new.com' },
      { change: 'attached', host: 'new.com', attached: [] },
      { change: 'attached', host: 'new.com', attached: ['search_console', 'fax'] },
      { change: 'attached', host: 'new.com', attached: 'bing' },
      { change: 'moved', host: 'new.com' },
      { change: 'taken' },
      { change: 'locked' },
    ]
    for (const raw of unknown) {
      expect(() => parseSiteAddressLookup(raw), JSON.stringify(raw)).toThrow(/a shape this app does not know/)
    }
  })
})

describe('lookupSiteAddress', () => {
  it('posts what the person typed, as typed, to the site, and parses the answer', async () => {
    apiRequest.mockResolvedValueOnce({ host: 'new.com', change: 'ok', look: { status: 'unreachable' } })
    await expect(lookupSiteAddress(SITE, '  https://WWW.New.com/shop ')).resolves.toEqual({
      change: 'ok',
      host: 'new.com',
      look: { status: 'unreachable' },
    })
    expect(apiRequest).toHaveBeenCalledTimes(1)
    expect(apiRequest).toHaveBeenCalledWith(`/sites/${SITE}/address/lookup`, {
      method: 'POST',
      body: JSON.stringify({ site: '  https://WWW.New.com/shop ' }),
    })
  })

  it('rejects with the API error as it is, and with a shape error for an answer it cannot read', async () => {
    const down = new Error('offline')
    apiRequest.mockRejectedValueOnce(down)
    await expect(lookupSiteAddress(SITE, 'new.com')).rejects.toBe(down)
    apiRequest.mockResolvedValueOnce({ change: 'ok', host: 'new.com' })
    await expect(lookupSiteAddress(SITE, 'new.com')).rejects.toThrow(/a shape this app does not know/)
  })
})

describe('changeSiteAddress', () => {
  it('puts what the person typed to the site and reads a change that was made', async () => {
    apiRequest.mockResolvedValueOnce({ host: 'new.com', change: 'ok' })
    await expect(changeSiteAddress(SITE, 'https://new.com/')).resolves.toEqual({ change: 'ok', host: 'new.com' })
    expect(apiRequest).toHaveBeenCalledWith(`/sites/${SITE}/address`, { method: 'PUT', body: JSON.stringify({ site: 'https://new.com/' }) })
  })

  it('answers a refusal as its verdict, never as a thrown error', async () => {
    const refusals: [Record<string, unknown>, unknown][] = [
      [{ error: 'locked', code: 'locked', host: 'new.com', change: 'locked' }, { change: 'locked', host: 'new.com' }],
      [{ error: 'invalid', code: 'invalid', change: 'invalid' }, { change: 'invalid' }],
      [{ error: 'same', code: 'same', host: 'old.com', change: 'same' }, { change: 'same', host: 'old.com' }],
      [
        { error: 'attached', code: 'attached', host: 'new.com', change: 'attached', attached: ['cdn'] },
        { change: 'attached', host: 'new.com', attached: ['cdn'] },
      ],
      [{ error: 'yours', code: 'yours', host: 'mine.com', change: 'yours', site_id: OTHER }, { change: 'yours', host: 'mine.com', site_id: OTHER }],
      [{ error: 'pending_deletion', code: 'pending_deletion', host: 'binned.com', change: 'pending_deletion' }, { change: 'pending_deletion', host: 'binned.com' }],
      [{ error: 'taken', code: 'taken', host: 'theirs.com', change: 'taken' }, { change: 'taken', host: 'theirs.com' }],
    ]
    for (const [body, want] of refusals) {
      apiRequest.mockRejectedValueOnce(new ApiError(String(body.code), 409, body))
      await expect(changeSiteAddress(SITE, 'x.com'), String(body.code)).resolves.toEqual(want)
    }
  })

  it('answers the eleventh change of a day as limited', async () => {
    apiRequest.mockRejectedValueOnce(new ApiError('limited', 429, { error: 'limited' }))
    await expect(changeSiteAddress(SITE, 'new.com')).resolves.toEqual({ change: 'limited' })
  })

  it('rejects for everything that is no verdict: a fault, a busy server, another status, an unknown shape', async () => {
    const down = new Error('offline')
    apiRequest.mockRejectedValueOnce(down)
    await expect(changeSiteAddress(SITE, 'new.com')).rejects.toBe(down)
    const busy = new ApiError('busy', 503, { error: 'busy' })
    apiRequest.mockRejectedValueOnce(busy)
    await expect(changeSiteAddress(SITE, 'new.com')).rejects.toBe(busy)
    const denied = new ApiError('Access denied', 403, { error: 'Access denied' })
    apiRequest.mockRejectedValueOnce(denied)
    await expect(changeSiteAddress(SITE, 'new.com')).rejects.toBe(denied)
    // A 409 that is no verdict of this route, and a 409 with no body at all.
    apiRequest.mockRejectedValueOnce(new ApiError('conflict', 409, { error: 'something else' }))
    await expect(changeSiteAddress(SITE, 'new.com')).rejects.toThrow(/a shape this app does not know/)
    const bare = new ApiError('conflict', 409)
    apiRequest.mockRejectedValueOnce(bare)
    await expect(changeSiteAddress(SITE, 'new.com')).rejects.toBe(bare)
    // A success that carries a refusal, a refusal that says ok, and a success that is no object.
    apiRequest.mockResolvedValueOnce({ host: 'new.com', change: 'locked' })
    await expect(changeSiteAddress(SITE, 'new.com')).rejects.toThrow(/a shape this app does not know/)
    apiRequest.mockRejectedValueOnce(new ApiError('ok', 409, { host: 'new.com', change: 'ok' }))
    await expect(changeSiteAddress(SITE, 'new.com')).rejects.toThrow(/a shape this app does not know/)
    apiRequest.mockResolvedValueOnce(null)
    await expect(changeSiteAddress(SITE, 'new.com')).rejects.toThrow(/a shape this app does not know/)
  })
})
