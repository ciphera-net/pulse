// Settings → Team in the Community Edition: the server's admin resets a person's password from their row (since
// 10-12-2026: the edition sends no email, so a person who forgot theirs asks the admin). Its build swaps the Team page's
// seam for its community/ copy; this file does the same, against the real SWR, the real People section and the real
// community password check, with the API client, the session and Facet's controls stood in.
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { SWRConfig } from 'swr'
import type { OrganizationMember } from '@/lib/api/organization'
import { ApiError } from '@/lib/api/client'

vi.mock('@/components/settings/pages/team/edition', async () => await import('@/community/components/settings/pages/team/edition'))
vi.mock('@/lib/auth/tessera/errors', async () => await import('@/community/lib/auth/tessera/errors'))

const h = vi.hoisted(() => ({
  admin: true,
  calls: [] as { path: string; init?: RequestInit & { skipAuthRetry?: boolean } }[],
  reauth: null as null | (() => unknown),
  reset: null as null | (() => unknown),
}))
vi.mock('@/lib/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/client')>()
  const request = vi.fn(async (path: string, init?: RequestInit & { skipAuthRetry?: boolean }) => {
    h.calls.push({ path, init })
    if (path === '/auth/user/me') return { id: 'u-owner-0001', is_instance_admin: h.admin }
    if (path === '/auth/reauth') return h.reauth ? h.reauth() : { reauth_token: 'tok-1' }
    if (path.startsWith('/auth/admin/users/')) return h.reset ? h.reset() : { password: 'bpWCCrNWeeveq2dxYSfe' }
    throw new Error(`unexpected request ${path}`)
  })
  return { ...actual, default: request, authFetch: request }
})

const api = vi.hoisted(() => ({
  getOrganizationMembers: vi.fn(),
  getUserOrganizations: vi.fn(),
  getInviteLinks: vi.fn(),
  createInviteLink: vi.fn(),
  revokeInviteLink: vi.fn(),
  removeOrganizationMember: vi.fn(),
  changeMemberRole: vi.fn(),
  updateOrganization: vi.fn(),
}))
vi.mock('@/lib/api/organization', () => api)
vi.mock('@/lib/api/roles', () => ({ listRoles: vi.fn() }))

const session = vi.hoisted(() => ({ id: 'u-owner-0001' }))
vi.mock('@/lib/auth/context', () => ({
  useAuth: () => ({ user: { id: session.id, org_id: 'org-1', role: 'owner', display_name: 'Ada Lovelace' }, refresh: vi.fn() }),
}))
vi.mock('@/lib/auth/permissions', () => ({ useIsOwner: () => true, useIsAdminOrOwner: () => true, useCan: () => true }))
vi.mock('@/lib/hooks/useDisplayZone', () => ({ useDisplayZone: () => ({ mode: 'utc', zone: 'UTC', label: 'UTC' }) }))

// One teammate's name and address have reached this browser; the admin's is "Teammate" and the id.
vi.mock('@/components/settings/names/useNames', () => ({
  usePeopleNames: () => ({
    state: 'open',
    who: (id: string) =>
      id === 'u-owner-0001'
        ? { kind: 'you' }
        : id === 'u-member-0002'
          ? { kind: 'name', name: 'Sam Rivera', former: false, showId: false }
          : { kind: 'teammate' },
    lineFor: () => null,
  }),
}))
vi.mock('@/components/settings/names/useEmails', () => ({
  usePeopleEmails: () => ({ of: (id: string) => (id === 'u-member-0002' ? 'sam@example.com' : null), formerOf: () => null }),
}))

vi.mock('@ciphera-net/facet-hold', async () => (await import('@/lib/hold/__tests__/facetHoldStandIn')).facetHoldStandIn())
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('@ciphera-net/facet', () => ({
  cn: (...args: unknown[]) => args.flat().filter(Boolean).join(' '),
  toast,
  Button: ({ children, variant, size, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: string; size?: string }) => (
    <button data-variant={variant} data-size={size} {...props}>
      {children}
    </button>
  ),
  Input: (props: React.InputHTMLAttributes<HTMLInputElement>) => <input {...props} />,
  Select: () => null,
  Modal: ({ isOpen, title, children }: { isOpen: boolean; title?: React.ReactNode; children: React.ReactNode }) =>
    isOpen ? (
      <div role="dialog" data-facet-modal="">
        <h3>{title}</h3>
        {children}
      </div>
    ) : null,
}))

import { PeopleSection } from '../PeopleSection'
import { resetFailureLine } from '@/components/ce/team/ResetPasswordDialog'
import { InvalidCredentialsError } from '@/community/lib/auth/tessera/errors'

const PASSWORD = 'bpWCCrNWeeveq2dxYSfe'
const MEMBERS: OrganizationMember[] = [
  { organization_id: 'org-1', user_id: 'u-member-0002', role: 'member', joined_at: '2026-09-22T10:00:00Z' },
  { organization_id: 'org-1', user_id: 'u-owner-0001', role: 'owner', joined_at: '2026-02-01T10:00:00Z' },
  { organization_id: 'org-1', user_id: 'u-admin-0003', role: 'admin', joined_at: '2026-04-05T10:00:00Z' },
]
const writeText = vi.fn()

function mount() {
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <PeopleSection alone={false} />
    </SWRConfig>,
  )
}
const personRow = (role: string) => document.querySelector(`[data-team-role="${role}"]`) as HTMLElement
const rowButtons = (row: HTMLElement) => within(row).getAllByRole('button').map((b) => [b.textContent, (b as HTMLButtonElement).disabled])
const peopleReady = () => waitFor(() => expect(personRow('member')).not.toBeNull())
const asked = (prefix: string) => h.calls.filter((c) => c.path.startsWith(prefix))

/** Opens Sam's reset, types the admin's password and holds. */
async function holdForSam(adminPassword = 'admin-pw') {
  fireEvent.click(await within(personRow('member')).findByRole('button', { name: "Reset Sam Rivera's password, u-member" }))
  const dialog = screen.getByRole('dialog')
  fireEvent.change(within(dialog).getByLabelText('Your password'), { target: { value: adminPassword } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Hold to reset' }))
  return dialog
}

beforeEach(() => {
  h.admin = true
  h.calls = []
  h.reauth = null
  h.reset = null
  api.getOrganizationMembers.mockReset().mockResolvedValue(MEMBERS)
  api.getUserOrganizations.mockReset().mockResolvedValue([])
  api.getInviteLinks.mockReset().mockResolvedValue([])
  toast.success.mockReset()
  toast.error.mockReset()
  writeText.mockReset().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
})
afterEach(() => cleanup())

describe('Reset password on Team, in the Community Edition', () => {
  it("is not on anyone's row unless the server says the person signed in is its admin", async () => {
    h.admin = false
    mount()
    await peopleReady()
    await waitFor(() => expect(asked('/auth/user/me')).toHaveLength(1))
    expect(screen.queryByRole('button', { name: /Reset/ })).toBeNull()
    expect(rowButtons(personRow('member'))).toEqual([
      ['Change role', false],
      ['Remove', false],
    ])
  })

  it("is on every row for the server's admin, before Change role, and dimmed on the admin's own row", async () => {
    mount()
    await peopleReady()
    await waitFor(() => expect(within(personRow('member')).getAllByRole('button')).toHaveLength(3))
    expect(rowButtons(personRow('owner'))).toEqual([
      ['Reset password', true],
      ['Change role', true],
      ['Remove', true],
    ])
    expect(rowButtons(personRow('member'))).toEqual([
      ['Reset password', false],
      ['Change role', false],
      ['Remove', false],
    ])
    // The button carries the person's name and id for a screen reader, as Remove does; your own is plain.
    expect(within(personRow('member')).getByRole('button', { name: "Reset Sam Rivera's password, u-member" })).toBeInTheDocument()
    expect(within(personRow('admin')).getByRole('button', { name: "Reset Teammate u-admin-'s password" })).toBeInTheDocument()
    expect(within(personRow('owner')).getByRole('button', { name: 'Reset password' })).toBeDisabled()
    // The same size and look as Change role.
    const [reset, change] = within(personRow('member')).getAllByRole('button')
    expect([reset.getAttribute('data-variant'), reset.getAttribute('data-size')]).toEqual([change.getAttribute('data-variant'), change.getAttribute('data-size')])
  })

  it('asks for the admin\'s own password in the hold dialog, with the person\'s row and its words', async () => {
    mount()
    await peopleReady()
    fireEvent.click(await within(personRow('member')).findByRole('button', { name: "Reset Sam Rivera's password, u-member" }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('heading')).toHaveTextContent("Reset Sam Rivera's password?")
    expect(dialog).toHaveTextContent(
      'Sam Rivera is signed out on every device, and the old password stops working. You get a new password to give Sam Rivera, who can change it in Account.',
    )
    // The person row, as Remove's dialog draws it.
    const person = dialog.querySelector('[data-tn-person]') as HTMLElement
    expect(person).toHaveTextContent('Sam Rivera')
    expect(person).toHaveTextContent('sam@example.com')
    expect(person).toHaveTextContent('Member')
    const field = within(dialog).getByLabelText('Your password')
    expect(field).toHaveAttribute('type', 'password')
    expect(field).toHaveAttribute('autocomplete', 'current-password')
    expect(dialog).toHaveTextContent("Required to confirm it's you.")
    // The key where Remove has its icon, in the destructive colour of a hold dialog's title.
    expect(dialog.querySelector('[data-kit-icon="heading"]')?.className).toContain('text-destructive')
    const hold = within(dialog).getByRole('button', { name: 'Hold to reset' })
    expect(hold).toBeDisabled()
    fireEvent.change(field, { target: { value: 'admin-pw' } })
    expect(hold).not.toBeDisabled()
    // Nothing is asked of the server until the hold.
    expect(asked('/auth/reauth')).toEqual([])
  })

  it('checks the password for this change, resets, and then shows the new password once, with Copy and Done', async () => {
    mount()
    await peopleReady()
    await holdForSam()
    const shown = await screen.findByText(PASSWORD)
    // The password check for the purpose "apw", then the reset with its token, neither retried by a session refresh (a
    // wrong password's 401 sent again would count twice in the sign-in limit).
    expect(asked('/auth/reauth')).toEqual([
      {
        path: '/auth/reauth',
        init: { method: 'POST', body: JSON.stringify({ password: 'admin-pw', purpose: 'apw' }), skipAuthRetry: true },
      },
    ])
    expect(asked('/auth/admin/')).toEqual([
      {
        path: '/auth/admin/users/u-member-0002/password',
        init: { method: 'POST', body: JSON.stringify({ reauth_token: 'tok-1' }), skipAuthRetry: true },
      },
    ])
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('heading')).toHaveTextContent("Sam Rivera's new password")
    expect(dialog).toHaveTextContent(
      'Give it to Sam Rivera yourself. Sam Rivera signs in with it and can change it in Account. Pulse shows it only this once.',
    )
    expect(dialog.querySelector('[data-tn-person]')).toHaveTextContent('Sam Rivera')
    // The key in Pulse's orange here: nothing is being taken away.
    expect(dialog.querySelector('[data-kit-icon="heading"]')?.className).toContain('text-primary')
    expect(shown.className).toContain('font-mono')
    // The hold dialog is gone: one button, Done, besides Copy.
    expect(within(dialog).queryByRole('button', { name: /Hold/ })).toBeNull()
    expect(within(dialog).getAllByRole('button').map((b) => b.textContent)).toEqual(['Copy', 'Done'])

    fireEvent.click(within(dialog).getByRole('button', { name: 'Copy' }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Password copied'))
    expect(writeText).toHaveBeenCalledWith(PASSWORD)

    fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByText(PASSWORD)).toBeNull()
    // Opened again, it starts over: the confirm, an empty field, no password from before.
    fireEvent.click(within(personRow('member')).getByRole('button', { name: "Reset Sam Rivera's password, u-member" }))
    const again = screen.getByRole('dialog')
    expect(within(again).getByRole('heading')).toHaveTextContent("Reset Sam Rivera's password?")
    expect(within(again).getByLabelText('Your password')).toHaveValue('')
    expect(screen.queryByText(PASSWORD)).toBeNull()
  })

  it('says a wrong password as the email change does, and keeps the dialog open with the field emptied', async () => {
    h.reauth = () => {
      throw new ApiError('Session expired', 401, { code: 'wrong_password', error: 'The password is not right.' })
    }
    mount()
    await peopleReady()
    const dialog = await holdForSam('not-it')
    await waitFor(() => expect(within(dialog).getByRole('alert')).toHaveTextContent("That password didn't match. Nothing changed."))
    expect(screen.getByRole('dialog')).toBe(dialog)
    expect(within(dialog).getByLabelText('Your password')).toHaveValue('')
    expect(asked('/auth/admin/')).toEqual([])
    expect(toast.error).not.toHaveBeenCalled()
  })

  it.each([
    ['the reset', 'reset'],
    ['the password check', 'reauth'],
  ] as const)('says too many tries when %s is refused for them', async (_what, step) => {
    const tooMany = () => {
      throw new ApiError('Too many requests', 429, { code: 'too_many_attempts' })
    }
    if (step === 'reset') h.reset = tooMany
    else h.reauth = tooMany
    mount()
    await peopleReady()
    const dialog = await holdForSam()
    await waitFor(() => expect(within(dialog).getByRole('alert')).toHaveTextContent('Too many tries. Wait a few minutes, then try again.'))
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('says any other failure in a toast, and the dialog stays for another try', async () => {
    h.reset = () => {
      throw new ApiError('Server error', 500, { code: 'internal' })
    }
    mount()
    await peopleReady()
    const dialog = await holdForSam()
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Couldn't reset the password. Try again."))
    expect(within(dialog).queryByRole('alert')).toBeNull()
    expect(screen.getByRole('dialog')).toBe(dialog)
    expect(screen.queryByText(PASSWORD)).toBeNull()
  })

  it('never shows an answer without a password as one', async () => {
    h.reset = () => ({})
    mount()
    await peopleReady()
    await holdForSam()
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Couldn't reset the password. Try again."))
    expect(screen.getByRole('dialog')).toHaveTextContent("Reset Sam Rivera's password?")
  })

  it('says a refused copy, and the password stays on screen to copy by hand', async () => {
    writeText.mockRejectedValue(new Error('denied'))
    mount()
    await peopleReady()
    await holdForSam()
    await screen.findByText(PASSWORD)
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Copy' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Couldn't copy the password. Select it and copy it by hand."))
    expect(screen.getByText(PASSWORD)).toBeInTheDocument()
  })
})

describe('resetFailureLine', () => {
  it('words a wrong password and too many tries, and leaves everything else to a toast', () => {
    expect(resetFailureLine(new InvalidCredentialsError())).toBe("That password didn't match. Nothing changed.")
    expect(resetFailureLine(new ApiError('x', 429))).toBe('Too many tries. Wait a few minutes, then try again.')
    expect(resetFailureLine(new ApiError('x', 401, { code: 'reauth_required' }))).toBeNull()
    expect(resetFailureLine(new ApiError('x', 404))).toBeNull()
    expect(resetFailureLine(new Error('The server did not answer a new password.'))).toBeNull()
  })
})
