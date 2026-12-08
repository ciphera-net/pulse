import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, waitFor } from '@testing-library/react'

// The sign-up hand-over sends a person here with `invite=<code>` when it fails. A real code is remembered as the
// return target /join/<code> before the sign-in starts; anything else is ignored. Every request is mocked.

let search = new URLSearchParams()
vi.mock('next/navigation', () => ({ useSearchParams: () => search }))
const initiateOAuthFlow = vi.fn()
vi.mock('@/lib/api/oauth', () => ({ initiateOAuthFlow: (...a: unknown[]) => initiateOAuthFlow(...a) }))
vi.mock('@/lib/cdn', () => ({ cdnUrl: (p: string) => p }))

import LoginPage from '../page'
import { peekReturnTarget } from '@/lib/auth/return-target'

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  sessionStorage.clear()
})

describe('login, the invitation a failed sign-up came from', () => {
  it('remembers it as the return target, then signs in', async () => {
    search = new URLSearchParams('invite=Ab3dEf6hIj9L')
    render(<LoginPage />)
    await waitFor(() => expect(initiateOAuthFlow).toHaveBeenCalledTimes(1))
    expect(peekReturnTarget()).toBe('/join/Ab3dEf6hIj9L')
  })

  it.each(['abc', 'Ab3dEf6hIj9L1', '../evil'])('ignores %s', async (bad) => {
    search = new URLSearchParams({ invite: bad })
    render(<LoginPage />)
    await waitFor(() => expect(initiateOAuthFlow).toHaveBeenCalledTimes(1))
    expect(peekReturnTarget()).toBeNull()
  })
})
