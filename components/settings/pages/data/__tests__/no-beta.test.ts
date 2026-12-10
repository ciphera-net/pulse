import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'

// Source-level pins, the idiom of components/dashboard/widgets/__tests__/no-beta.test.ts: the import's wait for the
// first visit is the setup flow's beta, and the setup module owns that beta and its rule
// (components/setup-flow/import-gate.ts), as it does for the dashboard. A flag read here would make a second copy of
// the rule that the component tests (which mock the flags) cannot tell from the first.
const read = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8')

describe('Settings, Data asks about no beta', () => {
  it('reads no flag in the page or the import section', () => {
    for (const rel of ['components/settings/pages/data/DataPage.tsx', 'components/settings/pages/data/ImportHistory.tsx']) {
      const src = read(rel)
      expect(src, rel).not.toMatch(/useFeature\(|useSettledFeature\(|useHeldBeta\(/)
      expect(src, rel).not.toContain('SETUP_FLOW_FLAG')
      expect(src, rel).not.toContain("'setup-flow'")
      expect(src, rel).not.toContain('@/lib/features')
    }
  })

  it('asks the setup module, which reads the beta', () => {
    expect(read('components/settings/pages/data/DataPage.tsx')).toContain("from '@/components/setup-flow/import-gate'")
    expect(read('components/setup-flow/import-gate.ts')).toContain('useSettledFeature(SETUP_FLOW_FLAG)')
  })
})
