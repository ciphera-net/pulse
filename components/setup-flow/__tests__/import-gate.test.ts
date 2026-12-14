import { describe, expect, it } from 'vitest'
import type { InstallStatus } from '@/lib/api/sites'
import { importWaitsFor } from '../import-gate'

// The rule (R185, R186): with the setup flow's beta, a new history import waits for the site's first visit. Every
// combination of the three facts, written out, so the table is the whole rule. The page around it is DataPage.test.tsx.
type Row = [beta: boolean | null, status: InstallStatus | undefined, reading: boolean, waits: boolean | null]

const TABLE: Row[] = [
  // The beta on: only a site with no first visit waits; an unknown status waits for a read that can still tell.
  [true, 'never_installed', true, true],
  [true, 'never_installed', false, true],
  [true, 'active', true, false],
  [true, 'active', false, false],
  [true, 'stalled', true, false],
  [true, 'stalled', false, false],
  [true, undefined, true, null],
  [true, undefined, false, false],
  // The beta off: nothing changes, whatever the site.
  [false, 'never_installed', true, false],
  [false, 'never_installed', false, false],
  [false, 'active', true, false],
  [false, 'active', false, false],
  [false, 'stalled', true, false],
  [false, 'stalled', false, false],
  [false, undefined, true, false],
  [false, undefined, false, false],
  // The betas on their way: claim nothing, unless the site has had its first visit (then no beta can make it wait).
  [null, 'never_installed', true, null],
  [null, 'never_installed', false, null],
  [null, 'active', true, false],
  [null, 'active', false, false],
  [null, 'stalled', true, false],
  [null, 'stalled', false, false],
  [null, undefined, true, null],
  [null, undefined, false, null],
]

describe('importWaitsFor', () => {
  it('covers every combination once', () => {
    expect(new Set(TABLE.map(([b, s, r]) => `${b}|${s}|${r}`)).size).toBe(3 * 4 * 2)
  })

  for (const [beta, status, reading, waits] of TABLE) {
    it(`beta ${beta}, status ${status ?? 'unknown'}, ${reading ? 'a read on its way' : 'no read left'}: ${waits}`, () => {
      expect(importWaitsFor({ beta, status, reading })).toBe(waits)
    })
  }
})
