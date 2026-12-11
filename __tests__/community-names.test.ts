// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { rootMetadata as cloud, SITE_NAME as CLOUD_NAME } from '@/lib/root-metadata'
import { rootMetadata as community, SITE_NAME as COMMUNITY_NAME } from '@/community/lib/root-metadata'
import { metadata as shareMetadata } from '@/app/share/[id]/layout'

/**
 * The name a tab, a page title's suffix and a link's card carry: "Pulse Analytics" in Cloud, "Pulse Community Edition"
 * in that edition (since 10-12-2026). The Community Edition's build swaps lib/root-metadata.ts for its own.
 */
describe("the product's name in the metadata", () => {
  it('stays "Pulse Analytics" in Cloud', () => {
    expect(CLOUD_NAME).toBe('Pulse Analytics')
    expect(cloud.title).toEqual({ default: 'Pulse Analytics: privacy-first web analytics', template: '%s | Pulse Analytics' })
    expect(cloud.openGraph?.siteName).toBe('Pulse Analytics')
    expect(shareMetadata.openGraph?.siteName).toBe('Pulse Analytics')
  })

  it('is "Pulse Community Edition" in the Community Edition, and "Pulse Analytics" is nowhere in it', () => {
    expect(COMMUNITY_NAME).toBe('Pulse Community Edition')
    expect(community.title).toEqual({ default: 'Pulse Community Edition', template: '%s | Pulse Community Edition' })
    expect(community.openGraph?.siteName).toBe('Pulse Community Edition')
    expect(community.openGraph?.title).toBe('Pulse Community Edition')
    expect(community.twitter?.title).toBe('Pulse Community Edition')
    expect(JSON.stringify(community)).not.toContain('Pulse Analytics')
  })
})
