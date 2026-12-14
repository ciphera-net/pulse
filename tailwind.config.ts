import type { Config } from 'tailwindcss'
import plugin from 'tailwindcss/plugin'
import { darkGroundVariables, rampColors, rampVariables } from './styles/themeRamp'
import { BASE_TILE, baseTileSvg, tileSize } from './lib/skeleton/dither'

// * Themed colour ramps (PULSE-31). The variables are emitted from the same
// * module that defines the colour keys, so the two cannot disagree.
const ramp = rampVariables()

const themeRampPlugin = plugin(({ addBase }) => {
  addBase({
    ':root': ramp.dark,
    ':root.light': ramp.light,
    '@media (prefers-color-scheme: light)': { ':root.theme-system': ramp.light },
    // * A subtree on a ground that is dark in both themes (a scrim, a darkened capture, a black chip) keeps the dark
    // * palette: its white text stays white in the light theme (darkGroundVariables, styles/themeRamp.ts).
    '.dark-ground': darkGroundVariables(),
  })
})

// * The skeleton's still dither pattern (lib/skeleton/dither.ts), as a picture in a CSS variable. Emitted from the
// * module that also draws the band's glyphs in the browser, so the two stand on one grid and cannot drift.
// * base64, so the stylesheet stays plain ASCII: each glyph is exactly four characters of it, which compresses as
// * well as the glyphs themselves would.
const skeletonDitherPlugin = plugin(({ addBase }) => {
  const { width, height } = tileSize(BASE_TILE)
  addBase({
    ':root': {
      '--skeleton-dither': `url("data:image/svg+xml;base64,${Buffer.from(baseTileSvg(), 'utf8').toString('base64')}")`,
      '--skeleton-dither-size': `${width}px ${height}px`,
    },
  })
})

// * Container queries, without a dependency. `cq-[700px]:flex` applies where the nearest CONTAINER (an ancestor
// * carrying `[container-type:inline-size]`) is at least that wide; `cqmax-[699.98px]:` where it is at most that (one word:
// * `cq-max-[...]` would be read as the first variant with a value it does not know, and build nothing).
// * For a part that must lay itself out by the room IT has: the app's sidebar, open or closed, changes a page's
// * room by about 190 px, which a window breakpoint (`lg:`) cannot see. The Pages page was the first to need it
// * (18-11-2026: at a 1024 px window with the sidebar open its list had 655 px and drew the columns of 1024).
// * Sorted by size, so of two rules that both hold the wider one wins. (An arbitrary `[@container(...)]:` variant
// * is sorted by its text instead: "1100px" would come before "380px" and lose.)
const containerQueryPlugin = plugin(({ matchVariant }) => {
  const px = (v: { value: string }) => parseFloat(v.value)
  matchVariant('cq', (value) => `@container (min-width: ${value})`, { sort: (a, z) => px(a) - px(z) })
  matchVariant('cqmax', (value) => `@container (max-width: ${value})`, { sort: (a, z) => px(z) - px(a) })
})

const config: Config = {
  presets: [
    require('@ciphera-net/facet-tailwind').default,
  ],
  darkMode: 'class',
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    // lib/ holds JSX too (the integration registry's inline icons carry
    // `fill-white`); without this glob those utilities are never generated and
    // the 21 black-only brand logos silently render fill:black on the dark UI.
    './lib/**/*.{js,ts,jsx,tsx,mdx}',
    './node_modules/@ciphera-net/facet/dist/**/*.{js,mjs,cjs}',
    // facet-hold (the hold-to-confirm button, its dialog, the Undo bar) ships
    // Tailwind classes in its own package: the facet glob above does not match
    // it, and without this line the hold renders unstyled.
    './node_modules/@ciphera-net/facet-hold/dist/**/*.{js,mjs,cjs}',
    // Tests are never served, so their class names must not reach the stylesheet. Read, the no-live-blur guard's
    // own examples (`backdrop-blur-2xl`, `[backdrop-filter:blur(4px)]`, …) put six blurred utilities in the served CSS
    // on 10-12-2026 that no element used. A class a page uses is in the page's own file, so nothing served is lost.
    '!./**/__tests__/**',
    '!./**/*.test.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      keyframes: {
        'cell-highlight': {
          '0%': { backgroundColor: 'transparent' },
          '100%': { backgroundColor: 'var(--highlight)' },
        },
        'cell-flash': {
          '0%': { backgroundColor: 'transparent' },
          '50%': { backgroundColor: 'var(--highlight)' },
          '100%': { backgroundColor: 'transparent' },
        },
        'fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        shimmer: {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(400%)' },
        },
      },
      animation: {
        'cell-highlight': 'cell-highlight 0.5s ease forwards',
        'cell-flash': 'cell-flash 0.6s ease forwards',
        'fade-in': 'fade-in 150ms ease-out',
        shimmer: 'shimmer 1.2s ease-in-out infinite',
      },
      fontFamily: {
        sans: ['var(--font-geist-sans)', 'Geist', 'system-ui', 'sans-serif'],
        // * One-family system (Space Grotesk retired 18-07-2026): `display`
        // * aliases the Geist sans stack so existing font-display consumers keep
        // * working — a future display face is a facet-tokens change, not a font load.
        display: ['var(--font-geist-sans)', 'Geist', 'system-ui', 'sans-serif'],
        mono: ['var(--font-jetbrains-mono)', '"JetBrains Mono"', 'monospace'],
      },
      colors: {
        // * Themed ramps (PULSE-31, design §4.4 revision E1): `neutral-*`,
        // * `white` and the status hues read CSS variables, defined in
        // * styles/themeRamp.ts. Dark = Tailwind's own defaults (byte-identical);
        // * light = the approved mapping. `neutral-800` is therefore "the step
        // * above the hairline", not a fixed grey. `black` is left alone (scrims
        // * stay dark); `paper` is literal white for the few places that mean
        // * paper in either theme (the card-network logo chips).
        ...rampColors(),
        paper: '#ffffff',
        background: 'rgb(var(--background) / <alpha-value>)',
        foreground: 'rgb(var(--foreground) / <alpha-value>)',
        card: {
          DEFAULT: 'rgb(var(--card) / <alpha-value>)',
          foreground: 'rgb(var(--card-foreground) / <alpha-value>)',
        },
        popover: {
          DEFAULT: 'rgb(var(--popover) / <alpha-value>)',
          foreground: 'rgb(var(--popover-foreground) / <alpha-value>)',
        },
        primary: {
          DEFAULT: 'rgb(var(--primary) / <alpha-value>)',
          foreground: 'rgb(var(--primary-foreground) / <alpha-value>)',
        },
        secondary: {
          DEFAULT: 'rgb(var(--secondary) / <alpha-value>)',
          foreground: 'rgb(var(--secondary-foreground) / <alpha-value>)',
        },
        border: 'rgb(var(--border) / <alpha-value>)',
        input: 'rgb(var(--input) / <alpha-value>)',
        ring: 'rgb(var(--ring) / <alpha-value>)',
        // An object, like every other paired token here: a flat value replaced
        // the preset's whole `destructive` entry, foreground included, so
        // `text-destructive-foreground` did not exist and every destructive
        // button drew its label in the inherited colour instead of the token.
        destructive: {
          DEFAULT: 'rgb(var(--destructive) / <alpha-value>)',
          foreground: 'rgb(var(--destructive-foreground) / <alpha-value>)',
        },
        muted: {
          DEFAULT: 'rgb(var(--muted) / <alpha-value>)',
          foreground: 'rgb(var(--muted-foreground) / <alpha-value>)',
        },
      },
      transitionTimingFunction: {
        apple: 'var(--ease-apple)',
      },
      transitionDuration: {
        fast: '150ms',
        base: '250ms',
        slow: '400ms',
        gentle: '600ms',
      },
      fontSize: {
        'display-lg': ['48px', { lineHeight: '1.05', letterSpacing: '-0.02em' }],
        display: ['36px', { lineHeight: '1.1', letterSpacing: '-0.015em' }],
        'title-1': ['24px', { lineHeight: '1.2', letterSpacing: '-0.01em' }],
        'title-2': ['18px', { lineHeight: '1.3', letterSpacing: '-0.005em' }],
        'title-3': ['14px', { lineHeight: '1.4' }],
        body: ['14px', { lineHeight: '1.5' }],
        caption: ['12px', { lineHeight: '1.4' }],
        'micro-label': ['11px', { lineHeight: '1', letterSpacing: '0.08em' }],
      },
    },
  },
  plugins: [
    themeRampPlugin,
    skeletonDitherPlugin,
    containerQueryPlugin,
    require('@tailwindcss/typography'),
    require('tailwindcss-animate'),
  ],
}
export default config
