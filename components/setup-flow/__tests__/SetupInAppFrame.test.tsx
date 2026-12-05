import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'

// The new team's two screens take the app's own frame for a team with the setup flow's beta (R83), and only then.

let on: boolean | null = false
vi.mock('@/lib/features', () => ({ useSettledFeature: () => on }))
vi.mock('@/components/dashboard/DashboardChrome', () => ({
  default: ({ children }: { children: ReactNode }) => <div data-testid="chrome">{children}</div>,
}))
vi.mock('@/components/settings/active-site', () => ({ ActiveSiteProvider: ({ children }: { children: ReactNode }) => <>{children}</> }))
vi.mock('@ciphera-net/facet', () => ({ LoadingOverlay: () => <div data-testid="loading" /> }))

import { SetupInAppFrame, inAppSetupRoute } from '../SetupInAppFrame'

const draw = () => render(<SetupInAppFrame><div data-testid="page" /></SetupInAppFrame>)

beforeEach(() => {
  on = false
})

describe('SetupInAppFrame', () => {
  it("draws the page inside the app's frame with the beta", () => {
    on = true
    draw()
    expect(screen.getByTestId('chrome').contains(screen.getByTestId('page'))).toBe(true)
  })
  it('leaves the page standalone without the beta, as today', () => {
    draw()
    expect(screen.getByTestId('page')).toBeTruthy()
    expect(screen.queryByTestId('chrome')).toBeNull()
  })
  it('draws nothing but the loading screen until the beta is known', () => {
    on = null
    draw()
    expect(screen.getByTestId('loading')).toBeTruthy()
    expect(screen.queryByTestId('page')).toBeNull()
  })
})

describe('inAppSetupRoute', () => {
  it('is the two screens of the new team only', () => {
    expect(inAppSetupRoute('/setup/org')).toBe(true)
    expect(inAppSetupRoute('/setup/site')).toBe(true)
    for (const p of ['/setup', '/setup/install', '/setup/plan', '/setup/done', '/setup/org/x', '/sites/new']) expect(inAppSetupRoute(p), p).toBe(false)
  })
})
