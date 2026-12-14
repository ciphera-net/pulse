// The look at an address before a site is added: the answer of POST /sites/lookup, parsed into one union. The
// answers below are the server's own JSON (pulse-backend internal/api/site_lookup_app.go leaves out every field
// that has nothing to say).
import { describe, it, expect, vi, beforeEach } from 'vitest'

const apiRequest = vi.hoisted(() => vi.fn())
const apiRequestBlob = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  default: apiRequest,
  apiRequestBlob,
}))

import { ApiError } from '@/lib/api/client'
import { fetchSitePicture, lookupSite, parseSiteLookup } from '../site-lookup'

beforeEach(() => {
  apiRequest.mockReset()
  apiRequestBlob.mockReset()
})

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
    // R262: the team's own binned site, named when the asker's role sees it, so the screen can offer to restore it.
    expect(parseSiteLookup({ host: 'binned.com', add: 'pending_deletion', site_id: '44444444-4444-4444-8444-444444444444' })).toEqual({
      add: 'pending_deletion',
      host: 'binned.com',
      site_id: '44444444-4444-4444-8444-444444444444',
    })
    expect(parseSiteLookup({ host: 'binned.com', add: 'pending_deletion', site_id: '' })).toEqual({ add: 'pending_deletion', host: 'binned.com' })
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

// The picture of a found site's first screen (R80; pulse-backend internal/api/site_picture.go).
describe('the picture of a found site', () => {
  it('a found look keeps its ticket, and a look without one has no picture key at all', () => {
    expect(
      parseSiteLookup({ host: 'example.com', add: 'ok', look: { status: 'found', name: 'Example', picture: 'Tk3QeGv1V6pZbYwq8dRbOA' } }),
    ).toEqual({
      add: 'ok',
      host: 'example.com',
      look: { status: 'found', name: 'Example', platform: null, final_host: null, picture: 'Tk3QeGv1V6pZbYwq8dRbOA' },
    })
    const without = parseSiteLookup({ host: 'example.com', add: 'ok', look: { status: 'found', picture: '' } })
    expect(without.add === 'ok' && 'picture' in without.look).toBe(false)
  })

  it('asks for a picture only when the screen will show it', async () => {
    apiRequest.mockResolvedValue({ host: 'example.com', add: 'ok', look: { status: 'unreachable' } })
    await lookupSite('example.com')
    await lookupSite('example.com', { picture: true })
    expect(apiRequest.mock.calls.map((c) => JSON.parse(c[1].body))).toEqual([
      { site: 'example.com' },
      { site: 'example.com', picture: true },
    ])
  })

  it('reads the ticket: the picture, "being drawn", or none', async () => {
    const pic = new Blob(['webp'], { type: 'image/webp' })
    apiRequestBlob.mockResolvedValueOnce({ blob: pic, filename: null })
    await expect(fetchSitePicture('Tk3QeGv1V6pZbYwq8dRbOA')).resolves.toEqual({ state: 'ready', blob: pic })
    expect(apiRequestBlob).toHaveBeenCalledWith('/sites/lookup/picture', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticket: 'Tk3QeGv1V6pZbYwq8dRbOA' }),
    })
    apiRequestBlob.mockResolvedValueOnce({ blob: new Blob(['{"status":"drawing"}'], { type: 'application/json; charset=utf-8' }), filename: null })
    await expect(fetchSitePicture('Tk3QeGv1V6pZbYwq8dRbOA')).resolves.toEqual({ state: 'drawing' })
    apiRequestBlob.mockRejectedValueOnce(new ApiError('none', 404))
    await expect(fetchSitePicture('Tk3QeGv1V6pZbYwq8dRbOA')).resolves.toEqual({ state: 'none' })
    const down = new ApiError('Request failed (502)', 502)
    apiRequestBlob.mockRejectedValueOnce(down)
    await expect(fetchSitePicture('Tk3QeGv1V6pZbYwq8dRbOA')).rejects.toBe(down)
  })
})
