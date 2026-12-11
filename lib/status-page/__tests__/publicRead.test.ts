import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/env', () => ({ env: { NEXT_PUBLIC_API_URL: 'https://api.test.invalid' } }))
import { readPublicStatusPage, readPublicStatusPageByHost, statusNameOf, statusRequestOf } from '../publicRead'

// The status page's server read. MUST FAIL ON: a name read with its case or its escapes; junk sent to the server; a 404
// not read as no page; another failure read as no page (it must show the error, never "not found"); the read kept in
// Next's data cache (it never stores a 404, so an unpublished page stayed on show: production, 09-12-2026).
describe("the status page's read", () => {
  afterEach(() => vi.restoreAllMocks())

  it('reads a name as a lower-case domain, and nothing else', () => {
    expect(statusNameOf('HaldenCycles.Example')).toBe('haldencycles.example')
    expect(statusNameOf('status.shop.example')).toBe('status.shop.example')
    expect(statusNameOf('xn--bcher-kva.example')).toBe('xn--bcher-kva.example')
    for (const bad of ['', 'localhost', '..', 'a..b', '-a.com', 'a b.com', 'a/b.com', '%E0%A4%A', `${'a'.repeat(250)}.com`]) {
      expect(statusNameOf(bad), bad).toBeNull()
    }
  })

  it('asks the server every time, and tells no page from a failure', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch')
    fetch.mockResolvedValueOnce(new Response(JSON.stringify({ site: { name: 'A' } }), { status: 200 }))
    expect(await readPublicStatusPage('haldencycles.example')).toEqual({ site: { name: 'A' } })
    expect(fetch).toHaveBeenCalledWith('https://api.test.invalid/api/v1/status-pages/haldencycles.example', expect.objectContaining({ cache: 'no-store' }))
    expect(fetch.mock.calls[0][1]).not.toHaveProperty('next')
    fetch.mockResolvedValueOnce(new Response('{}', { status: 404 }))
    expect(await readPublicStatusPage('unknown.example')).toBeNull()
    fetch.mockResolvedValueOnce(new Response('{}', { status: 503 }))
    await expect(readPublicStatusPage('haldencycles.example')).rejects.toThrow('503')
  })
})

// The read on a site's own domain (R25). MUST FAIL ON: the host read asked at another path; a name other than the
// domain served on it; the site's domain read by host on Pulse's own address.
describe("the status page's read on the site's own domain", () => {
  afterEach(() => vi.restoreAllMocks())

  it('names the page by the domain there, and by the site on Pulse', () => {
    expect(statusRequestOf('status.haldencycles.example', 'status.haldencycles.example')).toEqual({ name: 'status.haldencycles.example', byHost: true })
    expect(statusRequestOf('haldencycles.example', 'status.haldencycles.example')).toBeNull()
    expect(statusRequestOf('HaldenCycles.example', null)).toEqual({ name: 'haldencycles.example', byHost: false })
    expect(statusRequestOf('..', null)).toBeNull()
  })

  it('asks the host read', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch')
    fetch.mockResolvedValueOnce(new Response('{}', { status: 404 }))
    expect(await readPublicStatusPageByHost('status.haldencycles.example')).toBeNull()
    expect(fetch).toHaveBeenCalledWith('https://api.test.invalid/api/v1/status-pages/host/status.haldencycles.example', expect.objectContaining({ cache: 'no-store' }))
  })
})
