// The Analyst screen (PUL-78) is for every team since 16-11-2026: the route shows the page for the site it names, with
// no flag to wait for. With the setup flow's beta, before the site's first visit the route draws the page's skeleton
// with the note every such page has (look E1), and does not load the page. The reads are stood in; nothing is asked.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

const h = vi.hoisted(() => ({
  beta: false as boolean | null,
  status: 'never_installed' as string,
  window: null as unknown,
}))

// The page itself (and assistant-ui) loads through next/dynamic; here it is a marker.
vi.mock('next/dynamic', () => ({
  default: () => (props: { siteId: string }) => <div data-testid="analyst-page">{props.siteId}</div>,
}))
vi.mock('@/lib/features', () => ({ useFeature: () => h.beta }))
vi.mock('@/lib/swr/dashboard', () => ({
  useSite: () => ({ data: { id: 's1', domain: 'status.example.com', install_status: h.status } }),
  useInstallStatus: () => ({ data: undefined }),
  useDataWindow: () => h.window,
  useDataWindowRead: () => ({ window: h.window, failed: false, refresh: () => Promise.resolve(undefined) }),
}))

import AnalystRoute from '../AnalystRoute'

const LINE = 'status.example.com has not sent its first visit. Analyst can answer questions about it from then on.'

beforeEach(() => {
  h.beta = false
  h.status = 'never_installed'
  h.window = null
})

describe('AnalystRoute', () => {
  it('shows the page for the site it names, at once', () => {
    render(<AnalystRoute siteId="s1" />)
    expect(screen.getByTestId('analyst-page').textContent).toBe('s1')
  })

  it.each([[false], [null]])('without the setup flow beta (flag %s) shows the page as today, before the first visit too', (beta) => {
    h.beta = beta
    render(<AnalystRoute siteId="s1" />)
    expect(screen.getByTestId('analyst-page')).toBeInTheDocument()
    expect(document.querySelector('[data-skeleton-note]')).toBeNull()
  })

  it('with the beta, before the first visit draws the skeleton and its one note, and not the page', () => {
    h.beta = true
    render(<AnalystRoute siteId="s1" />)
    expect(screen.queryByTestId('analyst-page')).toBeNull()
    const card = document.querySelector('[data-skeleton-note-card]') as HTMLElement
    expect(card.className).toContain('facet-glass')
    expect(card.querySelector('h3')?.textContent).toBe('No visits yet')
    expect(card.querySelector('p')?.textContent).toBe(LINE)
    const links = card.querySelectorAll('a, button')
    expect(links).toHaveLength(1)
    expect(links[0].textContent).toBe('Add the script')
    expect(links[0].getAttribute('href')).toBe('/sites/s1')
    // The welcome, question box and suggestions as bars, hidden from a screen reader and out of reach.
    const ghost = document.querySelector('[data-analyst-empty] [data-ghost]') as HTMLElement
    expect(ghost.getAttribute('aria-hidden')).toBe('true')
    expect(ghost.hasAttribute('inert')).toBe(true)
    expect(ghost.querySelectorAll('[data-ghost-bar]').length).toBeGreaterThanOrEqual(10)
    expect(ghost.textContent).toContain('New chat')
  })

  it('with the beta, while the data window is on its way, waits rather than draw a welcome it may take back', () => {
    h.beta = true
    h.window = undefined
    const { container } = render(<AnalystRoute siteId="s1" />)
    expect(container.innerHTML).toBe('')
  })

  it('with the beta, after the first visit shows the page', () => {
    h.beta = true
    h.status = 'active'
    h.window = { from: '2026-12-07', through: '2026-12-07', from_reason: 'first_data' }
    render(<AnalystRoute siteId="s1" />)
    expect(screen.getByTestId('analyst-page')).toBeInTheDocument()
  })

  // R295: the status turns active at the first visit's stamp, which the server writes before the visit is stored.
  it('with the beta, keeps the note until the first visit is stored: an active site with no day of history yet', () => {
    h.beta = true
    h.status = 'active'
    render(<AnalystRoute siteId="s1" />)
    expect(screen.queryByTestId('analyst-page')).toBeNull()
    expect(document.querySelector('[data-skeleton-note-card] h3')?.textContent).toBe('No visits yet')
  })
})
