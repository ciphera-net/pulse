// A site's live plugin connections: GET /sites/:id/connections, parsed into rows, and DELETE
// /sites/:id/connections/:connection_id. The answers below are the server's own JSON (pulse-backend
// internal/api/wordpress_connect_session.go: siteConnectionView, `{"connections": [...]}`, 204, and 404 `not_found`).
// apiRequest is a stand-in: nothing here reaches a network.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const apiRequest = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  default: apiRequest,
}))

import { ApiError } from '@/lib/api/client'
import { listSiteConnections, parseSiteConnections, revokeSiteConnection } from '../site-connections'

const SITE = '0a000000-0000-4000-8000-000000000001'
const CONNECTION = '0c000000-0000-4000-8000-000000000002'

const row = (over: Record<string, unknown> = {}) => ({
  id: CONNECTION,
  platform: 'wordpress',
  host: 'example.com',
  created_at: '2026-12-08T09:41:00.123456Z',
  last_used_at: '2026-12-08T10:02:11Z',
  plugin_version: '1.5.0',
  ...over,
})

beforeEach(() => apiRequest.mockReset())

describe('parseSiteConnections', () => {
  it('reads each live connection with its six fields, in the order the server sent them', () => {
    const older = row({ id: 'older', created_at: '2026-12-02T16:05:00Z', last_used_at: null, plugin_version: null })
    expect(parseSiteConnections({ connections: [row(), older] })).toEqual([
      {
        id: CONNECTION,
        platform: 'wordpress',
        host: 'example.com',
        created_at: '2026-12-08T09:41:00.123456Z',
        last_used_at: '2026-12-08T10:02:11Z',
        plugin_version: '1.5.0',
      },
      { id: 'older', platform: 'wordpress', host: 'example.com', created_at: '2026-12-02T16:05:00Z', last_used_at: null, plugin_version: null },
    ])
  })

  it('reads an empty list as no connection', () => {
    expect(parseSiteConnections({ connections: [] })).toEqual([])
  })

  it('takes a last use or a version that is left out as nothing to say', () => {
    const bare: Record<string, unknown> = row()
    delete bare.last_used_at
    delete bare.plugin_version
    expect(parseSiteConnections({ connections: [bare] })[0]).toMatchObject({ last_used_at: null, plugin_version: null })
  })

  it('refuses every shape it does not know, rather than drawing rows from fields that are not there', () => {
    const refused = [
      null,
      [],
      {},
      { connections: null },
      { connections: [null] },
      { connections: [row({ id: '' })] },
      { connections: [row({ host: undefined })] },
      { connections: [row({ created_at: 'yesterday' })] },
      // A platform this app has no words for.
      { connections: [row({ platform: 'joomla' })] },
      { connections: [row({ last_used_at: 1733650000 })] },
      { connections: [row({ plugin_version: 15 })] },
    ]
    for (const raw of refused) expect(() => parseSiteConnections(raw), JSON.stringify(raw)).toThrow(/shape this app does not know/)
  })
})

describe('listSiteConnections', () => {
  it("asks for the site's connections past the client's answer cache, and parses the answer", async () => {
    apiRequest.mockResolvedValue({ connections: [row()] })
    const list = await listSiteConnections(SITE)
    expect(apiRequest).toHaveBeenCalledTimes(1)
    expect(apiRequest).toHaveBeenCalledWith(`/sites/${SITE}/connections`, { cache: 'no-store' })
    expect(list.map((c) => c.id)).toEqual([CONNECTION])
  })

  it('passes a failed request on to the caller', async () => {
    apiRequest.mockRejectedValueOnce(new ApiError('Forbidden', 403, { error: 'Access denied' }))
    const err = await listSiteConnections(SITE).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(403)
  })
})

describe('revokeSiteConnection', () => {
  it("sends the DELETE in the same tick, with the Undo window's keepalive, and reads a 204 as ended", async () => {
    apiRequest.mockResolvedValue(undefined)
    const sent = revokeSiteConnection(SITE, CONNECTION, { keepalive: true })
    // Before any await: a commit made while the page is being left must reach the client at once.
    expect(apiRequest).toHaveBeenCalledWith(`/sites/${SITE}/connections/${CONNECTION}`, { method: 'DELETE', keepalive: true })
    await expect(sent).resolves.toBe('ended')
  })

  it('sends no keepalive when the window simply ran out', async () => {
    apiRequest.mockResolvedValue(undefined)
    await revokeSiteConnection(SITE, CONNECTION)
    expect(apiRequest).toHaveBeenCalledWith(`/sites/${SITE}/connections/${CONNECTION}`, { method: 'DELETE', keepalive: undefined })
  })

  it("reads the server's 404 not_found as a connection that had already ended", async () => {
    apiRequest.mockRejectedValueOnce(
      new ApiError('Not found', 404, { error: 'not_found', message: 'This connection does not exist or has already ended.' }),
    )
    await expect(revokeSiteConnection(SITE, CONNECTION)).resolves.toBe('already_ended')
  })

  it('passes every other failure on, a 404 for the site included', async () => {
    const failures = [
      new ApiError('Not found', 404, { error: 'Site not found' }),
      new ApiError('Server error', 500, { error: 'server_error', message: 'Could not end the connection. Try again.' }),
      new ApiError('Network error, please try again.', 0),
    ]
    for (const failure of failures) {
      apiRequest.mockRejectedValueOnce(failure)
      expect(await revokeSiteConnection(SITE, CONNECTION).catch((e: unknown) => e)).toBe(failure)
    }
  })
})
