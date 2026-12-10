import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'

// Source-level pins for the view switcher's page wiring (PULSE-20 / PULSE-65), in the
// Phase 1 F4 idiom (phase3-wiring.test.ts): these are props and arguments that no
// component test can see — dropping one leaves every suite green while a page quietly
// fetches the wrong thing. Comments are stripped first, so a sentence ABOUT the wiring
// can never satisfy a pin meant for the code.
const read = (rel: string) =>
  readFileSync(join(process.cwd(), rel), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')

// The site pages' bodies are surface components since PUL-34 Phase 2 (each app/sites/[id]/**/page.tsx renders one), so
// the pins read the surfaces. The dashboard's own pins live in dashboard-surface-wiring.test.ts; the share page they
// also pinned is the dashboard surface in scoped mode now (app/sites/[id]/__tests__/dashboard-scopes.test.tsx).
const SWITCHER_PAGES: Record<string, string> = {
  dashboard: 'components/surfaces/DashboardSurface.tsx',
  // Pages, Journeys and Visitors draw their pages in the dashboard's frame since they left beta (23-11-2026): the
  // switcher is in each list page, the surface or route only chooses the scope.
  pages: 'components/pages/list/PagesListPage.tsx',
  visitors: 'components/visitors/list/VisitorsListPage.tsx',
  'visitors (detail)': 'app/sites/[id]/visitors/[key]/page.tsx',
  funnels: 'components/surfaces/FunnelsSurface.tsx',
  'funnels (detail)': 'components/surfaces/FunnelDetailSurface.tsx',
  journeys: 'components/journeys/flow/JourneysFlowPage.tsx',
  cdn: 'components/surfaces/CdnSurface.tsx',
  uptime: 'components/surfaces/UptimeSurface.tsx',
}

describe('every switcher page renders the one menu from the one hook', () => {
  for (const [name, file] of Object.entries(SWITCHER_PAGES)) {
    it(`${name}: spreads the hook's picker, declares no vocabulary of its own`, () => {
      const src = read(file)
      expect(src).toMatch(/<DateRangePicker \{\.\.\.(\w+\.)?picker\} \/>/)
      expect(src).toMatch(/useUrlDateRange\(\{\s*surface:/)
      for (const removed of ['extraPresets', 'exclusive:', 'excludePresets', 'presetsOnly', 'pageKey', 'pickerProps']) {
        expect(src).not.toContain(removed)
      }
    })
  }

  // Search (since the rebuilt page left beta, 07-12-2026): the surface owns the range hook and hands the picker to
  // the page, which spreads it with the rows and footnote of its own late-data menu.
  it("search: the surface calls the hook, the page spreads its picker, no vocabulary of their own", () => {
    const surface = read('components/surfaces/SearchSurface.tsx')
    const page = read('components/search/v2/SearchPageV2.tsx')
    expect(surface).toMatch(/useUrlDateRange\(\{\s*surface:/)
    expect(page).toMatch(/<DateRangePicker \{\.\.\.picker\}/)
    for (const removed of ['extraPresets', 'exclusive:', 'excludePresets', 'presetsOnly', 'pageKey', 'pickerProps']) {
      expect(surface + page).not.toContain(removed)
    }
  })

  it('CDN answers on the UTC wall clock — its days are Bunny\'s UTC days', () => {
    expect(read(SWITCHER_PAGES.cdn)).toMatch(/timezone:\s*'UTC'/)
  })
})

describe('Visitors', () => {
  const list = read('components/visitors/list/VisitorsListPage.tsx')

  it('puts the orb first in the frame\'s toolbar, where the dashboard has it', () => {
    expect(list).toMatch(/<FrameToolbar>\s*<RealtimeOrb count=\{activeNow\} live=\{live\} onToggle=\{toggleRealtime\} \/>/)
  })

  it('is on the realtime mode, and sends All time as the token', () => {
    expect(list).toContain('modes: REALTIME_MODES')
    expect(list).toContain('rollingMinutes: REALTIME_ROLLING_MINUTES')
    expect(list).toContain('serverResolvedPeriod(periodReady, period)')
  })
})

describe('the top bar', () => {
  it('says when the page last refreshed, never "Live ·"', () => {
    const shell = read('components/dashboard/DashboardShell.tsx')
    expect(shell).toContain('formatUpdatedLabel(lastUpdatedAt)')
    expect(shell).not.toMatch(/Live ·/)
  })
})
