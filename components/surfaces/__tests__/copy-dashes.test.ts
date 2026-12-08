import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'

// ---------------------------------------------------------------------------
// The words of the pages a new team opens before its first visit, by the humanizer rules (round of 07-12-2026,
// section 3, fault 6; the map's findings 13 to 15): no em or en dash between words in a sentence a person reads (the
// "loading problem" error lines, Uptime's off text, Performance's toasts and subtitles), straight apostrophes
// ("Couldn't"), and one casing, "Best practices", on the Performance page. Source-level, as in friction-wiring: an error
// line is drawn only when a request fails, and every page test stands its words in once.
//
// A dash standing alone is kept: it is the page's mark for "not measured" ('—' in a cell) and the glyph a legend
// names ("unmeasured shows —"), and the score legend's ranges (0–49) are figures.
// ---------------------------------------------------------------------------

const FILES = [
  'components/surfaces/DashboardSurface.tsx',
  'components/surfaces/UptimeSurface.tsx',
  'components/surfaces/PerformanceSurface.tsx',
  'components/surfaces/CdnSurface.tsx',
  'components/surfaces/FunnelsSurface.tsx',
  'components/surfaces/FunnelDetailSurface.tsx',
]

function stripComments(src: string): string {
  // Line comments first, then blocks (friction-wiring.test.ts says why the order matters).
  const withoutLines = src
    .split('\n')
    .map((line) => line.replace(/^\s*\/\/.*$/, '').replace(/\s\/\/.*$/, ''))
    .join('\n')
  return withoutLines.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '')
}

const code = (rel: string) => stripComments(readFileSync(join(process.cwd(), rel), 'utf8'))

/** An em or en dash between two words of a sentence, as the dropped lines had it ("intact — this", "{domain} — {cadence}"). */
const SENTENCE_DASH = /[A-Za-z0-9,)}]\s+[—–]\s+[A-Za-z(${]/g

describe('the words of the pages before the first visit', () => {
  it('the dash check finds the lines it is about (a check that finds nothing proves nothing)', () => {
    for (const line of [
      "' Your data is intact — this is a loading problem, not a data problem.'",
      'every 5 minutes —\n              availability, response time',
      'Lab performance scores for {domain} — {cadence}, mobile and desktop.',
      '`Performance check failed — ${freshAttempt.error}`',
      "'Performance check started – three runs per device'",
    ]) {
      expect(line.match(SENTENCE_DASH), line).not.toBeNull()
    }
    for (const kept of ["{c.status_code ?? '—'}", '<span className="text-neutral-500">—</span>', 'label="0–49"', '· unmeasured shows —\n              <TermInfoTip']) {
      expect(kept.match(SENTENCE_DASH), kept).toBeNull()
    }
  })

  it.each(FILES)('%s has no dash in a sentence and no curly apostrophe', (rel) => {
    const src = code(rel)
    // The file is read: each holds a page with words in it.
    expect(src.length).toBeGreaterThan(2000)
    expect(src.match(SENTENCE_DASH) ?? []).toEqual([])
    expect(src).not.toContain('’')
  })

  it('the error lines keep what they say, in two sentences: the request failed, the data is fine', () => {
    expect(code('components/surfaces/DashboardSurface.tsx')).toContain("' Your data is intact.'")
    expect(code('components/surfaces/DashboardSurface.tsx')).toContain('"Couldn\'t load the dashboard"')
    expect(code('components/surfaces/UptimeSurface.tsx')).toContain("'The site request failed. Your monitoring is unaffected.'")
    expect(code('components/surfaces/UptimeSurface.tsx')).toContain("'The uptime request failed. Your monitoring is unaffected.'")
    expect(code('components/surfaces/CdnSurface.tsx')).toContain("'The connection status request failed. Your data is intact.'")
    expect(code('components/surfaces/FunnelsSurface.tsx')).toContain("'The funnels request failed. Your funnels are safe.'")
    expect(code('components/surfaces/FunnelDetailSurface.tsx')).toContain("'The funnel request failed. Your data is safe.'")
  })

  it('Performance says "Best practices" in sentence case, everywhere on the page', () => {
    const src = code('components/surfaces/PerformanceSurface.tsx')
    expect(src).not.toContain('Best Practices')
    expect(src.match(/'Best practices'/g)).toHaveLength(3)
  })

  it('Performance\'s toasts and subtitles read without a dash', () => {
    const src = code('components/surfaces/PerformanceSurface.tsx')
    expect(src).toContain("'Performance check started. It runs three times per device, so it takes a few minutes.'")
    expect(src).toContain('`Performance check failed: ${freshAttempt.error}`')
    expect(src).toContain('Lab performance scores on mobile and desktop.')
    expect(src).toContain('Lab performance scores for {domain} on mobile and desktop, {cadence}.')
  })
})
