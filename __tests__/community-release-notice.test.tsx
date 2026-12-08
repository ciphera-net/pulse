// @vitest-environment jsdom
/**
 * The Community Edition's release notice (community/components/whats-new/release-notice.ts; plan §18, block 6 A).
 * What these pin:
 * - only the server's admins ask GET /api/v1/ce/update: anyone else's browser never sends a request the server
 *   refuses (the person's own record says who is an admin);
 * - a notice exists only for a newer release, its version reads without a "v", and only an https link to its notes is
 *   kept.
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { SWRConfig } from 'swr'

const calls: string[] = []
const answers: Record<string, unknown> = {}
vi.mock('@/lib/api/client', () => ({
  default: vi.fn(async (path: string) => {
    calls.push(path)
    if (!(path in answers)) throw new Error(`unexpected request ${path}`)
    return answers[path]
  }),
}))
const auth = { user: { id: 'u1' } as { id: string } | null }
vi.mock('@/lib/auth/context', () => ({ useAuth: () => auth }))

import {
  CHANGELOG_FALLBACK_URL,
  toReleaseNotice,
  useReleaseNotice,
  type CeUpdate,
} from '../community/components/whats-new/release-notice'

const update = (over: Partial<CeUpdate> = {}): CeUpdate => ({
  current_version: '1.0.0',
  latest_version: 'v1.1.0',
  update_available: true,
  security: false,
  release_url: 'https://github.com/ciphera-net/pulse-ce/releases/tag/v1.1.0',
  checked_at: '2027-01-04T03:00:00Z',
  checks_on: true,
  ...over,
})

function Probe() {
  const notice = useReleaseNotice()
  return <span data-testid="notice">{notice ? JSON.stringify(notice) : 'none'}</span>
}
const show = () =>
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <Probe />
    </SWRConfig>,
  )

beforeEach(() => {
  calls.length = 0
  for (const k of Object.keys(answers)) delete answers[k]
  auth.user = { id: 'u1' }
})
afterEach(() => cleanup())

describe('toReleaseNotice', () => {
  it('is a notice only for a newer release', () => {
    expect(toReleaseNotice(undefined)).toBeNull()
    expect(toReleaseNotice(update({ update_available: false }))).toBeNull()
    expect(toReleaseNotice(update({ latest_version: '' }))).toBeNull()
  })

  it('reads the version without its "v", keeps the kind and an https link to the notes only', () => {
    expect(toReleaseNotice(update())).toEqual({
      version: '1.1.0',
      security: false,
      releaseUrl: 'https://github.com/ciphera-net/pulse-ce/releases/tag/v1.1.0',
    })
    expect(toReleaseNotice(update({ security: true }))?.security).toBe(true)
    expect(toReleaseNotice(update({ release_url: 'http://example.com/notes' }))?.releaseUrl).toBeNull()
    expect(toReleaseNotice(update({ release_url: 'javascript:alert(1)' }))?.releaseUrl).toBeNull()
    expect(toReleaseNotice(update({ release_url: '' }))?.releaseUrl).toBeNull()
  })
})

describe('useReleaseNotice', () => {
  it("asks the server's admins, and shows the release", async () => {
    answers['/auth/user/me'] = { id: 'u1', is_instance_admin: true }
    answers['/ce/update'] = update()
    show()
    await waitFor(() => expect(screen.getByTestId('notice').textContent).toContain('"version":"1.1.0"'))
    expect(calls).toEqual(['/auth/user/me', '/ce/update'])
  })

  it('never asks for the notice for anyone else', async () => {
    answers['/auth/user/me'] = { id: 'u1', is_instance_admin: false }
    show()
    await waitFor(() => expect(calls).toEqual(['/auth/user/me']))
    // Give a second request every chance to be sent.
    await new Promise((r) => setTimeout(r, 30))
    expect(calls).toEqual(['/auth/user/me'])
    expect(screen.getByTestId('notice').textContent).toBe('none')
  })

  it('asks nothing while nobody is signed in', async () => {
    auth.user = null
    show()
    await new Promise((r) => setTimeout(r, 30))
    expect(calls).toEqual([])
    expect(screen.getByTestId('notice').textContent).toBe('none')
  })

  it('shows nothing when the server has heard of no newer release', async () => {
    answers['/auth/user/me'] = { id: 'u1', is_instance_admin: true }
    answers['/ce/update'] = update({ update_available: false, latest_version: '1.0.0' })
    show()
    await waitFor(() => expect(calls).toEqual(['/auth/user/me', '/ce/update']))
    expect(screen.getByTestId('notice').textContent).toBe('none')
  })
})

describe("the Community Edition's changelog", () => {
  it('is the release repository, never Cloud\'s changelog', () => {
    expect(CHANGELOG_FALLBACK_URL).toBe('https://github.com/ciphera-net/pulse-ce/releases')
  })
})
