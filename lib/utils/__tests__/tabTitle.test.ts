// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'fs'
import { join } from 'path'

/**
 * A site page's tab title (lib/utils/tabTitle.ts): "… | Pulse" in Cloud, as it always was, and "… | Pulse Community
 * Edition" in that edition, the name its root layout's template ends every other tab with. The pages that name their
 * site set the title themselves once the site has loaded, so a page that wrote "| Pulse" by hand replaced the edition's
 * name on every site page.
 */

afterEach(() => {
  vi.resetModules()
  vi.doUnmock('@/lib/edition')
})

// The helper reads the name from whichever edition file the build loads (the Community Edition's build replaces
// lib/edition.ts with community/lib/edition.ts); each case loads it with one of them.
async function loadIn(edition: 'cloud' | 'community') {
  if (edition === 'community') vi.doMock('@/lib/edition', async () => await import('@/community/lib/edition'))
  return import('../tabTitle')
}

describe("a site page's tab title", () => {
  it('ends with "| Pulse" in Cloud, byte for byte as before', async () => {
    const { tabTitle } = await loadIn('cloud')
    expect(tabTitle('Pages · example.com')).toBe('Pages · example.com | Pulse')
    expect(tabTitle('example.com')).toBe('example.com | Pulse')
  })

  it('ends with "| Pulse Community Edition" in the Community Edition, as its root template ends every other tab', async () => {
    const { tabTitle } = await loadIn('community')
    expect(tabTitle('Pages · example.com')).toBe('Pages · example.com | Pulse Community Edition')
    expect(tabTitle('Funnels')).toMatch(/ \| Pulse Community Edition$/)
    const { rootMetadata } = await import('@/community/lib/root-metadata')
    expect(rootMetadata.title).toMatchObject({ template: '%s | Pulse Community Edition' })
  })
})

describe('the pages that set their own tab title', () => {
  const root = process.cwd()
  const files: string[] = []
  const walk = (dir: string) => {
    for (const name of readdirSync(join(root, dir))) {
      const rel = join(dir, name)
      if (name === 'node_modules' || name === '__tests__' || name.startsWith('.')) continue
      if (statSync(join(root, rel)).isDirectory()) walk(rel)
      else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) files.push(rel)
    }
  }
  for (const dir of ['app', 'components', 'lib', 'community']) walk(dir)

  const assignments = files.flatMap((file) =>
    readFileSync(join(root, file), 'utf8')
      .split('\n')
      .map((line, i) => ({ where: `${file}:${i + 1}`, line }))
      .filter(({ line }) => /document\.title\s*=/.test(line)),
  )

  it('are found: the walk sees the site pages that set a title', () => {
    const where = assignments.map((a) => a.where.split(':')[0])
    for (const page of ['components/surfaces/DashboardSurface.tsx', 'components/pages/list/PagesListPage.tsx', 'components/surfaces/FunnelsSurface.tsx']) {
      expect(where, page).toContain(page)
    }
  })

  it('end it through tabTitle, never with a literal "| Pulse" that drops the edition\'s name', () => {
    expect(assignments.filter(({ line }) => /\|\s*Pulse['"`]/.test(line)).map((a) => a.where)).toEqual([])
    // A growth report's public page names the product in full ("| Pulse Analytics"), as a report link's card does; it
    // is Cloud's alone (the Community Edition leaves components/reports/ out).
    const site = assignments.filter(({ where }) => !where.startsWith('components/reports/'))
    expect(site.length).toBeGreaterThanOrEqual(13)
    for (const { where, line } of site) expect(line, where).toContain('tabTitle(')
  })
})
