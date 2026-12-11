// Account, Profile, in the Community Edition: the server sends no email, so a person changes their address at once,
// with their password (since 10-12-2026). Its build swaps Profile's seams for their community/ copies (the
// words, the vault stand-ins, the email change); this file does the same and reads what a person sees: the new address
// and one toast, with no link, no inbox and no change that waits.
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

vi.mock('@/components/settings/pages/account/profile-words', async () => await import('@/community/components/settings/pages/account/profile-words'))
vi.mock('@/lib/auth/vault-store', async () => await import('@/community/lib/auth/vault-store'))
vi.mock('@/lib/auth/vault-restore', async () => await import('@/community/lib/auth/vault-restore'))
vi.mock('@/lib/auth/tessera/opaque-unlock', async () => await import('@/community/lib/auth/tessera/opaque-unlock'))
vi.mock('@/lib/auth/tessera/errors', async () => await import('@/community/lib/auth/tessera/errors'))

const h = vi.hoisted(() => ({
  emailChange: vi.fn(),
  getPending: vi.fn(),
  refresh: vi.fn(),
  logout: vi.fn(),
  toastSuccess: vi.fn(),
}))
vi.mock('@/lib/auth/tessera/email-change', () => ({ performEmailChangeRequest: h.emailChange }))
vi.mock('@/lib/api/user', () => ({ getPendingEmailChange: h.getPending, cancelEmailChange: vi.fn(), resendEmailChangeLink: vi.fn() }))
vi.mock('@/lib/auth/context', () => ({
  useAuth: () => ({ user: { id: 'u-1', org_id: 'o-1', email: 'old@example.com', display_name: 'Ada' }, refresh: h.refresh, logout: h.logout }),
}))
vi.mock('@/lib/api/avatar', () => ({ regenerateAvatarSeed: vi.fn() }))
vi.mock('@/lib/team-names/hooks', () => ({ useTeamNames: () => ({ state: 'open' }), useTeamNamesActions: () => null }))
vi.mock('@/components/settings/names/account', () => ({ CannotOpenRow: () => null, ResetDialog: () => null, TooLongLine: () => null }))
vi.mock('@/components/settings/SettingsSaveBar', () => ({ default: () => null }))
vi.mock('@ciphera-net/facet-avatar', () => ({ Avatar: () => <span data-testid="avatar" />, personAvatarSeed: () => 'seed' }))
vi.mock('@phosphor-icons/react', () => new Proxy({}, { get: (_t, prop) => (prop === 'then' ? undefined : () => null), has: () => true }))
vi.mock('@ciphera-net/facet', () => ({
  cn: (...args: unknown[]) => args.filter(Boolean).join(' '),
  Button: ({
    children,
    isLoading,
    variant,
    size,
    ...props
  }: React.ButtonHTMLAttributes<HTMLButtonElement> & { isLoading?: boolean; variant?: string; size?: string }) => (
    <button data-variant={variant} data-size={size} data-loading={isLoading ? '' : undefined} {...props}>
      {children}
    </button>
  ),
  Input: (props: React.InputHTMLAttributes<HTMLInputElement>) => <input {...props} />,
  toast: { success: h.toastSuccess, error: vi.fn() },
}))

import ProfileSection from '../ProfileSection'

beforeEach(() => {
  h.emailChange.mockReset()
  h.getPending.mockReset()
  h.refresh.mockReset()
  h.logout.mockReset()
  h.toastSuccess.mockReset()
})

describe('Profile in the Community Edition', () => {
  it('says the change needs the password only, and asks about no waiting change', () => {
    render(<ProfileSection />)
    expect(screen.getByText('Changing it needs your password. The owners and admins of your teams see it too.')).toBeInTheDocument()
    expect(screen.getByText('old@example.com')).toBeInTheDocument()
    expect(h.getPending).not.toHaveBeenCalled()
  })

  it('changes the address at once: the new address on the row and one toast, with no link and nothing waiting', async () => {
    h.emailChange.mockResolvedValue({ kind: 'changed', email: 'new@example.com' })
    render(<ProfileSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Change email' }))
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'New@Example.com' } })
    fireEvent.change(screen.getByLabelText('Your password'), { target: { value: 'pw' } })
    expect(screen.queryByRole('button', { name: 'Send link' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Change email' }))
    await waitFor(() => expect(h.emailChange).toHaveBeenCalledWith({ newEmail: 'New@Example.com', password: 'pw' }))
    // The row shows the address the server answered, not the one typed.
    expect(await screen.findByText('new@example.com')).toBeInTheDocument()
    expect(h.toastSuccess).toHaveBeenCalledWith('Your email address is now new@example.com.')
    // The server keeps the session that made the change (every other one ends), so this page stays signed in: it reads
    // the session again for the new address and never signs out.
    expect(h.refresh).toHaveBeenCalled()
    expect(h.logout).not.toHaveBeenCalled()
    expect(screen.queryByText(/link/i)).toBeNull()
    expect(screen.queryByText(/inbox/i)).toBeNull()
    expect(document.querySelector('[data-account-email-pending]')).toBeNull()
    expect(h.getPending).not.toHaveBeenCalled()
  })
})
