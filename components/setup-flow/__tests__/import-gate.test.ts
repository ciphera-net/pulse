import { describe, expect, it } from 'vitest'
import type { InstallStatus } from '@/lib/api/sites'
import { importWaitsFor } from '../import-gate'

// The rule (R185, R186): a new history import waits for the site's first visit. Every combination of the two facts,
// written out, so the table is the whole rule. The page around it is DataPage.test.tsx.
type Row = [status: InstallStatus | undefined, reading: boolean, waits: boolean | null]

const TABLE: Row[] = [
  // Only a site with no first visit waits; an unknown status waits for a read that can still tell.
  ['never_installed', true, true],
  ['never_installed', false, true],
  ['active', true, false],
  ['active', false, false],
  ['stalled', true, false],
  ['stalled', false, false],
  [undefined, true, null],
  [undefined, false, false],
]

describe('importWaitsFor', () => {
  it('covers every combination once', () => {
    expect(new Set(TABLE.map(([s, r]) => `${s}|${r}`)).size).toBe(4 * 2)
  })

  for (const [status, reading, waits] of TABLE) {
    it(`status ${status ?? 'unknown'}, ${reading ? 'a read on its way' : 'no read left'}: ${waits}`, () => {
      expect(importWaitsFor({ status, reading })).toBe(waits)
    })
  }
})
