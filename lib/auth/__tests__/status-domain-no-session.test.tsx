import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'

/**
 * A status page served on a site's own domain makes no session read (R25; lib/status-domain.ts).
 *
 * There is no session to find there (Pulse's session cookies belong to Pulse's own host), and the domain answers every
 * server action with 404 (middleware.ts, statusDomainResponse). Next's action client never reads that body, so the read
 * stayed open in the browser and the customer's domain logged a failed load (measured 11-12-2026). The same page on
 * Pulse's own host, and every other route, still reads the session.
 *
 * Renders the real provider with its collaborators stubbed at the module edge (as stored-user-no-pii.test.tsx does);
 * the route is switched per test.
 */
const route = vi.hoisted(() => ({ pathname: '/', segments: [] as string[] }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => route.pathname,
  useSelectedLayoutSegments: () => route.segments,
}))
vi.mock('swr', () => ({ useSWRConfig: () => ({ mutate: vi.fn() }) }))
vi.mock('@/lib/api/client', () => ({
  default: vi.fn(async () => ({ id: 'u1', email: '', totp_enabled: false })),
  setAccessToken: vi.fn(),
  setRefreshHandler: vi.fn(),
  setActiveTeam: vi.fn(),
  getActiveTeam: vi.fn(() => null),
  setTeamRecoveryHandler: vi.fn(),
  markTeamResolved: vi.fn(),
}))
vi.mock('@ciphera-net/facet', () => ({
  LoadingOverlay: () => null,
  SessionExpiryWarning: () => null,
  useSessionSync: vi.fn(),
  useSessionRefresh: () => ({
    showExpiredModal: false,
    refreshWithMutex: vi.fn(),
    refreshDetailed: vi.fn(async () => ({ ok: false, transient: false })),
  }),
}))
vi.mock('@/app/actions/auth', () => ({
  logoutAction: vi.fn(async () => ({ revoked: true })),
  getSessionAction: vi.fn(async () => null),
  setActiveTeamAction: vi.fn(),
}))
vi.mock('@/lib/api/organization', () => ({
  getUserOrganizations: vi.fn(async () => []),
  getOrganization: vi.fn(),
  ensureDefaultOrganization: vi.fn(),
}))
vi.mock('@/lib/auth/switchOrganization', () => ({ activateTeam: vi.fn(), switchOrganizationSession: vi.fn() }))
vi.mock('@/lib/api/me', () => ({ getMe: vi.fn(), pickActiveTeam: vi.fn(), teamRole: vi.fn() }))
vi.mock('@/lib/api/sites', () => ({ listSites: vi.fn(async () => []) }))
vi.mock('@/lib/auth/vault-store', () => ({ forgetVaultKeys: vi.fn(), loadVaultKey: vi.fn(async () => null) }))
vi.mock('@/lib/auth/vault-restore', () => ({ openVaultWithKey: vi.fn() }))
vi.mock('@/lib/utils/storage-cleanup', () => ({ cleanupStaleStorage: vi.fn() }))
vi.mock('@/lib/api/oauth-store', () => ({ forgetAllPendingAuth: vi.fn() }))
vi.mock('@/lib/utils/clientEvents', () => ({ reportClientEvent: vi.fn() }))

import { getSessionAction } from '@/app/actions/auth'
import { AuthProvider, useAuth } from '@/lib/auth/context'

const read = vi.mocked(getSessionAction)

beforeEach(() => {
  localStorage.clear()
  read.mockClear()
})

async function settle(pathname: string, segments: string[]) {
  route.pathname = pathname
  route.segments = segments
  const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider })
  await waitFor(() => expect(result.current.loading).toBe(false))
  return result.current
}

describe('the session read on a status page', () => {
  it('is never made on a site\'s own domain (the visitor\'s `/`, the route a status page)', async () => {
    const auth = await settle('/', ['status', 'status.example.com'])
    expect(read).not.toHaveBeenCalled()
    expect(auth.user).toBeNull()
  })

  it('is made for the same page on Pulse\'s own host', async () => {
    await settle('/status/example.com', ['status', 'example.com'])
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('is made on every other route', async () => {
    await settle('/', [])
    expect(read).toHaveBeenCalledTimes(1)
  })
})
