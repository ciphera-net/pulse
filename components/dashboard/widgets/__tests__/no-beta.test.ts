import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { BETA_REVALIDATES } from '@/lib/betas'

// Source-level pins, the idiom of event-filters-wiring.test.ts: the dashboard widgets left their beta on 30-11-2026,
// so nothing asks the flag any more. A flag read left behind would answer off once the flag is archived and draw
// today's frame for every team, and every component test (which mocks the flags) would stay green.
const read = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8')

describe('the dashboard widgets ask about no beta', () => {
  it('reads no flag in the store, the frames or the page', () => {
    for (const rel of ['components/dashboard/widgets/store.ts', 'components/dashboard/widgets/WidgetsFrame.tsx', 'components/surfaces/DashboardFrame.tsx', 'components/surfaces/DashboardSurface.tsx']) {
      const src = read(rel)
      expect(src, rel).not.toMatch(/useFeature\(/)
      expect(src, rel).not.toContain("'dashboard-widgets'")
      expect(src, rel).not.toContain('DASHBOARD_WIDGETS_FLAG')
    }
  })

  it('has no list for the Beta tab to re-read', () => {
    // The Beta tab names pulse-backend's internal/features/betas.json now, whose tests keep this flag out of it.
    expect(Object.keys(BETA_REVALIDATES)).not.toContain('dashboard-widgets')
  })
})
