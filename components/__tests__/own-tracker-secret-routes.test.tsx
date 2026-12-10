import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render } from '@testing-library/react'

/**
 * Pulse's own tracker sends the address of the page it runs on. On a page whose address is a secret (a report
 * link, a team invite: lib/secret-routes.ts) it must not load, or the secret is stored as a page of Pulse's own
 * site. A fresh load is what this component decides; a move inside the app is decided again at every step.
 */
let path: string | null = '/'
/** The matched route's segments; null derives them from the path, as a route served at its own address has them. */
let segments: string[] | null = null
vi.mock('next/navigation', () => ({
  usePathname: () => path,
  useSelectedLayoutSegments: () => segments ?? (path ?? '').split('/').filter(Boolean),
}))
vi.mock('next/script', () => ({
  default: (props: Record<string, string>) => <script {...props} />,
}))

import PulseOwnTracker from '@/components/PulseOwnTracker'

const TRACKER = 'script[src="https://js.ciphera.net/script.js"]'
/** Puts the window and the router on one address, as a load of that address does. */
function at(pathname: string) {
  window.history.replaceState({}, '', pathname)
  path = pathname
}

describe("Pulse's own tracker and pages whose address is a secret", () => {
  beforeEach(() => {
    at('/')
  })

  it("does not load on a status page served on the site's own domain (R25), and loads at the same address on Pulse", () => {
    at('/')
    segments = ['status', 'status.haldencycles.example']
    try {
      expect(render(<PulseOwnTracker />).container.querySelector(TRACKER)).toBeNull()
    } finally {
      segments = null
    }
    expect(render(<PulseOwnTracker />).container.querySelector(TRACKER)).not.toBeNull()
  })

  it('loads on an ordinary page (control)', () => {
    at('/sites/7b0c7d2e-8f0a-4c56-9d0e-3a1b2c3d4e5f')
    const { container } = render(<PulseOwnTracker />)
    expect(container.querySelector(TRACKER)).not.toBeNull()
  })

  it.each(['/r/AbC_dEf-0123456789', '/r/AbC_dEf-0123456789/print', '/join/k3Yq9', '/R/AbC_dEf-0123456789'])(
    'does not load on %s',
    (pathname) => {
      at(pathname)
      const { container } = render(<PulseOwnTracker />)
      expect(container.querySelector('script')).toBeNull()
    },
  )

  it('loads once the person moves on from such a page into the app', () => {
    at('/join/k3Yq9')
    const { container, rerender } = render(<PulseOwnTracker />)
    expect(container.querySelector('script')).toBeNull()
    at('/sites')
    rerender(<PulseOwnTracker />)
    expect(container.querySelector(TRACKER)).not.toBeNull()
  })

  it('goes by the address in the window when the router has none yet', () => {
    at('/r/AbC_dEf-0123456789')
    path = null
    const { container } = render(<PulseOwnTracker />)
    expect(container.querySelector('script')).toBeNull()
  })

  it('stays in the page after a move INTO such a page: a script cannot be taken back out (the page rules are the second fence)', () => {
    at('/sites')
    const { container, rerender } = render(<PulseOwnTracker />)
    expect(container.querySelector(TRACKER)).not.toBeNull()
    at('/r/AbC_dEf-0123456789')
    rerender(<PulseOwnTracker />)
    expect(container.querySelector(TRACKER)).not.toBeNull()
  })
})
