/**
 * The Community Edition's /login and the setup code (security review F1; community/app/login/page.tsx). What these pin:
 * - the page reads the code from the address setup.sh printed (`/login?code=…`) and asks the setup status with it;
 * - while the server needs its first account, the first run opens with that code, refused when the server did not
 *   take it (or there was none), so it can say so before anyone types;
 * - a server that has its first account, or cannot say, opens the sign-in.
 * The status call, the hook and the screens are stubs: this is the page's wiring only.
 */
import type { ReactNode } from 'react'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let search = new URLSearchParams()
vi.mock('next/navigation', () => ({ useSearchParams: () => search }))

type Status = { ok: true; value: { required: boolean; codeValid: boolean } } | { ok: false; error: unknown }
const setupStatus = vi.fn<(code: string | null) => Promise<Status>>()
vi.mock('@/lib/ce/account-client', () => ({ setupStatus: (code: string | null) => setupStatus(code) }))

const handed: unknown[] = []
vi.mock('@/lib/ce/signup/use-first-run', () => ({
  useFirstRun: (args: unknown) => {
    handed.push(args)
    return {}
  },
}))
vi.mock('@/components/ce/signup/first-run', () => ({ FirstRun: () => <div data-testid="first-run" /> }))
vi.mock('@/lib/ce/signin/use-sign-in', () => ({ useCeSignIn: () => ({}) }))
vi.mock('@/components/ce/signin/signin', () => ({ SignInSheet: () => <div data-testid="sign-in" /> }))
vi.mock('@/components/ce/signin/sheet', () => ({
  SheetFrame: ({ children }: { children: ReactNode }) => <div data-testid="reading">{children}</div>,
}))

import LoginPage from '../community/app/login/page'

const CODE = '0123456789abcdef0123456789abcdef'

beforeEach(() => {
  setupStatus.mockReset()
  handed.length = 0
  sessionStorage.clear()
})
afterEach(cleanup)

describe('the Community Edition login and the setup code', () => {
  it('opens the first run with the code from the address the server took', async () => {
    search = new URLSearchParams({ code: CODE })
    setupStatus.mockResolvedValue({ ok: true, value: { required: true, codeValid: true } })
    render(<LoginPage />)
    await screen.findByTestId('first-run')
    expect(setupStatus).toHaveBeenCalledWith(CODE)
    expect(handed.at(-1)).toEqual({ invite: null, setupCode: CODE, codeRefused: false })
  })

  it('opens the first run refused when the address carries no code', async () => {
    search = new URLSearchParams()
    setupStatus.mockResolvedValue({ ok: true, value: { required: true, codeValid: false } })
    render(<LoginPage />)
    await screen.findByTestId('first-run')
    expect(setupStatus).toHaveBeenCalledWith(null)
    expect(handed.at(-1)).toEqual({ invite: null, setupCode: null, codeRefused: true })
  })

  it('asks with no code for a code the server would never take', async () => {
    search = new URLSearchParams({ code: 'abc' })
    setupStatus.mockResolvedValue({ ok: true, value: { required: true, codeValid: false } })
    render(<LoginPage />)
    await screen.findByTestId('first-run')
    expect(setupStatus).toHaveBeenCalledWith(null)
    expect(handed.at(-1)).toMatchObject({ codeRefused: true })
  })

  it('opens the first run refused when the server did not take the code', async () => {
    search = new URLSearchParams({ code: CODE })
    setupStatus.mockResolvedValue({ ok: true, value: { required: true, codeValid: false } })
    render(<LoginPage />)
    await screen.findByTestId('first-run')
    expect(handed.at(-1)).toEqual({ invite: null, setupCode: CODE, codeRefused: true })
  })

  it('opens the sign-in once the server has its first account', async () => {
    search = new URLSearchParams({ code: CODE })
    setupStatus.mockResolvedValue({ ok: true, value: { required: false, codeValid: false } })
    render(<LoginPage />)
    await screen.findByTestId('sign-in')
    expect(handed).toEqual([])
  })

  it('opens the sign-in when the server cannot say', async () => {
    search = new URLSearchParams()
    setupStatus.mockResolvedValue({ ok: false, error: { code: 'network', message: 'offline', status: 0 } })
    render(<LoginPage />)
    await waitFor(() => expect(screen.getByTestId('sign-in')).toBeTruthy())
  })
})
