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
})

describe('Facet\'s blurs are switched off, and its pop-ups drawn solid, until Facet ships without them', () => {
  const facetCss = readFileSync(createRequire(join(ROOT, 'package.json')).resolve('@ciphera-net/facet/styles'), 'utf8')
  const ours = rules(read('styles/globals.css'))

  /** Every selector of Facet's that carries a live blur. */
  const blurred = [...new Set(rules(facetCss).filter((r) => blurs(r.body)).flatMap((r) => r.selectors))]

  it('finds Facet\'s blurred surfaces in its installed sheet (control: the list is not empty while Facet blurs)', () => {
    // Facet 0.25.9 blurs these three. When a Facet release drops its blur this list empties, and so may the
    // switch-offs in styles/globals.css (the test below then has nothing to check).
    if (blurred.length === 0) return
    expect(blurred).toEqual(expect.arrayContaining(['.facet-glass', '.facet-glass-layer::before', '.facet-glass-dark']))
  })

  it.each(['.facet-glass', '.facet-glass-layer::before', '.facet-glass-dark'])('%s, should Facet blur it', (selector) => {
    if (!blurred.includes(selector)) return
    const mine = ours.filter((r) => r.selectors.includes(`html:root ${selector}`))
    expect(mine.length, `styles/globals.css must switch ${selector} off behind html:root`).toBeGreaterThan(0)
    const body = mine.map((r) => r.body).join('\n')
    expect(body).toContain('-webkit-backdrop-filter: none;')
    expect(body).toContain('backdrop-filter: none;')
    // Solid, in the popover colour: Facet's fill lets the page through at 75 to 82%.
    expect(body).toContain('background-color: rgb(var(--popover));')
  })

  it('every blurred rule of Facet\'s is switched off in styles/globals.css, a new one included', () => {
    const missing = blurred.filter((selector) => {
      const body = ours.filter((r) => r.selectors.includes(`html:root ${selector}`)).map((r) => r.body).join('\n')
      return !(body.includes('-webkit-backdrop-filter: none;') && body.includes('backdrop-filter: none;'))
    })
    expect(missing).toEqual([])
  })
})
