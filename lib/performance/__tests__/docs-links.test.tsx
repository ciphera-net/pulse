import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import catalogue from '../audit-descriptions.json'
import { AUDIT_DOCS_BASE, AUDIT_DOCS_PAGES, auditDocsUrl } from '../docs-links'
import { AuditDescription } from '@/components/surfaces/PerformanceSurface'

// The Performance page sends nobody to another site (15-12-2026). MUST FAIL ON: a description link rendered as
// a link (to Google, Deque, anything); a check's explanation linked anywhere but docs.ciphera.net/pulse/audit; a
// Lighthouse release whose new checks have no page going unnoticed (the count below moves and someone looks).

const descriptions = (catalogue as { descriptions: Record<string, string> }).descriptions

describe("a check's explanation", () => {
  it('is its page on docs, by the check id', () => {
    expect(auditDocsUrl('color-contrast')).toBe(`${AUDIT_DOCS_BASE}/color-contrast`)
    expect(auditDocsUrl('interactive')).toBe(`${AUDIT_DOCS_BASE}/time-to-interactive`)
    expect(auditDocsUrl('max-potential-fid')).toBe(`${AUDIT_DOCS_BASE}/max-potential-first-input-delay`)
    expect(auditDocsUrl('not-a-check')).toBeNull()
    expect(AUDIT_DOCS_BASE.startsWith('https://docs.ciphera.net/')).toBe(true)
    expect(auditDocsUrl('third-party-cookies')).toBe(`${AUDIT_DOCS_BASE}/third-party-cookies`)
    expect(AUDIT_DOCS_PAGES.size).toBe(147)
  })

  it('shows no link in any description of the catalogue', () => {
    let links = 0
    let learnWords = 0
    for (const text of Object.values(descriptions)) {
      const { container, unmount } = render(<p><AuditDescription text={text} /></p>)
      links += container.querySelectorAll('a').length
      if (/\blearn more\b/i.test(container.textContent ?? '')) learnWords += 1
      unmount()
    }
    expect(links).toBe(0)
    expect(learnWords).toBe(0)
  })

  it('has a page for the checks of this catalogue that had an article', () => {
    const ids = Object.keys(descriptions)
    const withPage = ids.filter((id) => auditDocsUrl(id) != null)
    // Lighthouse 13.8.0: 163 checks described. A new release that adds or renames checks moves these numbers.
    expect(ids.length).toBe(163)
    expect(withPage.length).toBeGreaterThanOrEqual(130)
  })
})
