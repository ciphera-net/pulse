// While the session loads, a dashboard page is never blank (PUL-110). This branch rendered nothing, and when the
// API's first answers were late (08-12-2026) every signed-in load stayed black for up to 40 s. It now draws the
// dashboard's waiting face (components/dashboard/DashboardConnecting.tsx), still never the public header.
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

let pathname = '/sites'
vi.mock('next/navigation', () => ({ usePathname: () => pathname, useSelectedLayoutSegments: () => pathname.split('/').filter(Boolean) }))
type WithChildren = { children?: React.ReactNode }
vi.mock('next/link', () => ({
  default: ({ children, href, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => <a href={href} {...rest}>{children}</a>,
}))
vi.mock('framer-motion', () => ({
  MotionConfig: ({ children }: WithChildren) => <>{children}</>,
}))

vi.mock('@/components/VersionToast', () => ({ default: () => null }))
vi.mock('@/components/theme/ThemeSync', () => ({ default: () => null }))
vi.mock('@/components/OfflineBanner', () => ({ OfflineBanner: () => <div data-testid="offline" /> }))
vi.mock('@/components/Footer', () => ({ Footer: () => <div data-testid="marketing-footer" /> }))
vi.mock('@/components/marketing/Header', () => ({ Header: () => <div data-testid="marketing-header" /> }))
vi.mock('@/components/auth/SessionTakeover', () => ({
  default: ({ state }: { state: string }) => <div data-testid="takeover">{state}</div>,
}))
vi.mock('@/components/dashboard/DashboardChrome', () => ({
  default: ({ children }: WithChildren) => <div data-testid="member-shell">{children}</div>,
}))
vi.mock('@/components/settings/active-site', () => ({
  ActiveSiteProvider: ({ children }: WithChildren) => <>{children}</>,
}))
vi.mock('@/lib/hooks/useOnlineStatus', () => ({ useOnlineStatus: () => true }))
vi.mock('@/lib/utils/clientEvents', () => ({ reportClientEvent: () => {} }))

type Auth = { user: { id: string } | null; loading: boolean; recovering: boolean }
let auth: Auth = { user: null, loading: true, recovering: false }
vi.mock('@/lib/auth/context', () => ({ useAuth: () => auth }))

import LayoutContent from '../layout-content'

const page = <div data-testid="page">the page</div>

function renderAt(path: string) {
  pathname = path
  return render(<LayoutContent>{page}</LayoutContent>)
}

const LOADING: Auth = { user: null, loading: true, recovering: false }

beforeEach(() => {
  auth = LOADING
})

describe('while the session loads', () => {
  it.each(['/sites', '/sites/new', '/sites/s1', '/sites/s1/pages', '/settings/account', '/settings/site/s1/general', '/checkout'])(
    'draws the waiting face on %s, never nothing and never the public chrome',
    (path) => {
      const { container } = renderAt(path)
      expect(container.querySelector('#pulse-wait-wide')).not.toBeNull()
      expect(container.querySelector('#pulse-wait-wide')!.getAttribute('data-state')).toBe('outline')
      for (const id of ['marketing-header', 'marketing-footer', 'member-shell', 'takeover', 'page']) {
        expect(screen.queryByTestId(id), id).toBeNull()
      }
    },
  )

  it('control: the restoring room still takes over while a session is being restored', () => {
    auth = { user: null, loading: true, recovering: true }
    const { container } = renderAt('/sites/s1')
    expect(screen.getByTestId('takeover').textContent).toBe('restoring')
    expect(container.querySelector('#pulse-wait-wide')).toBeNull()
  })

  it('control: the dashboard replaces it once the session has loaded', () => {
    auth = { user: { id: 'u1' }, loading: false, recovering: false }
    const { container } = renderAt('/sites/s1')
    expect(screen.getByTestId('member-shell')).toBeInTheDocument()
    expect(container.querySelector('#pulse-wait-wide')).toBeNull()
  })

  it('control: a page outside the dashboard keeps its own branch (a join link renders itself)', () => {
    const { container } = renderAt('/join/abc')
    expect(screen.getByTestId('page')).toBeInTheDocument()
    expect(container.querySelector('#pulse-wait-wide')).toBeNull()
  })
})
