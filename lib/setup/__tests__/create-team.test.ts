import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'

// The one create-and-move sequence both "Create a team" screens run (lib/setup/create-team.ts), and the new screen's
// slugs: always one the server accepts, and a taken one tried again with a suffix, since nobody ever sees it.

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams('plan=business') }))
const login = vi.fn()
vi.mock('@/lib/auth/context', () => ({
  useAuth: () => ({ user: { id: 'u1', email: 'qa@example.com', totp_enabled: false, org_id: 'o-old' }, login }),
}))
const setOrg = vi.fn()
const completeStep = vi.fn()
vi.mock('@/lib/setup/context', () => ({ useSetup: () => ({ setOrg, completeStep }) }))
const clear = vi.fn()
vi.mock('@/lib/swr/org-switch', () => ({ useClearOrgScopedCaches: () => () => clear() }))
const activateTeam = vi.fn()
vi.mock('@/lib/auth/switchOrganization', () => ({ activateTeam: (id: string) => activateTeam(id) }))
const getMe = vi.fn()
vi.mock('@/lib/api/me', () => ({
  getMe: () => getMe(),
  teamRole: (me: { teams: { id: string; role: string }[] }, id: string) => me.teams.find((t) => t.id === id)?.role ?? null,
}))
const createOrganization = vi.fn()
vi.mock('@/lib/api/organization', () => ({ createOrganization: (n: string, s: string) => createOrganization(n, s) }))
const apiRequest = vi.fn()
vi.mock('@/lib/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  default: (path: string) => apiRequest(path),
}))
const trackWelcomeWorkspaceCreated = vi.fn()
vi.mock('@/lib/welcomeAnalytics', () => ({ trackWelcomeWorkspaceCreated: (b: boolean) => trackWelcomeWorkspaceCreated(b) }))
vi.mock('@/lib/utils/logger', () => ({ logger: { error: vi.fn() } }))

import { slugFromName, teamSlug, useCreateTeam, withSuffix } from '../create-team'
import { ApiError } from '@/lib/api/client'

const taken = () => new ApiError('Conflict', 409, { error: 'That address is already taken.' })

beforeEach(() => {
  for (const f of [login, setOrg, completeStep, clear, activateTeam, getMe, createOrganization, apiRequest, trackWelcomeWorkspaceCreated]) f.mockReset()
  activateTeam.mockResolvedValue(undefined)
  clear.mockResolvedValue(undefined)
  getMe.mockResolvedValue({ teams: [{ id: 'o-new', role: 'owner' }] })
  apiRequest.mockResolvedValue({ id: 'u1', email: 'qa@example.com', totp_enabled: false })
})

describe('the slugs', () => {
  it("are today's for an ordinary name", () => {
    expect(slugFromName('Acme Labs')).toBe('acme-labs')
    expect(teamSlug('Acme Labs')).toBe('acme-labs')
  })
  it('stay inside the server rule: 3 to 30 characters, no hyphen at the ends', () => {
    for (const name of ['Ab', 'Ü', '!!', 'A very long team name that goes on and on and on', 'Sam - the team -', 'münchen ölbau']) {
      const slug = teamSlug(name)
      expect(slug, name).toMatch(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/)
      expect(slug.length, name).toBeGreaterThanOrEqual(3)
      expect(slug.length, name).toBeLessThanOrEqual(30)
    }
    expect(teamSlug('Ab')).toBe('my-team')
  })
  it('take a four-character suffix inside the 30', () => {
    let i = 0
    const digits = [0.0, 0.5, 0.99, 0.1]
    expect(withSuffix('acme', () => digits[i++])).toBe('acme-0iz3')
    const long = withSuffix('a'.repeat(30), () => 0)
    expect(long.length).toBeLessThanOrEqual(30)
    expect(long).toMatch(/^a+-0000$/)
  })
})

describe('useCreateTeam', () => {
  it('creates, makes the team active, reads the role from Pulse, and empties the caches, in that order', async () => {
    createOrganization.mockResolvedValue({ id: 'o-new', name: 'Acme' })
    const order: string[] = []
    for (const [name, f] of [['create', createOrganization], ['activate', activateTeam], ['me', getMe], ['clear', clear]] as const) {
      const was = f.getMockImplementation()
      f.mockImplementation((...a: unknown[]) => {
        order.push(name)
        return was?.(...a)
      })
    }
    const { result } = renderHook(() => useCreateTeam())
    const org = await result.current('  Acme  ')
    expect(org.id).toBe('o-new')
    expect(createOrganization).toHaveBeenCalledWith('Acme', 'acme')
    expect(order).toEqual(['create', 'activate', 'me', 'clear'])
    expect(login).toHaveBeenCalledWith(expect.objectContaining({ org_id: 'o-new', role: 'owner' }))
    expect(setOrg).toHaveBeenCalledWith('o-new', 'Acme')
    expect(completeStep).toHaveBeenCalledWith('org')
    expect(trackWelcomeWorkspaceCreated).toHaveBeenCalledWith(true)
  })

  it("keeps today's form exactly: one try, and a taken address is the server's word", async () => {
    createOrganization.mockRejectedValueOnce(taken())
    const { result } = renderHook(() => useCreateTeam())
    await expect(result.current('Acme')).rejects.toBeInstanceOf(ApiError)
    expect(createOrganization).toHaveBeenCalledTimes(1)
    expect(activateTeam).not.toHaveBeenCalled()
  })

  it('tries a taken address again with a suffix on the new screen, and goes on with the first that is free', async () => {
    createOrganization.mockRejectedValueOnce(taken()).mockRejectedValueOnce(taken()).mockResolvedValueOnce({ id: 'o-new', name: 'Acme' })
    const { result } = renderHook(() => useCreateTeam({ slugs: 'robust' }))
    await result.current('Acme')
    expect(createOrganization).toHaveBeenCalledTimes(3)
    expect(createOrganization.mock.calls[0]).toEqual(['Acme', 'acme'])
    expect(createOrganization.mock.calls[1][1]).toMatch(/^acme-[a-z0-9]{4}$/)
    expect(createOrganization.mock.calls[2][1]).toMatch(/^acme-[a-z0-9]{4}$/)
    expect(activateTeam).toHaveBeenCalledWith('o-new')
  })

  it('gives up after three more tries, and never tries again for any other refusal', async () => {
    createOrganization.mockRejectedValue(taken())
    const { result } = renderHook(() => useCreateTeam({ slugs: 'robust' }))
    await expect(result.current('Acme')).rejects.toBeInstanceOf(ApiError)
    expect(createOrganization).toHaveBeenCalledTimes(4)

    createOrganization.mockReset()
    createOrganization.mockRejectedValue(new ApiError('Bad Request', 400, { error: 'Name must be between 2 and 50 characters.' }))
    await expect(result.current('Acme')).rejects.toBeInstanceOf(ApiError)
    expect(createOrganization).toHaveBeenCalledTimes(1)
    expect(activateTeam).not.toHaveBeenCalled()
  })

  it('leaves the role unknown when /me fails, never a guess', async () => {
    createOrganization.mockResolvedValue({ id: 'o-new', name: 'Acme' })
    getMe.mockRejectedValueOnce(new Error('network'))
    const { result } = renderHook(() => useCreateTeam({ slugs: 'robust' }))
    await result.current('Acme')
    expect(login).toHaveBeenCalledWith(expect.objectContaining({ org_id: 'o-new', role: undefined }))
  })
})
