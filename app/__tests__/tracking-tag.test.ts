/**
 * pulse.ciphera.net's own tracking tag (components/PulseOwnTracker.tsx).
 *
 * Until 21-12-2026 this was Pulse's own tag, and this guard kept outbound-link tracking OFF on it: every customer works
 * inside this page, so an outbound click recorded here is a CUSTOMER's destination (on 08-09-2026 fourteen such rows
 * were found and deleted, and the tag was ruled to stop producing them). Since 21-12-2026 the tag is Tiptoey's, whose
 * script reads no data-no-outbound: the Tiptoey site's own settings decide, and outbound links are on there (ruling,
 * 21-12-2026). So the guard now pins the tag itself: Tiptoey's script with the site's domain and key, and no Pulse tag
 * beside it (the two scripts share one install guard and cannot run in one page).
 *
 * This is a source-text guard rather than a render test, and it has to be: `next/script` injects the tag on the
 * client, so it is absent from the server HTML.
 *
 * The guard strips comments first, so the prose above cannot satisfy it. Line comments go only where they start a
 * line: a `//` inside a URL (`src="https://…"`) is code, and an earlier version that dropped every line holding `//`
 * could never see the script's host.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const raw = readFileSync(join(process.cwd(), 'components/PulseOwnTracker.tsx'), 'utf8')
const layout = readFileSync(join(process.cwd(), 'app/layout.tsx'), 'utf8')

/** Source with every block comment and every whole-line comment removed, so only real code is asserted on. */
const code = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/[^\n]*$/gm, '')

describe("pulse.ciphera.net's own tracking tag", () => {
  it('strips comments before asserting (positive control)', () => {
    expect(raw).toContain('Outbound links: from 08-09-2026')
    expect(code).not.toContain('Outbound links: from 08-09-2026')
    expect(raw).toContain('The own analytics never run on a site')
    expect(code).not.toContain('The own analytics never run on a site')
    expect(code).not.toContain('data-no-such-attribute')
  })

  it("is Tiptoey's script, with the site's domain and key", () => {
    expect(code).toContain('src="https://js.tiptoey.com/script.js"')
    expect(code).toContain('data-domain="pulse.ciphera.net"')
    expect(code).toContain('data-site-key="4d10545b55a21dd9"')
  })

  it('carries no Pulse tag beside it', () => {
    expect(code).not.toContain('js.ciphera.net')
  })

  it('leaves file-download tracking to the site settings (no data-no-downloads)', () => {
    expect(code).not.toMatch(/data-no-downloads/)
  })

  it('is mounted by the root layout through the component, never as a bare tag', () => {
    expect(layout).toContain('<PulseOwnTracker />')
    expect(layout).not.toContain('js.ciphera.net/script.js')
    expect(layout).not.toContain('js.tiptoey.com')
  })
})
