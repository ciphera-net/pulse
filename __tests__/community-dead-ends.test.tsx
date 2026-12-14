import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

/**
 * The Community Edition's server has no plan page, no FAQ and no integration guides (those live on pulse.ciphera.net),
 * so nothing in its dashboard may send a person there. Its build swaps lib/edition.ts for community/lib/edition.ts;
 * these tests do the same and read what a person would see.
 */
vi.mock('@/lib/edition', async () => await import('@/community/lib/edition'))

import { hasFeature } from '@/lib/edition'
import NotFound from '@/app/not-found'
import { NAVIGATION } from '@/components/keyboard/ShortcutsOverlay'

describe('the Community Edition sends nobody to a page its server does not have', () => {
  it('has no billing and no public-site guides', () => {
    expect(hasFeature('billing')).toBe(false)
    expect(hasFeature('guides')).toBe(false)
  })

  it('offers no FAQ on the not-found page, only the way home', () => {
    const html = renderToStaticMarkup(<NotFound />)
    expect(html).toContain('href="/"')
    expect(html).not.toContain('/faq')
    expect(html).not.toContain('View FAQ')
  })

  it('lists no Integrations shortcut', () => {
    expect(NAVIGATION.map((row) => row.label)).not.toContain('Integrations')
    expect(NAVIGATION.map((row) => row.label)).toContain('Dashboard')
  })
})
