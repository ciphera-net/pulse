// The sidebar's foot in the Community Edition (community/components/dashboard/SidebarFoot.tsx, since 10-12-2026): Help
// & Support as Cloud draws it, opening the Support section of the self-hosting docs in a new tab, with no events meter.
// Cloud's own link (components/support/HelpSupportButton.tsx) is drawn by the same part and keeps its address.
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

// The collapsed rail's tooltip, with its words where a test can read them.
vi.mock('@/components/dashboard/SidebarTooltip', () => ({
  SidebarTooltip: ({ label, children }: { label: string; children: ReactNode }) => <div data-tooltip={label}>{children}</div>,
}))

import { SidebarFoot } from '@/community/components/dashboard/SidebarFoot'
import { HelpSupportButton } from '@/components/support/HelpSupportButton'

const DOCS_SUPPORT = 'https://docs.ciphera.net/pulse/self-hosting#support'

afterEach(() => cleanup())

describe("the Community Edition's sidebar foot", () => {
  it('opens the Support section of the self-hosting docs in a new tab, under the hairline, with no events meter', () => {
    const { container } = render(<SidebarFoot collapsed={false} canBillingView />)
    const link = screen.getByRole('link', { name: 'Help & Support' })
    expect(link).toHaveAttribute('href', DOCS_SUPPORT)
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(link).toHaveTextContent('Help & Support')
    expect(link.querySelector('svg')).not.toBeNull()
    expect((container.firstElementChild as HTMLElement).className).toBe('shrink-0 px-2 pb-3 pt-2 border-t border-neutral-800/60')
    expect(container.querySelector('[data-sidebar-events]')).toBeNull()
    expect(screen.queryByText('Events')).toBeNull()
  })

  it('is the lifebuoy alone on the collapsed rail, named and with its tooltip', () => {
    const { container } = render(<SidebarFoot collapsed canBillingView={false} />)
    const link = screen.getByRole('link', { name: 'Help & Support' })
    expect(link).toHaveAttribute('href', DOCS_SUPPORT)
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(link.textContent).toBe('')
    expect(container.querySelector('[data-tooltip]')?.getAttribute('data-tooltip')).toBe('Help & Support')
  })
})

describe("Cloud's Help & Support", () => {
  it('still opens the contact page, drawn the same way', () => {
    render(<HelpSupportButton />)
    const link = screen.getByRole('link', { name: 'Help & Support' })
    expect(link).toHaveAttribute('href', '/contact')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(link.className).toBe(
      'flex items-center gap-2.5 rounded-none px-2.5 py-2 text-sm font-medium text-neutral-400 hover:text-white hover:bg-white/[0.06] transition-all duration-fast ease-apple w-full overflow-hidden',
    )
    cleanup()
    render(<HelpSupportButton collapsed />)
    expect(screen.getByRole('link', { name: 'Help & Support' })).toHaveAttribute('href', '/contact')
  })
})
