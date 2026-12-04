import { describe, it, expect } from 'vitest'
import { developerEmail, developerEmailHref, INTEGRATIONS_URL } from '@/lib/setup/developer-email'
import { trackingScript } from '@/lib/tracking-script'

// The install step's "Email to developer" message (options round 29-11-2026: option A, message E3). The words are the
// ruled ones: a change here is a copy change and goes through a copy round first.
describe('the developer email', () => {
  it('carries the ruled subject and lines, the universal tag and the guides', () => {
    const { subject, body } = developerEmail('example.com')
    expect(subject).toBe('Please add the Pulse script to example.com')
    expect(body.split('\r\n')).toEqual([
      'Hi,',
      '',
      "I've signed up for Pulse Analytics for example.com. Could you add its script to the head of every page?",
      '',
      '<script defer data-domain="example.com" src="https://js.ciphera.net/script.js"></script>',
      '',
      `There is a guide for each platform at ${INTEGRATIONS_URL}. Once it's in, I'll see the visits in Pulse.`,
      '',
      'Thanks',
    ])
    expect(body).toContain(trackingScript('example.com', undefined))
    expect(INTEGRATIONS_URL).toBe('https://pulse.ciphera.net/integrations')
  })

  // * The tag is the one the dashboard shows for the site, so it carries the site's key when the page has it
  // * (tracker v1.12.0). The ruled words around it do not change.
  it("carries the site's key in the tag when it is given one, and today's tag when it is not", () => {
    const key = '90a89df27dc1d0fd'
    const lines = developerEmail('example.com', key).body.split('\r\n')
    const plain = developerEmail('example.com').body.split('\r\n')
    expect(lines[4]).toBe('<script defer data-domain="example.com" data-site-key="90a89df27dc1d0fd" src="https://js.ciphera.net/script.js"></script>')
    expect(lines.filter((_, i) => i !== 4)).toEqual(plain.filter((_, i) => i !== 4))
    expect(developerEmail('example.com', key).subject).toBe(developerEmail('example.com').subject)
    // Something that is not a key writes nothing.
    expect(developerEmail('example.com', 'not-a-key').body).toBe(developerEmail('example.com').body)
    expect(developerEmail('example.com', null).body).toBe(developerEmail('example.com').body)
    // The link carries the same body.
    const params = new URLSearchParams(developerEmailHref('example.com', key).slice('mailto:?'.length))
    expect(params.get('body')).toBe(developerEmail('example.com', key).body)
  })

  it('is a mailto link with no recipient, whose subject and body decode back exactly', () => {
    const href = developerEmailHref('example.com')
    expect(href.startsWith('mailto:?subject=')).toBe(true)
    const params = new URLSearchParams(href.slice('mailto:?'.length))
    expect([...params.keys()]).toEqual(['subject', 'body'])
    expect(params.get('subject')).toBe(developerEmail('example.com').subject)
    expect(params.get('body')).toBe(developerEmail('example.com').body)
    expect(href).not.toMatch(/[\s"<>]/)
  })

  it('keeps a hostile domain to hostname characters, so it cannot add a header or break the tag', () => {
    const { subject, body } = developerEmail('evil.com"\r\nBcc: x@y.z<script>')
    expect(subject).toBe('Please add the Pulse script to evil.comBccxy.zscript')
    expect(body.split('\r\n')).toHaveLength(9)
    expect(body).toContain('<script defer data-domain="evil.comBccxy.zscript" src="https://js.ciphera.net/script.js"></script>')
  })
})
