import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import NotFound from '../not-found'

// The not-found page's two buttons are as tall as the sign-in page's (48 px, h-12), not Facet's default (h-9).
describe('the not-found page', () => {
  it("draws its buttons at the sign-in page's height", () => {
    const html = renderToStaticMarkup(<NotFound />)
    const buttons = [...html.matchAll(/<button[^>]*class="([^"]*)"/g)].map((m) => m[1].split(/\s+/))
    expect(buttons).toHaveLength(2)
    for (const classes of buttons) {
      expect(classes).toContain('h-12')
      expect(classes).not.toContain('h-9')
    }
  })

  it('offers the way home and, on Cloud, the FAQ', () => {
    const html = renderToStaticMarkup(<NotFound />)
    expect(html).toContain('href="/"')
    expect(html).toContain('href="/faq"')
  })
})
