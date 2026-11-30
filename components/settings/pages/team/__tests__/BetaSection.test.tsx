// The Beta section's caption (Settings → Team): it names the betas /me lists (pulse-backend's
// internal/features/betas.json), in /me's order, and leaves that sentence out when /me names none it can read. Against
// the real SWR, the real kit and the real useBetas; the API, the session, the permission hook and Facet's controls are
// stood in.
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import { SWRConfig } from 'swr'

const api = vi.hoisted(() => ({ getOrganization: vi.fn(), setBetaFeatures: vi.fn() }))
vi.mock('@/lib/api/organization', () => api)

const getMe = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api/me', () => ({ getMe }))

const session = vi.hoisted(() => ({ role: 'owner' as 'owner' | 'admin' | 'member' }))
vi.mock('@/lib/auth/context', () => ({ useAuth: () => ({ user: { id: 'u-1', org_id: 'org-1', role: session.role } }) }))
vi.mock('@/lib/auth/permissions', () => ({ useIsAdminOrOwner: () => session.role !== 'member' }))

vi.mock('@ciphera-net/facet-hold', async () => (await import('@/lib/hold/__tests__/facetHoldStandIn')).facetHoldStandIn())
vi.mock('@ciphera-net/facet', () => ({
  cn: (...args: unknown[]) => args.flat().filter(Boolean).join(' '),
  toast: { success: vi.fn(), error: vi.fn() },
  Button: (props: React.ButtonHTMLAttributes<HTMLButtonElement>) => <button {...props} />,
  Toggle: ({ checked, onChange, disabled, ...props }: { checked: boolean; onChange: () => void; disabled?: boolean; 'aria-label'?: string }) => (
    <button role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange()} aria-label={props['aria-label']} />
  ),
}))

import { BetaSection } from '../BetaSection'

// pulse-backend's list, as /me names it (internal/features/betas.json).
const BETAS = [
  { flag: 'ga4-import', name: 'Google Analytics import' },
  { flag: 'yearly-summary', name: 'Yearly summary email' },
  { flag: 'send-to-developer', name: 'Email the script to your developer' },
  { flag: 'daily-summary', name: 'Daily summary email' },
  { flag: 'site-moments', name: 'Best day and milestone emails' },
  { flag: 'summary-lines', name: 'More in the weekly and monthly summaries' },
  { flag: 'barry-watchers', name: 'Changes Analyst noticed' },
]
const ALL_NAMED =
  'Now in beta: Google Analytics import, Yearly summary email, Email the script to your developer, Daily summary email, ' +
  'Best day and milestone emails, More in the weekly and monthly summaries, Changes Analyst noticed.'

const ORG = { id: 'org-1', name: 'Acme', slug: 'acme', created_at: '2026-01-01T00:00:00Z', onboarding_completed_at: null, beta_features_enabled: false }
const me = (over: Record<string, unknown> = {}) => ({ user_id: 'u-1', default_team_id: 'org-1', teams: [], ...over })

function mount({ alone = false } = {}) {
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <BetaSection alone={alone} />
    </SWRConfig>,
  )
}

// The row's caption: the only paragraph in the kit row.
const caption = () => document.querySelector('[data-kit-row] p')?.textContent ?? null

// The switch is drawn and /me has answered (or failed) with time to render: what the caption shows then is final.
async function settled() {
  await screen.findByRole('switch', { name: 'Use beta features' })
  await waitFor(() => expect(getMe).toHaveBeenCalled())
  await new Promise((r) => setTimeout(r, 30))
}

beforeEach(() => {
  api.getOrganization.mockReset().mockResolvedValue(ORG)
  api.setBetaFeatures.mockReset()
  getMe.mockReset()
  session.role = 'owner'
})
afterEach(() => cleanup())

describe('the Beta section caption', () => {
  it('names every beta /me lists, in its order, after the team line', async () => {
    getMe.mockResolvedValue(me({ betas: BETAS }))
    mount()
    await waitFor(() => expect(caption()).toBe(`For everyone in this team. ${ALL_NAMED}`))
  })

  it("follows /me's order, whatever it is", async () => {
    // Neither the file's order nor the alphabet's: only /me's order passes.
    getMe.mockResolvedValue(me({ betas: [BETAS[6], BETAS[0], BETAS[4]] }))
    mount()
    await waitFor(() =>
      expect(caption()).toBe(
        'For everyone in this team. Now in beta: Changes Analyst noticed, Google Analytics import, Best day and milestone emails.',
      ),
    )
  })

  it('leaves the sentence out when /me has no betas (an older backend), and draws the rest as before', async () => {
    getMe.mockResolvedValue(me())
    mount()
    await settled()
    expect(caption()).toBe('For everyone in this team.')
    expect(screen.getByRole('switch', { name: 'Use beta features' })).not.toBeDisabled()
  })

  it('leaves the sentence out when /me lists no beta', async () => {
    getMe.mockResolvedValue(me({ betas: [] }))
    mount()
    await settled()
    expect(caption()).toBe('For everyone in this team.')
  })

  it('leaves the sentence out when /me fails', async () => {
    getMe.mockRejectedValue(new Error('boom'))
    mount()
    await settled()
    expect(caption()).toBe('For everyone in this team.')
  })

  it('names none of a list it cannot read, rather than part of it', async () => {
    for (const betas of [[BETAS[0], { flag: 'barry-watchers' }], [BETAS[0], null], { 'ga4-import': 'Google Analytics import' }]) {
      getMe.mockReset().mockResolvedValue(me({ betas }))
      mount()
      await settled()
      expect(caption(), JSON.stringify(betas)).toBe('For everyone in this team.')
      cleanup()
    }
  })

  it('tells somebody alone only the betas', async () => {
    getMe.mockResolvedValue(me({ betas: BETAS }))
    mount({ alone: true })
    await waitFor(() => expect(caption()).toBe(ALL_NAMED))
  })

  it('tells a member the betas, then who can change the switch', async () => {
    session.role = 'member'
    getMe.mockResolvedValue(me({ betas: BETAS }))
    mount()
    await waitFor(() => expect(caption()).toBe(`For everyone in this team. ${ALL_NAMED} Only the owner or an admin can change this.`))
    expect(screen.getByRole('switch', { name: 'Use beta features' })).toBeDisabled()
  })
})
