import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'

// The new team's two screens take the app's own frame (R83).

vi.mock('@/components/dashboard/DashboardChrome', () => ({
  default: ({ children }: { children: ReactNode }) => <div data-testid="chrome">{children}</div>,
}))
vi.mock('@/components/settings/active-site', () => ({ ActiveSiteProvider: ({ children }: { children: ReactNode }) => <>{children}</> }))

import { SetupInAppFrame, inAppSetupRoute } from '../SetupInAppFrame'

describe('SetupInAppFrame', () => {
  it("draws the page inside the app's frame", () => {
    render(<SetupInAppFrame><div data-testid="page" /></SetupInAppFrame>)
    expect(screen.getByTestId('chrome').contains(screen.getByTestId('page'))).toBe(true)
  })
})

describe('inAppSetupRoute', () => {
  it('is the two screens of the new team only', () => {
    expect(inAppSetupRoute('/setup/org')).toBe(true)
    expect(inAppSetupRoute('/setup/site')).toBe(true)
    for (const p of ['/setup', '/setup/install', '/setup/plan', '/setup/done', '/setup/org/x', '/sites/new']) expect(inAppSetupRoute(p), p).toBe(false)
  })
})
