import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ScriptSetupBlock from '@/components/sites/ScriptSetupBlock'

/**
 * The Do Not Track / Global Privacy Control rows (PULSE-164) were removed on 05-12-2026 (tracker v1.13.0): every site
 * counts those browsers like any other, so "Customize tracking" has no privacy-signal row. What stays pinned here is
 * that no snippet the panel can render carries a flag: since tracker v1.9.0 the site's settings come from the server,
 * never from the tag.
 *
 * An active install with a siteId renders the customize panel EXPANDED, which
 * is what makes every absence assertion below non-vacuous — on a collapsed
 * panel no row is present and the tests would pass against any code.
 */
vi.mock('@/lib/swr/dashboard', () => ({
  useInstallStatus: () => ({ data: { install_status: 'active' }, isLoading: false }),
}))

function mount(overrides: Record<string, unknown> = {}) {
  return render(<ScriptSetupBlock site={{ domain: 'example.com', ...overrides }} siteId="s1" />)
}

/**
 * The snippet lives behind the "Show script" disclosure in this state.
 *
 * 🔑 Scoped to the `<pre>` CopyBlock renders the code into — NOT the whole
 * container, so a caption can never satisfy an assertion about the code.
 */
function snippet(container: HTMLElement): string {
  fireEvent.click(screen.getByText('Show script'))
  return container.querySelector('pre')?.textContent ?? ''
}

/**
 * ⚠️ Walk up to the ROW, not to the label's own cell — see
 * script-setup-interactions.test.tsx for why `closest('div')` from the label
 * is the wrong anchor. Anchored on the row's own padding class, not on
 * Toggle's internals.
 */
function toggleRow(label: string) {
  const row = screen.getByText(label).closest('[class*="py-3.5"]')!
  fireEvent.click(row.querySelector('button, input')!)
}

describe('no privacy-signal rows', () => {
  it('renders neither the Do Not Track nor the Global Privacy Control row', () => {
    mount()
    // Non-vacuous: the panel is expanded, its last row is on screen.
    expect(screen.getByText('Interaction capture')).toBeTruthy()
    expect(screen.queryByText(/Do Not Track/i)).toBeNull()
    expect(screen.queryByText(/Global Privacy Control/i)).toBeNull()
  })

  it('toggling a FEATURES row never changes the snippet', () => {
    const { container } = mount()
    fireEvent.click(screen.getByText('Show script'))
    const before = container.querySelector('pre')?.textContent ?? ''
    expect(before).toContain('data-domain')
    toggleRow('Scroll depth')
    expect(container.querySelector('pre')?.textContent).toBe(before)
    expect(before).not.toMatch(/data-no-|data-ignore-/)
  })

  describe('no builder the panel can render carries a flag', () => {
    it('the raw universal <script> tag', () => {
      const { container } = mount()
      const text = snippet(container)
      expect(text).toContain('data-domain="example.com"')
      expect(text).not.toMatch(/data-ignore-|data-no-/)
    })

    it('an inline attribute-style framework snippet (Next.js, via renderSnippet)', () => {
      // Installed + framework already selected: the block shows the resolved
      // header, so the snippet is still behind "Show script".
      const { container } = mount({ detected_framework: 'nextjs' })
      expect(screen.getAllByText('app/layout.tsx').length).toBeGreaterThan(0)
      expect(snippet(container)).not.toMatch(/data-ignore-|data-no-/)
    })

    it('an inline-object framework snippet (Nuxt, whose script is a config object)', () => {
      const { container } = mount({ detected_framework: 'nuxt' })
      expect(screen.getAllByText('nuxt.config.ts').length).toBeGreaterThan(0)
      expect(snippet(container)).not.toMatch(/data-ignore-|data-no-/)
    })
  })
})
