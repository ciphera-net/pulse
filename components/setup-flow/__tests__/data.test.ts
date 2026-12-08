import { describe, expect, it } from 'vitest'
import { integrations, type Integration } from '@/lib/integrations'
import { CSP_DIRECTIVES } from '@/lib/tracking-script'
import { cdnUrl } from '@/lib/cdn'
import { ASSISTANTS, assistantPrompt, scriptFor, tagFor, type FlowSite } from '../data'

// The setup flow's prompt and links (R43), from a real site's values. The three kinds of platform the registry
// knows are taken from the registry itself, so a registry change cannot leave a kind untested.
const KEY = '0123456789abcdef'
const SITE: FlowSite = { id: '11111111-0000-0000-0000-000000000001', domain: 'example.com', name: 'Example', siteKey: KEY }
const withCode = integrations.find((i) => i.snippet?.code && i.installMethod !== 'plugin') as Integration
const plugin = integrations.find((i) => i.installMethod === 'plugin' && i.snippet?.cta) as Integration
const tagOnly = integrations.find((i) => !i.snippet?.code && !(i.installMethod === 'plugin' && i.snippet?.cta)) as Integration

describe('the platforms this file is tested with', () => {
  it('has one of each kind in the registry', () => {
    expect(withCode).toBeTruthy()
    expect(plugin).toBeTruthy()
    expect(tagOnly).toBeTruthy()
  })
})

describe('scriptFor and tagFor', () => {
  it('write the site key straight after the domain', () => {
    expect(tagFor(SITE)).toContain(`data-domain="example.com" data-site-key="${KEY}"`)
    expect(scriptFor(SITE, withCode)).toContain(KEY)
  })
  it('write no key when the page has none, and none that is not a key', () => {
    expect(tagFor({ ...SITE, siteKey: null })).not.toContain('data-site-key')
    expect(tagFor({ ...SITE, siteKey: 'not-a-key"><script>' })).not.toContain('data-site-key')
    expect(tagFor({ ...SITE, siteKey: 'not-a-key"><script>' })).not.toContain('<script>alert')
  })
})

describe('assistantPrompt', () => {
  it('names the site and the platform, and carries the CSP directives', () => {
    for (const p of [withCode, plugin, tagOnly]) {
      const prompt = assistantPrompt(SITE, p)
      expect(prompt).toContain('Site: example.com')
      expect(prompt).toContain(`Built with: ${p.name}`)
      expect(prompt).toContain(CSP_DIRECTIVES)
    }
  })
  it('hands a platform with wiring of its own the app\'s own text for it, with the key', () => {
    const prompt = assistantPrompt(SITE, withCode)
    expect(prompt).toContain(scriptFor(SITE, withCode))
    expect(prompt).toContain(KEY)
  })
  it('hands a platform with a plugin its note and its link, and no tag', () => {
    const prompt = assistantPrompt(SITE, plugin)
    expect(prompt).toContain(plugin.snippet!.cta!.url)
    expect(prompt).not.toContain('data-domain=')
  })
  it('hands every other platform the tag, with the key', () => {
    const prompt = assistantPrompt(SITE, tagOnly)
    expect(prompt).toContain(tagFor(SITE))
    expect(prompt).toContain(`data-site-key="${KEY}"`)
  })
})

describe('ASSISTANTS', () => {
  it('are Claude, ChatGPT and Cursor, in that order (R43)', () => {
    expect(ASSISTANTS.map((a) => a.id)).toEqual(['claude', 'chatgpt', 'cursor'])
  })
  it('carry the whole prompt in the link, encoded, to the vendor\'s own address', () => {
    const prompt = assistantPrompt(SITE, withCode)
    const hosts: Record<string, string> = { claude: 'claude.ai', chatgpt: 'chatgpt.com', cursor: 'cursor.com' }
    for (const a of ASSISTANTS) {
      const url = new URL(a.open(prompt))
      expect(url.protocol).toBe('https:')
      expect(url.hostname).toBe(hosts[a.id])
      const carried = [...url.searchParams.values()]
      expect(carried).toContain(prompt)
    }
  })
  it('draw their marks from Pulse\'s own copies, so the page contacts no vendor before the click', () => {
    // cdnUrl: Pulse's CDN folder in Cloud (cdn.ciphera.net/pulse), the server's own /assets copies in the Community
    // Edition (community/lib/cdn.ts).
    for (const a of ASSISTANTS) {
      expect(a.mark.startsWith(cdnUrl('/connect/'))).toBe(true)
      expect(a.mark).not.toMatch(/claude\.ai|anthropic|chatgpt\.com|openai|cursor\.(com|sh)/)
    }
  })
})
