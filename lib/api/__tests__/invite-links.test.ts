import { afterEach, describe, expect, it, vi } from 'vitest'

// The invite link's public look-up, told apart (finding 4 of the round "Plan, done, invitations"): only a 404 is "not
// found"; a server error, the look-up's limit and a network failure leave the link unchecked.

vi.mock('../client', () => ({ API_URL: 'https://api.pulse.example.test' }))

import { getInviteLinkPreview, goneReason, inviteInfo } from '../invite-links'

const answer = (status: number, body: unknown) => vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }))
const INVITE = { organization_name: 'Acme', organization_id: 'org1', role: 'member', name: 'Engineering invite' }

afterEach(() => vi.unstubAllGlobals())

describe('getInviteLinkPreview', () => {
  it("asks Pulse's own route for the code", async () => {
    const fetchSpy = answer(200, INVITE)
    vi.stubGlobal('fetch', fetchSpy)
    expect(await getInviteLinkPreview('abc123')).toEqual({ kind: 'ok', info: INVITE })
    expect(fetchSpy).toHaveBeenCalledWith('https://api.pulse.example.test/api/v1/invite-links/abc123')
  })

  it('keeps a code inside its path segment', async () => {
    const fetchSpy = answer(404, {})
    vi.stubGlobal('fetch', fetchSpy)
    await getInviteLinkPreview('a/../b?x')
    expect(fetchSpy).toHaveBeenCalledWith('https://api.pulse.example.test/api/v1/invite-links/a%2F..%2Fb%3Fx')
  })

  it('a 404 is not found', async () => {
    vi.stubGlobal('fetch', answer(404, { error: 'Invite link not found.' }))
    expect(await getInviteLinkPreview('x')).toEqual({ kind: 'missing' })
  })

  it.each(['expired', 'revoked', 'exhausted'])('a 410 names its reason (%s)', async (reason) => {
    vi.stubGlobal('fetch', answer(410, { reason }))
    expect(await getInviteLinkPreview('x')).toEqual({ kind: 'gone', reason })
  })

  it.each([500, 502, 429])('a %i leaves the link unchecked, never "not found"', async (status) => {
    vi.stubGlobal('fetch', answer(status, { error: 'nope' }))
    expect(await getInviteLinkPreview('x')).toEqual({ kind: 'failed' })
  })

  it('a network failure leaves the link unchecked', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    expect(await getInviteLinkPreview('x')).toEqual({ kind: 'failed' })
  })

  it('a 200 this page cannot show (no team, or not JSON) is unchecked too', async () => {
    vi.stubGlobal('fetch', answer(200, { role: 'member' }))
    expect(await getInviteLinkPreview('x')).toEqual({ kind: 'failed' })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>', { status: 200 })))
    expect(await getInviteLinkPreview('x')).toEqual({ kind: 'failed' })
  })
})

describe('goneReason and inviteInfo', () => {
  it('a reason this page does not know reads as expired', () => {
    expect(goneReason('revoked')).toBe('revoked')
    expect(goneReason('something-new')).toBe('expired')
    expect(goneReason(undefined)).toBe('expired')
  })

  it('an invite needs its team id and a name to show', () => {
    expect(inviteInfo(INVITE)).toEqual(INVITE)
    expect(inviteInfo({ ...INVITE, organization_name: '  ' })).toBeNull()
    expect(inviteInfo({ ...INVITE, organization_id: '' })).toBeNull()
    expect(inviteInfo(null)).toBeNull()
    expect(inviteInfo({ ...INVITE, role: undefined })?.role).toBe('member')
  })
})
