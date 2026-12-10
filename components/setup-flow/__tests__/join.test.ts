import { describe, expect, it, vi } from 'vitest'
import { goneReason } from '@/lib/api/invite-links'
import { GONE_WORDS, ROLE_WORDS, SWITCH_RETRY_WAITS_MS, inviteRole, joinRefusal, switchIntoTeam } from '../join'

vi.mock('@/lib/api/client', () => ({ API_URL: 'https://api.pulse.example.test' }))

// The invitation's rules (R133, J1; words R140).

describe('inviteRole and the words', () => {
  it('admin or member; anything else reads as a member', () => {
    expect(inviteRole('admin')).toBe('admin')
    expect(inviteRole('ADMIN')).toBe('admin')
    expect(inviteRole('member')).toBe('member')
    expect(inviteRole('owner')).toBe('member')
    expect(inviteRole(undefined)).toBe('member')
  })

  it("the round's words, R140's two in the active voice", () => {
    expect(GONE_WORDS).toEqual({
      expired: 'This invite link has expired',
      revoked: 'An admin turned this invite link off',
      exhausted: 'This invite link has no uses left',
    })
    expect(ROLE_WORDS.member).toBe("As a member you see every site's stats and billing, and you can export stats. You can't change settings.")
  })
})

describe('joinRefusal', () => {
  it('reads the status, never the words', () => {
    expect(joinRefusal(401, undefined, goneReason)).toEqual({ kind: 'signin' })
    expect(joinRefusal(409, { error: "You're already on this team." }, goneReason)).toEqual({ kind: 'member' })
    expect(joinRefusal(410, { reason: 'exhausted' }, goneReason)).toEqual({ kind: 'gone', reason: 'exhausted' })
    expect(joinRefusal(410, undefined, goneReason)).toEqual({ kind: 'gone', reason: 'expired' })
    expect(joinRefusal(404, undefined, goneReason)).toEqual({ kind: 'missing' })
  })

  it('a server error, a network failure and a deleted account keep the invite: refused', () => {
    expect(joinRefusal(500, undefined, goneReason)).toEqual({ kind: 'refused' })
    expect(joinRefusal(403, { code: 'ACCOUNT_DELETED' }, goneReason)).toEqual({ kind: 'refused' })
    expect(joinRefusal(undefined, undefined, goneReason)).toEqual({ kind: 'refused' })
  })
})

describe('switchIntoTeam', () => {
  it('one try when it takes', async () => {
    const activate = vi.fn().mockResolvedValue(undefined)
    const sleep = vi.fn(async () => {})
    expect(await switchIntoTeam(activate, 't1', { sleep })).toBe(true)
    expect(activate).toHaveBeenCalledTimes(1)
    expect(sleep).not.toHaveBeenCalled()
  })

  it('tries again after each wait, and answers whether it took', async () => {
    const activate = vi.fn().mockRejectedValueOnce(new Error('a')).mockResolvedValue(undefined)
    const waits: number[] = []
    expect(await switchIntoTeam(activate, 't1', { sleep: async (ms) => void waits.push(ms) })).toBe(true)
    expect(waits).toEqual([400])
  })

  it('gives up after the last wait, hands the last failure on, and never throws', async () => {
    const last = new Error('third')
    const activate = vi.fn().mockRejectedValueOnce(new Error('first')).mockRejectedValueOnce(new Error('second')).mockRejectedValue(last)
    const waits: number[] = []
    const onFail = vi.fn()
    expect(await switchIntoTeam(activate, 't1', { sleep: async (ms) => void waits.push(ms), onFail })).toBe(false)
    expect(activate).toHaveBeenCalledTimes(1 + SWITCH_RETRY_WAITS_MS.length)
    expect(waits).toEqual([...SWITCH_RETRY_WAITS_MS])
    expect(onFail).toHaveBeenCalledWith(last)
  })
})
