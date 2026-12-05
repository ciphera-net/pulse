import { describe, expect, it } from 'vitest'
import { getIntegration, integrations } from '@/lib/integrations'
import { choicesFrom, featuresPayload, trackingScript } from '@/lib/tracking-script'

const PLAIN = '<script defer data-domain="example.com" src="https://js.ciphera.net/script.js"></script>'

describe('the tracking script builder', () => {
  it('prints the plain tag', () => {
    expect(trackingScript('example.com', undefined)).toBe(PLAIN)
  })

  // * Tracker v1.9.0 (14-11-2026) takes every option from the site's saved settings, so the tag never carries one:
  // * no data-no-*, no data-ignore-*, no companion line. A choice that changed the text would send the owner back
  // * to their site to paste it again, which is the hassle this removed.
  it('writes no option of any kind into the tag', () => {
    const text = trackingScript('example.com', undefined)
    expect(text).not.toMatch(/data-no-|data-ignore-|script\.interactions/)
    expect(text.split('\n')).toHaveLength(1)
  })

  it("uses a platform's own wiring, with no flags and no companion line", () => {
    const next = getIntegration('nextjs')
    expect(next?.snippet?.code).toBeTruthy()
    const wired = trackingScript('example.com', next)
    expect(wired).not.toMatch(/^<script defer data-domain/)
    expect(wired).toContain('example.com')
    expect(wired).not.toMatch(/data-no-|data-ignore-|noScroll|noOutbound|noDownloads|script\.interactions/)
  })

  it('every platform snippet in the registry comes out without options', () => {
    for (const integration of integrations) {
      if (!integration.snippet?.code) continue
      const text = trackingScript('example.com', integration)
      expect(text, integration.id).not.toMatch(/data-no-|data-ignore-|script\.interactions|PULSE_FLAGS/)
    }
  })

  it('cuts the domain to hostname characters, so a quote cannot leave data-domain', () => {
    const text = trackingScript('evil.com" src="https://attacker.example/x.js', undefined)
    expect(text).toBe('<script defer data-domain="evil.comsrchttpsattacker.examplex.js" src="https://js.ciphera.net/script.js"></script>')
  })
})

// * Tracker v1.12.0 (04-12-2026): the tag carries the site's own key, so a visit still finds its site where the
// * address alone would refuse it. The key is 16 characters of 0-9a-f, given by the server.
const KEY = '90a89df27dc1d0fd'
const KEYED = '<script defer data-domain="example.com" data-site-key="90a89df27dc1d0fd" src="https://js.ciphera.net/script.js"></script>'

describe("the site's key in the tag", () => {
  it('stands straight after the address in the plain tag', () => {
    expect(trackingScript('example.com', undefined, KEY)).toBe(KEYED)
  })

  // * A site whose key the page has not loaded gets the tag without one, and that tag works. An empty or a made-up
  // * key would be pasted into a site and sent with every visit from then on.
  it('is left out when it is missing or is not a key, and the tag is then byte for byte the plain one', () => {
    const notKeys = [undefined, null, '', '90a89df27dc1d0f', '90a89df27dc1d0fd0', '90A89DF27DC1D0FD', 'zzzzzzzzzzzzzzzz', ' 90a89df27dc1d0fd', '90a89df27dc1d0fd\n']
    for (const notAKey of notKeys) {
      expect(trackingScript('example.com', undefined, notAKey), JSON.stringify(notAKey)).toBe(PLAIN)
    }
  })

  it('cannot be used to leave its attribute: a value with a quote in it is no key', () => {
    expect(trackingScript('example.com', undefined, '90a89df27d" src="https://attacker.example/x.js')).toBe(PLAIN)
  })

  it("is written exactly once into every platform's own wiring, and not at all without a key", () => {
    let wired = 0
    for (const integration of integrations) {
      if (!integration.snippet?.code) continue
      wired++
      const plain = trackingScript('example.com', integration)
      const keyed = trackingScript('example.com', integration, KEY)
      expect(plain, integration.id).not.toMatch(/site-key/)
      expect(keyed.split(KEY), integration.id).toHaveLength(2)
      expect(keyed, integration.id).toMatch(/site-key/)
      expect(keyed, integration.id).toContain('example.com')
      // Something that is not a key leaves the platform's snippet exactly as it was.
      expect(trackingScript('example.com', integration, 'not-a-key'), integration.id).toBe(plain)
    }
    // Non-vacuous: the registry does hold platforms with wiring of their own.
    expect(wired).toBeGreaterThan(3)
  })
})

describe("the site's settings the pages edit", () => {
  // * The Do Not Track and Global Privacy Control choices left on 05-12-2026: every site counts those browsers.
  it('a site with nothing stored: every feature on, interactions off', () => {
    expect(choicesFrom(undefined)).toEqual({
      features: { scroll: true, outbound: true, downloads: true },
      interactions: false,
      kinds: { clicks: true, copy: true, forms: true },
    })
  })

  it('reports the keys it owns, for a merge over the stored object', () => {
    expect(featuresPayload(choicesFrom({ storage: 'session', scroll: false }))).toEqual({
      scroll: false, outbound: true, downloads: true, interactions: false, clicks: true, copy: true, forms: true,
    })
  })

  // The version lock (Subresource Integrity) was removed on 07-11-2026. A site that saved General before then still
  // carries `sri` in script_features, sometimes true: nothing reads it, and a save must leave it as it was.
  it('never writes sri, so a merge leaves a stored one as it was and nothing reads it', () => {
    const stored = { sri: true, scroll: true }
    const merged = { ...stored, ...featuresPayload(choicesFrom(stored)) }
    expect(merged.sri).toBe(true)
    expect(Object.keys(featuresPayload(choicesFrom(stored)))).not.toContain('sri')
    expect('sri' in choicesFrom(stored)).toBe(false)
  })
})
