import { describe, it, expect } from 'vitest'
import { hidesYourSitesCrumb } from '../DashboardShell'

// R124 (24-11-2026, every team since 30-11-2026): a team with one site never sees Your Sites, so its crumb leaves the
// site's trail; with two sites or none, the crumb stays.
describe('hidesYourSitesCrumb', () => {
  it('hides the crumb only for a one-site team', () => {
    expect(hidesYourSitesCrumb(1)).toBe(true)
    expect(hidesYourSitesCrumb(2)).toBe(false)
    expect(hidesYourSitesCrumb(0)).toBe(false)
  })
})
