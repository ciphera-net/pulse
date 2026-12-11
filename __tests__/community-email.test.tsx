/**
 * The Community Edition sends no email (since 10-12-2026): no Notifications page, no reset or confirmation
 * links, and a sign-in that tells someone who forgot their password to ask the server's admin. Its build swaps
 * lib/edition.ts and the account tabs' seam for their community/ copies; these tests do the same.
 */
import type { ReactNode } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CeSignIn } from '@/lib/ce/signin/use-sign-in'

vi.mock('@/lib/edition', async () => await import('@/community/lib/edition'))
vi.mock('@/app/settings/account/[tab]/edition', async () => await import('@/community/app/settings/account/[tab]/edition'))

// Every dynamically imported tab collapses to one identifiable stub, as in the Cloud page's own test.
vi.mock('next/dynamic', () => ({ default: () => () => <div data-testid="tab-content">tab</div> }))
const nav = vi.hoisted(() => ({ tab: 'profile', replace: vi.fn() }))
vi.mock('next/navigation', () => ({ useParams: () => ({ tab: nav.tab }), useRouter: () => ({ replace: nav.replace }) }))

// The sheet's frame draws the horizon and reads the window's width: here only what stands in the form matters.
vi.mock('@/components/ce/signin/sheet', () => ({
  SheetFrame: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SheetTitle: ({ title }: { title: string }) => <h1>{title}</h1>,
  SheetError: ({ children }: { children: ReactNode }) => <p role="alert">{children}</p>,
  QuietLink: ({ children }: { children: ReactNode }) => <p>{children}</p>,
}))

import { hasFeature } from '@/lib/edition'
import { SETTINGS_PAGES } from '@/components/settings/nav'
import AccountSettingsTabPage from '@/app/settings/account/[tab]/page'
import { SignInSheet } from '@/components/ce/signin/signin'

beforeEach(() => {
  nav.tab = 'profile'
  nav.replace.mockClear()
})
afterEach(cleanup)

function signIn(): CeSignIn {
  return {
    email: '',
    setEmail: vi.fn(),
    password: '',
    setPassword: vi.fn(),
    showPassword: false,
    setShowPassword: vi.fn(),
    loading: false,
    error: null,
    setError: vi.fn(),
    handleLogin: vi.fn(),
    passkeyLoading: false,
    handlePasskeyLogin: vi.fn(),
    show2FA: false,
    setShow2FA: vi.fn(),
    totpCode: '',
    setTotpCode: vi.fn(),
    useRecoveryCode: false,
    setUseRecoveryCode: vi.fn(),
    submitCode: vi.fn(),
    totpInputRef: { current: null },
    headingRef: { current: null },
    signedIn: false,
  }
}

describe('the Community Edition sends no email', () => {
  it('has no email feature and no Notifications page in Settings', () => {
    expect(hasFeature('email')).toBe(false)
    expect(SETTINGS_PAGES.map((page) => page.key)).not.toContain('notifications')
    expect(SETTINGS_PAGES.map((page) => page.key)).toContain('account')
  })

  it.each(['notifications', 'security-alerts'])('sends /settings/account/%s to Account', (tab) => {
    nav.tab = tab
    render(<AccountSettingsTabPage />)
    expect(nav.replace).toHaveBeenCalledWith('/settings/account/profile')
    expect(screen.queryByTestId('tab-content')).toBeNull()
  })

  it('keeps Account itself', () => {
    render(<AccountSettingsTabPage />)
    expect(screen.getByTestId('tab-content')).toBeInTheDocument()
    expect(nav.replace).not.toHaveBeenCalled()
  })

  it("signs in with no reset link: the form's last line says to ask the server's admin", () => {
    const { container } = render(<SignInSheet s={signIn()} />)
    expect(container.querySelector('a[href="/forgot-password"]')).toBeNull()
    expect(screen.queryByText('Forgot password?')).toBeNull()
    const line = container.querySelector('[data-si-forgot]')
    expect(line?.textContent).toBe("Forgot your password? Ask your server's admin to reset it.")
    expect(line?.className).toBe('text-center text-sm text-neutral-400')
  })
})
