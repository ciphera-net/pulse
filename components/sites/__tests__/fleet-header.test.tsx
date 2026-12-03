import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import FleetHeader, { type SiteCap } from '@/components/sites/FleetHeader'

const three: SiteCap = { kind: 'limit', limit: 3 }

describe('FleetHeader', () => {
  it('renders the fused Add site control with the N/M counter', () => {
    render(<FleetHeader siteCount={2} siteCap={three} canCreate={true} />)
    const add = screen.getByRole('link', { name: /Add site/ })
    expect(add.getAttribute('href')).toBe('/sites/new')
    expect(add.textContent).toContain('2/3')
    expect(screen.getByRole('heading', { name: 'Your Sites' })).toBeTruthy()
  })

  it('hands over to the upgrade control at the plan limit', () => {
    render(<FleetHeader siteCount={3} siteCap={three} canCreate={true} />)
    const upgrade = screen.getByRole('link', { name: '3 of 3 sites used — upgrade for more' })
    expect(upgrade.getAttribute('href')).toBe('/switch')
    expect(screen.queryByRole('link', { name: /Add site/ })).toBeNull()
  })

  it('renders counter-only chrome without sites.create', () => {
    render(<FleetHeader siteCount={2} siteCap={three} canCreate={false} />)
    expect(screen.queryByRole('link', { name: /Add site/ })).toBeNull()
    expect(screen.getByText('2/3')).toBeTruthy()
  })

  it('shows a plain count on unlimited plans', () => {
    render(<FleetHeader siteCount={7} siteCap={{ kind: 'none' }} canCreate={true} />)
    expect(screen.getByRole('link', { name: /Add site/ }).textContent).toContain('7 sites')
  })

  // 01-12-2026: nothing is counted against a guess.
  it('shows no count and no control while the sites are being read (a team switch clears them)', () => {
    const { container } = render(<FleetHeader siteCount={null} siteCap={three} canCreate={true} />)
    expect(screen.getByRole('heading', { name: 'Your Sites' })).toBeTruthy()
    expect(screen.queryByRole('link')).toBeNull()
    expect(container.textContent).toBe('Your Sites')
  })

  it('shows no count and no upgrade prompt while the plan is being read', () => {
    // An unread plan used to count as the free plan's one site: four sites read "4 of 1 sites used".
    const { container } = render(<FleetHeader siteCount={4} siteCap={{ kind: 'loading' }} canCreate={true} />)
    expect(screen.queryByRole('link')).toBeNull()
    expect(container.textContent).toBe('Your Sites')
  })

  it('holds the control\'s height while it waits, so the row does not move when the count arrives', () => {
    const { container } = render(<FleetHeader siteCount={null} siteCap={{ kind: 'loading' }} canCreate={true} />)
    const held = container.querySelector('span[aria-hidden="true"]')
    expect(held?.className).toContain('h-10')
    // The control it stands in for is h-10 too.
    const { container: ready } = render(<FleetHeader siteCount={2} siteCap={three} canCreate={true} />)
    expect(ready.querySelector('a')?.className).toContain('h-10')
  })
})
