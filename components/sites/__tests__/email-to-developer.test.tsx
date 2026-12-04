import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

// The install step's "Email to developer" (options round 29-11-2026, option A): beside Copy in the code block's
// header, only with the beta on and only while the site has not reported.
const state = vi.hoisted(() => ({ beta: true, status: 'never_installed' }))
vi.mock('@/lib/features', () => ({ useFeature: (flag: string) => (flag === 'send-to-developer' ? state.beta : false) }))
vi.mock('@/lib/swr/dashboard', () => ({
  useInstallStatus: () => ({ data: { install_status: state.status }, isLoading: false }),
}))

import ScriptSetupBlock from '@/components/sites/ScriptSetupBlock'

const SITE = { domain: 'example.com', script_features: {} }

beforeEach(() => {
  state.beta = true
  state.status = 'never_installed'
})

describe('Email to developer', () => {
  it('sits just before Copy in the code block header while the site has not reported', () => {
    render(<ScriptSetupBlock site={SITE} />)
    const link = screen.getByRole('link', { name: 'Email to developer' })
    expect(link.getAttribute('href')).toMatch(/^mailto:\?subject=Please%20add%20the%20Pulse%20script%20to%20example\.com&body=/)
    const copy = screen.getByRole('button', { name: 'Copy Tracking script' })
    expect(link.parentElement).toBe(copy.parentElement)
    expect(link.nextElementSibling).toBe(copy)
    // Copy's own look: the same classes, so the two read as a pair.
    expect(link.className).toBe(copy.className)
  })

  it("sends the tag with the site's key when the site has one", () => {
    render(<ScriptSetupBlock site={{ ...SITE, site_key: '90a89df27dc1d0fd' }} />)
    const href = screen.getByRole('link', { name: 'Email to developer' }).getAttribute('href') ?? ''
    const body = new URLSearchParams(href.slice('mailto:?'.length)).get('body') ?? ''
    expect(body).toContain(
      '<script defer data-domain="example.com" data-site-key="90a89df27dc1d0fd" src="https://js.ciphera.net/script.js"></script>',
    )
  })

  it('is absent while the beta is off, and the header is what it always was', () => {
    state.beta = false
    render(<ScriptSetupBlock site={SITE} />)
    expect(screen.queryByRole('link', { name: 'Email to developer' })).toBeNull()
    const copy = screen.getByRole('button', { name: 'Copy Tracking script' })
    expect(copy.parentElement?.className).toContain('justify-between')
  })

  it('is absent for a site that already reports', () => {
    state.status = 'active'
    render(<ScriptSetupBlock site={SITE} siteId="s1" />)
    fireEvent.click(screen.getByText('Show script'))
    expect(screen.getByRole('button', { name: 'Copy Tracking script' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Email to developer' })).toBeNull()
  })
})
