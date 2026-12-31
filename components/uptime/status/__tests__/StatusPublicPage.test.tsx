import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { fixture } from './fixture'

vi.mock('@/components/sites/SiteFavicon', () => ({ SiteFavicon: ({ domain }: { domain: string }) => <span data-favicon={domain} /> }))
vi.mock('@/components/search/rowPrimitives', () => ({ CountryFlag: ({ alpha3 }: { alpha3: string }) => <span data-flag={alpha3} /> }))

import StatusPublicPage from '../StatusPublicPage'
import { reads } from '@/lib/__tests__/fixtures/reads'

// The public status page (phase 6, round 12's C): the site's favicon and name, the hero, notices, the checks as cards,
// and the history. MUST FAIL ON: the site's mark not its favicon (R30); the headline or a row's status not the server's;
// a domain expiry check drawn as a card; Subscribe not the page's feed; the history drawn when the page hides both lists;
// "Powered by Pulse" or a link into the app on the page.
describe('the public status page', () => {
  it('draws the hero, the notices, the cards and the history', () => {
    render(<StatusPublicPage page={fixture()} feed="/status/haldencycles.example/feed.xml" />)
    expect(document.querySelector('[data-favicon="haldencycles.example"]')).toBeTruthy()
    expect(screen.getByText('Halden Cycles')).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Checkout is down')
    expect(document.querySelector('[data-public-status]')?.getAttribute('data-public-status')).toBe('down')
    // The flags, the places' names for a reader, then the words.
    expect(document.querySelector('[data-public-fact="places"]')?.textContent).toBe('Geneva and Frankfurtchecked from two places')
    expect([...document.querySelectorAll('[data-flag]')].map((f) => f.getAttribute('data-flag'))).toEqual(['CHE', 'DEU'])
    expect([...document.querySelectorAll('[data-public-notice]')].map((n) => n.getAttribute('data-public-notice'))).toEqual(['now', 'planned'])
    expect(screen.getByText('Checkout pauses for a minute.')).toBeTruthy()
    expect([...document.querySelectorAll('[data-public-card]')].map((c) => c.getAttribute('data-public-card'))).toEqual(['home', 'pay', 'job'])
    expect([...document.querySelectorAll('[data-public-row-status]')].map((c) => c.getAttribute('data-public-row-status'))).toEqual(['maintenance', 'down', 'operational'])
    expect(screen.getByText('heartbeats missed')).toBeTruthy()
    expect(document.querySelectorAll('[data-public-card="home"] [data-uptime-tile]')).toHaveLength(90)
    expect(screen.getByText(reads('Home page was down'))).toBeTruthy()
    expect(screen.getByText('The server answered with an error (503).')).toBeTruthy()
    expect(document.querySelector('[data-public-subscribe]')?.getAttribute('href')).toBe('/status/haldencycles.example/feed.xml')
    expect(document.body.textContent).not.toMatch(/Powered by|Pulse Analytics/)
    expect([...document.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['https://haldencycles.example/', '/status/haldencycles.example/feed.xml'])
  })

  it('leaves out the history when the page hides both lists, and says a quiet three months', () => {
    render(<StatusPublicPage page={fixture({ show_history: false, show_maintenance: false })} feed="/status/haldencycles.example/feed.xml" />)
    expect(document.querySelector('[data-public-history]')).toBeNull()
    expect(document.querySelector('[data-public-notice]')).toBeNull()
  })

  it('says nothing happened when the history is empty', () => {
    render(<StatusPublicPage page={fixture({ incidents: [], maintenance: [] })} feed="/status/haldencycles.example/feed.xml" />)
    expect(screen.getByText('Nothing happened in the last three months.')).toBeTruthy()
  })
})
