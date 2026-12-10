import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { SWRConfig } from 'swr'
import type { ReactNode } from 'react'
import { ApiError } from '@/lib/api/client'
import type { MeResponse } from '@/lib/api/me'

// "How did you hear about Pulse?" (rulings R166 to R168): who is asked, read from /me, and the one write. The server is
// stood in for by /me's answer and the write's promise; nothing here leaves the test.
let meTeam: Record<string, unknown> = { id: 'o1', features: ['setup-flow'], heard_from_asked: false }
const getMe = vi.fn()
vi.mock('@/lib/api/me', () => ({ getMe: () => getMe() }))
let flag: boolean | null = true
vi.mock('@/lib/features', () => ({ useFeature: (f: string) => (f === 'setup-flow' ? flag : false) }))
let role = 'owner'
vi.mock('@/lib/auth/context', () => ({ useAuth: () => ({ user: { id: 'u1', org_id: 'o1', role } }) }))
const saveHeardFrom = vi.fn()
vi.mock('@/lib/api/organization', () => ({ saveHeardFrom: (...a: unknown[]) => saveHeardFrom(...a) }))
const reported = vi.fn()
vi.mock('@/lib/utils/clientEvents', () => ({ reportClientEvent: (...a: unknown[]) => reported(...a) }))

import { HEARD_FROM_OTHER_MAX, heardFromAskedOf, heardFromDue, otherWords, useHeardFrom } from '../heard-from'

const me = (team: Record<string, unknown>): MeResponse => ({ user_id: 'u1', teams: [team as never], default_team_id: 'o1' })

// A fresh cache for every hook, as the page has its own.
const fresh = ({ children }: { children: ReactNode }) => <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>

beforeEach(() => {
  meTeam = { id: 'o1', features: ['setup-flow'], heard_from_asked: false }
  flag = true
  role = 'owner'
  getMe.mockReset()
  getMe.mockImplementation(() => Promise.resolve(me(meTeam)))
  saveHeardFrom.mockReset()
  saveHeardFrom.mockResolvedValue(undefined)
  reported.mockReset()
})

describe('heardFromAskedOf', () => {
  it('reads the team in /me, and says nothing for a server that does not send the field', () => {
    expect(heardFromAskedOf(me({ id: 'o1', heard_from_asked: false }), 'o1')).toBe(false)
    expect(heardFromAskedOf(me({ id: 'o1', heard_from_asked: true }), 'o1')).toBe(true)
    expect(heardFromAskedOf(me({ id: 'o1' }), 'o1')).toBeNull()
  })
  it('says nothing for another team, no /me, no team, or a value that is not true or false', () => {
    expect(heardFromAskedOf(me({ id: 'o1', heard_from_asked: false }), 'o2')).toBeNull()
    expect(heardFromAskedOf(undefined, 'o1')).toBeNull()
    expect(heardFromAskedOf(me({ id: 'o1', heard_from_asked: false }), null)).toBeNull()
    expect(heardFromAskedOf(me({ id: 'o1', heard_from_asked: 'false' }), 'o1')).toBeNull()
    expect(heardFromAskedOf(me({ id: 'o1', heard_from_asked: null }), 'o1')).toBeNull()
  })
})

describe('heardFromDue', () => {
  it('is due only with the beta on, for the owner, when the server says the team was not asked', () => {
    for (const beta of [null, false, true]) {
      for (const owner of [false, true]) {
        for (const asked of [null, false, true]) {
          expect(heardFromDue({ beta, owner, asked })).toBe(beta === true && owner && asked === false)
        }
      }
    }
  })
})

describe('otherWords', () => {
  it('sends the words trimmed, nothing for an empty box, and never more than 200 characters', () => {
    expect(otherWords('  a podcast  ')).toBe('a podcast')
    expect(otherWords('   ')).toBeUndefined()
    expect(otherWords('')).toBeUndefined()
    expect(otherWords('x'.repeat(250))).toHaveLength(HEARD_FROM_OTHER_MAX)
    expect(HEARD_FROM_OTHER_MAX).toBe(200)
  })
})

describe('useHeardFrom', () => {
  const hook = () => renderHook(() => useHeardFrom(), { wrapper: fresh })

  it('is due for the owner once /me says the team was not asked, and not before /me answers', async () => {
    let answer!: (m: MeResponse) => void
    getMe.mockImplementation(() => new Promise<MeResponse>((r) => (answer = r)))
    const { result } = hook()
    expect(result.current.due).toBe(false)
    await act(async () => answer(me(meTeam)))
    expect(result.current.due).toBe(true)
  })
  it('is not due for an admin or a member, whatever /me says', async () => {
    for (const r of ['admin', 'member']) {
      role = r
      const { result, unmount } = hook()
      await waitFor(() => expect(getMe).toHaveBeenCalled())
      await act(async () => {})
      expect(result.current.due).toBe(false)
      unmount()
      getMe.mockClear()
    }
  })
  it('is not due without the beta, or while the beta is not known', async () => {
    for (const f of [false, null]) {
      flag = f
      const { result, unmount } = hook()
      await act(async () => {})
      expect(result.current.due).toBe(false)
      unmount()
    }
  })
  it('is not due for a team that was asked, or from a server that does not say', async () => {
    for (const team of [{ id: 'o1', features: ['setup-flow'], heard_from_asked: true }, { id: 'o1', features: ['setup-flow'] }]) {
      meTeam = team
      const { result, unmount } = hook()
      await act(async () => {})
      expect(result.current.due).toBe(false)
      unmount()
    }
  })
  it('writes an answer for the team, and the page holds "asked" at once', async () => {
    const { result } = hook()
    await waitFor(() => expect(result.current.due).toBe(true))
    act(() => result.current.record('linkedin'))
    expect(saveHeardFrom).toHaveBeenCalledTimes(1)
    expect(saveHeardFrom).toHaveBeenCalledWith('o1', 'linkedin', undefined)
    await waitFor(() => expect(result.current.due).toBe(false))
  })
  it('sends the words under Other with Other only', async () => {
    const { result } = hook()
    await waitFor(() => expect(result.current.due).toBe(true))
    act(() => result.current.record('other', 'a podcast'))
    expect(saveHeardFrom).toHaveBeenLastCalledWith('o1', 'other', 'a podcast')
    act(() => result.current.record('x', 'a podcast'))
    expect(saveHeardFrom).toHaveBeenLastCalledWith('o1', 'x', undefined)
    act(() => result.current.record('skipped'))
    expect(saveHeardFrom).toHaveBeenLastCalledWith('o1', 'skipped', undefined)
  })
  it('reports a refusal or a failure by its status alone, never the answer, and throws nothing', async () => {
    const { result } = hook()
    await waitFor(() => expect(result.current.due).toBe(true))
    const cases: [unknown, string][] = [
      [new ApiError('Already answered', 409), '409'],
      [new ApiError('Network', 0), '0'],
      [new ApiError('Server', 500), '500'],
      [new Error('boom'), 'error'],
    ]
    for (const [fault, detail] of cases) {
      reported.mockClear()
      saveHeardFrom.mockRejectedValueOnce(fault)
      act(() => result.current.record('google_ad'))
      await waitFor(() => expect(reported).toHaveBeenCalledWith('heard_from_not_saved', detail))
      expect(JSON.stringify(reported.mock.calls)).not.toContain('google_ad')
    }
  })
})
