import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ScriptSetupBlock from '@/components/sites/ScriptSetupBlock'

// An active install with a siteId renders the customize panel EXPANDED, which
// is what makes the absence assertion below meaningful — on a collapsed panel
// every row is absent and the test would pass against any code.
vi.mock('@/lib/swr/dashboard', () => ({
  useInstallStatus: () => ({ data: { install_status: 'active' }, isLoading: false }),
}))

// The visitor-recognition storage/TTL control was removed with the pre-launch
// triage: public/script.js never read data-storage / data-storage-ttl (session
// identification is fully server-side), so the control configured nothing.
// The snippet half is pinned against the emitted tag; the panel half is pinned
// against the EXPANDED panel, anchored on a row that must be present.
describe('ScriptSetupBlock without the visitor-recognition control', () => {
  it('emits a snippet with no storage attributes and renders no Visitor recognition row', () => {
    const { container } = render(
      <ScriptSetupBlock
        site={{
          domain: 'example.com',
          script_features: { storage: 'session', ttl: '720', scroll: true },
        }}
        siteId="s1"
      />,
    )

    // In this state the tag sits behind the "Show script" disclosure.
    fireEvent.click(screen.getByText('Show script'))
    const text = container.textContent ?? ''
    // Non-vacuous for the snippet half: the tag itself is on screen.
    expect(text).toContain('data-domain')
    expect(text).not.toContain('data-storage')
    // Non-vacuous for the panel half: a surviving sibling row IS rendered,
    // so the removed row's absence is about the row, not a collapsed panel.
    expect(screen.getByText('Respect Do Not Track')).toBeTruthy()
    expect(screen.queryByText('Visitor recognition')).toBeNull()
  })
})

// The version lock (Subresource Integrity) was removed on 07-11-2026: no row
// offers it, and a site that stored `sri: true` before then gets the rolling tag.
describe('ScriptSetupBlock without the version lock', () => {
  it('renders no Subresource Integrity row and emits the rolling tag for a stored sri', () => {
    const { container } = render(
      <ScriptSetupBlock site={{ domain: 'example.com', script_features: { sri: true } }} siteId="s1" />,
    )

    fireEvent.click(screen.getByText('Show script'))
    const text = container.textContent ?? ''
    expect(text).toContain('src="https://js.ciphera.net/script.js"')
    expect(text).not.toContain('integrity=')
    expect(text).not.toContain('/v1.')
    // A surviving sibling row proves the panel is expanded.
    expect(screen.getByText('Respect Do Not Track')).toBeTruthy()
    expect(screen.queryByText(/Subresource Integrity/i)).toBeNull()
    expect(screen.queryByText(/Lock the script/i)).toBeNull()
  })
})

// Tracker v1.12.0 (04-12-2026): the script carries the site's own key. The panel shows it for a site it was handed
// with one, and the plain tag for a site that has none loaded yet (onboarding, before the site's record is read).
describe("ScriptSetupBlock and the site's key", () => {
  it('shows the script with the key of the site it is given', () => {
    const { container } = render(
      <ScriptSetupBlock site={{ domain: 'example.com', site_key: '90a89df27dc1d0fd' }} siteId="s1" />,
    )
    fireEvent.click(screen.getByText('Show script'))
    expect(container.textContent ?? '').toContain(
      '<script defer data-domain="example.com" data-site-key="90a89df27dc1d0fd" src="https://js.ciphera.net/script.js"></script>',
    )
  })

  it('shows the plain script for a site that has no key loaded', () => {
    const { container } = render(<ScriptSetupBlock site={{ domain: 'example.com' }} siteId="s1" />)
    fireEvent.click(screen.getByText('Show script'))
    const text = container.textContent ?? ''
    // Non-vacuous: the tag itself is on screen.
    expect(text).toContain('<script defer data-domain="example.com" src="https://js.ciphera.net/script.js"></script>')
    expect(text).not.toContain('site-key')
  })
})
