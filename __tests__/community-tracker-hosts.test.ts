/**
 * The Community Edition's install tag (community/lib/tracker-hosts.ts through lib/tracking-script.ts): the server names
 * itself for the script and, as data-api, for the events, on every platform, since the registry's platform snippets
 * name Cloud's hosts. A tag naming Cloud would send a self-hosted site's visits to Cloud.
 */
import { describe, expect, it, vi } from 'vitest'

const ORIGIN = 'https://analytics.example.org'
vi.mock('@/lib/env', () => ({ env: { NEXT_PUBLIC_APP_URL: 'https://analytics.example.org' } }))
vi.mock('@/lib/tracker-hosts', () => import('../community/lib/tracker-hosts'))
vi.mock('@/lib/setup/integrations-guide', () => import('../community/lib/setup/integrations-guide'))

import { CSP_DIRECTIVES, trackingScript } from '@/lib/tracking-script'
import { getIntegration } from '@/lib/integrations'
import { developerEmail } from '@/lib/setup/developer-email'
import { checkView } from '@/components/settings/pages/general/install-check'

describe("the Community Edition's install tag", () => {
  it('names the server for the script and the events', () => {
    expect(trackingScript('example.com', undefined, '0123456789abcdef')).toBe(
      `<script defer data-domain="example.com" data-site-key="0123456789abcdef" data-api="${ORIGIN}" src="${ORIGIN}/script.js"></script>`,
    )
  })

  it('is the same universal tag on a platform whose own snippet names Cloud', () => {
    const nextjs = getIntegration('nextjs')
    expect(nextjs?.snippet?.code).toContain('js.ciphera.net')
    const tag = trackingScript('example.com', nextjs, null)
    expect(tag).toBe(`<script defer data-domain="example.com" data-api="${ORIGIN}" src="${ORIGIN}/script.js"></script>`)
    expect(tag).not.toContain('ciphera.net')
  })

  it("gives a site's CSP the server's origin", () => {
    expect(CSP_DIRECTIVES).toBe(`script-src ${ORIGIN}; connect-src ${ORIGIN}`)
  })
})

describe("the Community Edition's developer email", () => {
  it("gives the server's own tag and no link to Cloud's guides, whose tags name Cloud", () => {
    const { body } = developerEmail('example.com', '0123456789abcdef')
    expect(body).toContain(`data-api="${ORIGIN}" src="${ORIGIN}/script.js"`)
    expect(body).toContain("Once it's in, I'll see the visits in Pulse.")
    expect(body).not.toContain('ciphera.net')
    expect(body).not.toContain('There is a guide')
  })
})

describe("the Community Edition's install check", () => {
  it("names the server as the host a site's policy blocks", () => {
    const view = checkView(
      {
        status: 'done',
        started_at: '2026-12-08T12:00:00Z',
        finished_at: '2026-12-08T12:00:05Z',
        passed: false,
        steps: [{ key: 'script', state: 'fail', cause: 'blocked_csp' }],
      },
      'example.com',
      Date.parse('2026-12-08T12:00:30Z'),
      'banner',
    )!
    expect(view.lines[0].caption).toBe("Your site's Content Security Policy blocks analytics.example.org.")
  })
})
