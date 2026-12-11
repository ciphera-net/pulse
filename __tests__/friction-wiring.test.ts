import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { isExemptFromOnboardingWall, isExemptFromWorkspaceProvisioning } from '@/lib/auth/appRoutes'

/**
 * Wiring guards for three friction findings whose claims live in code SHAPE
 * rather than in behaviour a unit test can reach without standing up the whole
 * marketing shell or the AuthProvider (08-09-2026).
 *
 * Source-text with comments stripped — stripping matters, because the files'
 * own comments quote the forbidden pattern in order to explain it.
 */
const ROOT = join(__dirname, '..')
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8')

function stripComments(src: string): string {
  // 🔴 LINE COMMENTS FIRST, THEN BLOCKS — the order is load-bearing. A line
  // comment can contain `/*` in ordinary prose (context.tsx has
  // "// * /settings/* is EXEMPT"), and stripping blocks first treats that as
  // an opening delimiter: it swallowed 113 lines, including the very code
  // these assertions are about, and the guard then failed on a file that was
  // correct. Removing whole-line comments before looking for blocks makes that
  // impossible.
  const withoutLines = src
    .split('\n')
    .map((line) => line.replace(/^\s*\/\/.*$/, '').replace(/\s\/\/.*$/, ''))
    .join('\n')
  return withoutLines.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '')
}

// ---------------------------------------------------------------------------
// #2 — a control labelled "try" or "get started" opens SIGNUP.
//
// It opened the OPAQUE sign-in form, which greets a first-timer with "Welcome
// back" and asks for a password they never set; the only way forward was a
// "Create Ciphera ID" link at the bottom. The header nav always split these
// two correctly, which is why it went unnoticed.
// ---------------------------------------------------------------------------
describe('every get-started CTA opens signup, not sign-in', () => {
  // The homepage hero, the closing CTA, the features closer and both pricing
  // CTAs left this app with the marketing pages (PULSE-330). Their guards moved
  // with them: pulse-website's `__tests__/get-started-ctas.test.ts` (hero,
  // closing CTA, features closer) and `components/__tests__/PricingSection.test.tsx`
  // (the free-tier CTA starts a signup). The header is the one surface that
  // stayed, because it is dashboard chrome.
  it('the header still offers a real sign-in — this is not a blanket swap', () => {
    const src = stripComments(read('components/marketing/Header.tsx'))
    expect(src).toMatch(/initiateOAuthFlow\(\)/)
    expect(src).toMatch(/initiateSignupFlow\(undefined, \{ from: 'header' \}\)/)
  })
})

// ---------------------------------------------------------------------------
// #13 — accepting an invite must not be interrupted by your OWN unfinished
// workspace. The zero-orgs branch has always exempted /join; the has-orgs
// branch did not, so somebody with an abandoned workspace who clicked a
// colleague's invite was bounced into their own wizard and accepted nothing.
// ---------------------------------------------------------------------------
describe('the onboarding wall exempts /join in BOTH branches', () => {
  const src = stripComments(read('lib/auth/context.tsx'))

  // * Since PULSE-41 the has-orgs branch asks isExemptFromOnboardingWall (one
  // * list, tested, which also exempts /connect) instead of an inline chain —
  // * so this checks that the wall asks it, and that its answer for /join holds.
  it('exempts it where the account already has a workspace', () => {
    const idx = src.indexOf('isSubjectToOnboardingWall(userRole)')
    expect(idx, 'the has-orgs wall must exist').toBeGreaterThan(-1)
    const condition = src.slice(idx, idx + 400)
    expect(condition).toMatch(/!isExemptFromOnboardingWall\(pathname\)/)
    expect(isExemptFromOnboardingWall('/join/abc')).toBe(true)
  })

  // * Since PULSE-41 the zero-orgs branch asks isExemptFromWorkspaceProvisioning
  // * (one list, tested, which also leaves /connect to provision for itself)
  // * instead of an inline chain — the same shape as the has-orgs check above.
  it('and still exempts it where it has none', () => {
    const zero = src.indexOf('organizations.length === 0')
    expect(zero, 'the zero-orgs branch must exist').toBeGreaterThan(-1)
    expect(src.slice(zero, zero + 600)).toMatch(/if \(isExemptFromWorkspaceProvisioning\(pathname\)\) return/)
    expect(isExemptFromWorkspaceProvisioning('/join/abc')).toBe(true)
    expect(isExemptFromWorkspaceProvisioning('/setup/org')).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// #15 — the dashboard's install prompt stays in the app.
//
// The install buttons left for /installation, a MARKETING page whose snippet is written with
// `data-domain="your-site.com"` — so the one thing the person needed, their
// own snippet, was the one thing not on the page they were sent to. They were
// brought back to the site's own settings.
//
// Since 14-11-2026 (owner ruling R11) there is ONE install prompt on the
// dashboard, the banner above the chart. Six blocks each carried their own
// button, and showed it on sites whose script had reported for months: an
// empty block now says why it is empty (components/dashboard/CardEmptyState.tsx)
// and the one way it still leads to settings is for a kind that is switched off.
// ---------------------------------------------------------------------------
describe('the install prompt points at the real snippet, from one place', () => {
  // The blocks that carried an install button of their own (the sixth, the Outbound card, left on 16-11-2026).
  const panels = [
    'components/dashboard/Sources.tsx',
    'components/dashboard/TechSpecs.tsx',
    'components/dashboard/Locations.tsx',
    'components/dashboard/ContentStats.tsx',
    'components/dashboard/ScrollDepthBars.tsx',
  ]

  for (const path of panels) {
    it(`${path.split('/').pop()} carries no install button and no link to settings of its own`, () => {
      const src = stripComments(read(path))
      expect(src).not.toMatch(/Install tracking script/)
      expect(src).not.toMatch(/href: '\/settings\/site\/general'/)
      expect(src).not.toMatch(/href: '\/installation'/)
    })
  }

  it('the banner sends you to your own site\'s settings, or with the setup flow\'s beta to the site\'s setup', () => {
    const src = stripComments(read('components/dashboard/InstallBanner.tsx'))
    expect(src).toMatch(/'\/settings\/site\/general'/)
    expect(src, 'the marketing page shows data-domain="your-site.com"').not.toMatch(/\/installation/)
    // 🔴 And it must say WHICH site, or the settings page opens on whichever
    // one happened to be remembered last.
    expect(src).toMatch(/pulse_active_site/)
    // With the beta, "Set up" opens the site's dashboard, which is the setup until the first visit (R156): a site is
    // in the address, so nothing is remembered first. InstallBanner.test.tsx renders both.
    expect(src).toMatch(/addScriptHref\(siteId\)/)
  })

  it('the one settings link an empty block may show says which site too', () => {
    // "Open site settings", for a kind that is switched off (Outbound links).
    const src = stripComments(read('components/dashboard/CardEmptyState.tsx'))
    expect(src).toMatch(/'\/settings\/site\/general'/)
    expect(src).toMatch(/pulse_active_site/)
  })

  it('NO dashboard panel anywhere points at /installation', () => {
    // The list above names what existed; this catches the next card
    // somebody adds — or renames — with the marketing link copied in.
    const dir = join(ROOT, 'components/dashboard')
    const stale: string[] = []
    let scanned = 0
    for (const name of readdirSync(dir)) {
      if (!name.endsWith('.tsx')) continue
      scanned++
      const src = stripComments(readFileSync(join(dir, name), 'utf8'))
      if (/['"]\/installation['"]/.test(src)) {
        stale.push(name)
      }
    }
    expect(scanned).toBeGreaterThan(20)
    expect(stale, 'these send you to a marketing page whose snippet says your-site.com').toEqual([])
  })

  it("the goals panel keeps a docs link, because that is what its copy is about", () => {
    // Its label is "How to send events": the block stays empty until the site sends one.
    // /settings/site/general shows the snippet and says nothing about events.
    const src = stripComments(read('components/dashboard/GoalStats.tsx'))
    // The host is lib/docs.ts's business; what this pins is that the panel
    // still links to the custom-events doc rather than the install page.
    expect(src).toMatch(/docsUrl\('custom-events'\)/)
    expect(src).not.toMatch(/href: '\/installation'/)
  })
})
