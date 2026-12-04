// The look at an address before a site is added: the answer of POST /sites/lookup, parsed into one union. The
// answers below are the server's own JSON (pulse-backend internal/api/site_lookup_app.go leaves out every field
// that has nothing to say).
import { describe, it, expect, vi, beforeEach } from 'vitest'

const apiRequest = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  default: apiRequest,
}))

import { lookupSite, parseSiteLookup } from '../site-lookup'

beforeEach(() => apiRequest.mockReset())

describe('parseSiteLookup', () => {
  it('reads an address that can be added and was found', () => {
    expect(
      parseSiteLookup({
        host: 'example.com',
        add: 'ok',
        look: { status: 'found', name: 'Example', platform: { id: 'wordpress', name: 'WordPress' }, final_host: 'elsewhere.io' },
      }),
    ).toEqual({
      add: 'ok',
      host: 'example.com',
      look: { status: 'found', name: 'Example', platform: { id: 'wordpress', name: 'WordPress' }, final_host: 'elsewhere.io' },
    })
  })

  it('reads a found site that names nothing as nulls, never as missing fields', () => {
    expect(parseSiteLookup({ host: 'example.com', add: 'ok', look: { status: 'found' } })).toEqual({
      add: 'ok',
      host: 'example.com',
      look: { status: 'found', name: null, platform: null, final_host: null },
    })
    // Half a platform is no platform.
    expect(parseSiteLookup({ host: 'example.com', add: 'ok', look: { status: 'found', platform: { id: 'wordpress' } } })).toMatchObject({
      look: { platform: null },
    })
  })

  it('reads a site that did not open, and a look that did not happen with its reason', () => {
    expect(parseSiteLookup({ host: 'down.com', add: 'ok', look: { status: 'unreachable' } })).toEqual({
      add: 'ok',
      host: 'down.com',
      look: { status: 'unreachable' },
    })
    for (const reason of ['paused', 'limited', 'busy'] as const) {
      expect(parseSiteLookup({ host: 'example.com', add: 'ok', look: { status: 'unchecked', reason } })).toEqual({
        add: 'ok',
        host: 'example.com',
        look: { status: 'unchecked', reason },
      })
    }
  })

  it('reads each answer that says the address cannot be added', () => {
    expect(parseSiteLookup({ add: 'invalid' })).toEqual({ add: 'invalid' })
    expect(parseSiteLookup({ host: 'mine.com', add: 'yours', site_id: '33333333-3333-4333-8333-333333333333' })).toEqual({
      add: 'yours',
      host: 'mine.com',
      site_id: '33333333-3333-4333-8333-333333333333',
    })
    expect(parseSiteLookup({ host: 'binned.com', add: 'pending_deletion' })).toEqual({ add: 'pending_deletion', host: 'binned.com' })
    expect(parseSiteLookup({ host: 'theirs.com', add: 'taken' })).toEqual({ add: 'taken', host: 'theirs.com' })
    expect(parseSiteLookup({ host: 'example.com', add: 'limit', limit: { sites: 5, agreed: false } })).toEqual({
      add: 'limit',
      host: 'example.com',
      limit: { sites: 5, agreed: false },
    })
    expect(parseSiteLookup({ host: 'example.com', add: 'limit', limit: { sites: 2, agreed: true } })).toMatchObject({
      limit: { sites: 2, agreed: true },
    })
  })

  it('keeps nothing the union does not name', () => {
    const parsed = parseSiteLookup({ host: 'theirs.com', add: 'taken', site_id: 'leaked', organization_id: 'leaked' })
    expect(parsed).toEqual({ add: 'taken', host: 'theirs.com' })
  })

  it('throws on a shape it does not know, so no screen is drawn from fields that are not there', () => {
    const unknown: unknown[] = [
      null,
      'ok',
      [],
      {},
      { add: 'ok' },
      { add: 'ok', host: '' },
      { add: 'ok', host: 'example.com' },
      { add: 'ok', host: 'example.com', look: {} },
      { add: 'ok', host: 'example.com', look: { status: 'maybe' } },
      { add: 'ok', host: 'example.com', look: { status: 'unchecked' } },
      { add: 'ok', host: 'example.com', look: { status: 'unchecked', reason: 'tired' } },
      { add: 'yours', host: 'mine.com' },
      { add: 'limit', host: 'example.com' },
      { add: 'limit', host: 'example.com', limit: { sites: '5', agreed: false } },
      { add: 'limit', host: 'example.com', limit: { sites: 5 } },
      { add: 'limit', host: 'example.com', limit: { sites: 2.5, agreed: true } },
      { add: 'reserved', host: 'example.com' },
      { add: 'taken' },
    ]
    for (const raw of unknown) {
      expect(() => parseSiteLookup(raw), JSON.stringify(raw)).toThrow(/a shape this app does not know/)
    }
  })
})

describe('lookupSite', () => {
  it('posts what the person typed, as typed, and parses the answer', async () => {
    apiRequest.mockResolvedValueOnce({ host: 'example.com', add: 'ok', look: { status: 'unreachable' } })
    await expect(lookupSite('  https://WWW.Example.com/shop ')).resolves.toEqual({
      add: 'ok',
      host: 'example.com',
      look: { status: 'unreachable' },
    })
    expect(apiRequest).toHaveBeenCalledTimes(1)
    expect(apiRequest).toHaveBeenCalledWith('/sites/lookup', {
      method: 'POST',
      body: JSON.stringify({ site: '  https://WWW.Example.com/shop ' }),
    })
  })

  it('rejects with the API error as it is, and with a shape error for an answer it cannot read', async () => {
    const down = new Error('offline')
    apiRequest.mockRejectedValueOnce(down)
    await expect(lookupSite('example.com')).rejects.toBe(down)
    apiRequest.mockResolvedValueOnce({ add: 'ok' })
    await expect(lookupSite('example.com')).rejects.toThrow(/a shape this app does not know/)
  })
})
