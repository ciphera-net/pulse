import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

// ---------------------------------------------------------------------------
// No live blur anywhere (rulings R53, 09-12-2026, and R54, 10-12-2026). Every glass surface is drawn solid: its own
// colour, fully opaque, with no backdrop filter.
//
// Why a test: on macOS in Low Power Mode a backdrop blur flickers where the page's movement starts and stops. The
// toolbar's band did on 15-11-2026 (R64), the pop-ups, menus, tooltips and the band again on 09-12-2026. A test page
// in a browser on battery showed today's blur and a lighter one both flickering and only a surface without a blur
// holding still. A headless browser never shows it (Pulse/docs/data/09-12-2026-glass-flicker/), so nothing else
// fails when a blur comes back: a Tailwind `backdrop-blur-*` on a new pop-up, a `backdrop-filter` in a stylesheet,
// a style prop, or a Facet release that blurs a new surface.
// ---------------------------------------------------------------------------

const ROOT = process.cwd()
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8')

/** Where the app's own code lives: the pages, their parts, the Community Edition's, and the scripts it serves. */
const SCANNED = ['app', 'components', 'lib', 'hooks', 'styles', 'community', 'tracker', 'public']
const SOURCE = /\.(?:tsx?|jsx?|mjs|cjs|css|html)$/

/** Comments may name a filter (the history above, "no backdrop-blur"); only code counts. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`\\])\/\/[^\n]*/gm, '$1')
}

/** Each way a live blur is written, and what it is. A filter set to `none` is the way to switch one off, and passes. */
const LIVE_BLUR: Array<[RegExp, string]> = [
  [/\bbackdrop-(?:blur|saturate|brightness|contrast|grayscale|hue-rotate|invert|opacity|sepia)\b/, 'a Tailwind backdrop utility'],
  [/(?:^|[\s'"`])backdrop-filter(?=[\s'"`])/m, 'the Tailwind backdrop-filter utility'],
  // The space after the colon sits INSIDE the lookahead: outside it, the pattern backs off the space and reads
  // " none" as not "none".
  [/backdrop-filter\s*:(?!\s*none\s*(?:!important\s*)?[;"'`}\n])/, 'a backdrop-filter other than none'],
  [/[bB]ackdropFilter\s*:(?!\s*['"`]none['"`])/, 'a backdropFilter style other than none'],
]

/** What in a file's code draws a live blur: one line per kind found, empty when none. */
function liveBlurs(source: string): string[] {
  const code = stripComments(source)
  return LIVE_BLUR.filter(([pattern]) => pattern.test(code)).map(([, what]) => what)
}

/** A stylesheet's innermost rules (a rule inside @media included), comments removed. */
function rules(css: string): Array<{ selectors: string[]; body: string }> {
  return [...stripComments(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selectors: m[1].split(',').map((s) => s.trim()).filter(Boolean),
    body: m[2],
  }))
}

const blurs = (body: string) => /backdrop-filter\s*:(?!\s*none\b)/.test(body)

describe('no live blur in the app\'s code (R53, R54)', () => {
  it('catches each way of writing one, and passes a filter switched off (control)', () => {
    expect(liveBlurs("const PANEL = 'border bg-[#0f0f0f]/75 backdrop-blur-2xl backdrop-saturate-150'")).toEqual(['a Tailwind backdrop utility'])
    expect(liveBlurs('<span className="bg-black/70 backdrop-blur">')).toEqual(['a Tailwind backdrop utility'])
    expect(liveBlurs('<div className="backdrop-filter backdrop-grayscale">')).toEqual(['a Tailwind backdrop utility', 'the Tailwind backdrop-filter utility'])
    expect(liveBlurs('.band {\n  -webkit-backdrop-filter: blur(24px) saturate(1.5);\n}')).toEqual(['a backdrop-filter other than none'])
    expect(liveBlurs("';backdrop-filter:blur(40px);border:1px'")).toEqual(['a backdrop-filter other than none'])
    expect(liveBlurs('<div className="[backdrop-filter:blur(4px)]">')).toEqual(['a backdrop-filter other than none'])
    expect(liveBlurs("style={{ backdropFilter: 'blur(8px)' }}")).toEqual(['a backdropFilter style other than none'])
    expect(liveBlurs('style={{ WebkitBackdropFilter: blur }}')).toEqual(['a backdropFilter style other than none'])
    // Switched off, or only named in a comment: nothing.
    expect(liveBlurs('.sheet { backdrop-filter: none; -webkit-backdrop-filter: none; }')).toEqual([])
    expect(liveBlurs('.sheet { backdrop-filter: none !important; }')).toEqual([])
    expect(liveBlurs("style={{ backdropFilter: 'none' }}")).toEqual([])
    expect(liveBlurs('// flat, no backdrop-blur and no resting shadow\nconst a = 1')).toEqual([])
    expect(liveBlurs('/* a backdrop-filter: blur(4px) on the block would make it a containing block */')).toEqual([])
    expect(liveBlurs("const url = 'https://example.com/x' // backdrop-blur")).toEqual([])
  })

  it('no file of the app draws one', () => {
    const found: string[] = []
    const walk = (dir: string) => {
      for (const name of readdirSync(join(ROOT, dir))) {
        if (name === 'node_modules' || name === '__tests__' || name.startsWith('.')) continue
        const rel = join(dir, name)
        if (statSync(join(ROOT, rel)).isDirectory()) walk(rel)
        else if (SOURCE.test(name) && !/\.test\.[cm]?[jt]sx?$/.test(name)) {
          for (const what of liveBlurs(read(rel))) found.push(`${rel}: ${what}`)
        }
      }
    }
    for (const top of SCANNED) walk(top)
    expect(found).toEqual([])
  })

  it('tests never reach the stylesheet: Tailwind reads no test file', () => {
    // This file's own examples above are blurred utilities. Read by Tailwind, they were generated into the served CSS
    // (10-12-2026: six rules no element used), where a check of the served stylesheet could no longer tell a real blur
    // from them. tailwind.config.ts leaves every test out of its content.
    const config = read('tailwind.config.ts')
    expect(config).toContain("'!./**/__tests__/**'")
    expect(config).toContain("'!./**/*.test.{js,ts,jsx,tsx}'")
  })
})

describe('Facet draws no live blur either (Facet 0.25.10 and later)', () => {
  const facetCss = readFileSync(createRequire(join(ROOT, 'package.json')).resolve('@ciphera-net/facet/styles'), 'utf8')
  const ours = rules(read('styles/globals.css'))

  it('finds a blurred rule in a sheet, and passes one switched off (control)', () => {
    const sample = rules('.a { backdrop-filter: blur(40px) saturate(1.5); }\n.b { -webkit-backdrop-filter: blur(4px); }\n.c { backdrop-filter: none; }')
    expect(sample.filter((r) => blurs(r.body)).flatMap((r) => r.selectors)).toEqual(['.a', '.b'])
  })

  it('no rule of Facet\'s installed sheet blurs, so a Facet release that brings one back fails here', () => {
    const blurred = [...new Set(rules(facetCss).filter((r) => blurs(r.body)).flatMap((r) => r.selectors))]
    expect(blurred).toEqual([])
  })

  it.each(['.facet-glass', '.facet-glass-layer::before', '.facet-glass-dark'])('%s is drawn in the popover colour, opaque', (selector) => {
    // Facet 0.25.10 draws .facet-glass and .facet-glass-layer::before so itself, and .facet-glass-dark in a fixed
    // dark fill; styles/globals.css keeps all three in the theme's popover colour behind html:root, which also
    // outweighs a background utility passed to one of them.
    const body = ours.filter((r) => r.selectors.includes(`html:root ${selector}`)).map((r) => r.body).join('\n')
    expect(body, `styles/globals.css must fill ${selector} behind html:root`).toContain('background-color: rgb(var(--popover));')
  })
})
