// @vitest-environment node
//
// Pulse's own tracking tag sends the address of the page it runs on. A page whose address is a secret (a report
// link, a team invite) must therefore be on lib/secret-routes.ts, or its secret is stored as a page of Pulse's own
// site. Nothing fails when such a page is added without it: the only symptom is the secret in the data.
//
// So this test walks app/ and asks for a written decision on every page with a variable segment: its first
// segment is a secret root, or the segment is in NOT_SECRET below with the reason it names no right. When it fails
// for a new page:
//   - the address gives a right to whoever holds it (a token, a code, a signed link): add the page's first segment
//     to SECRET_ROUTE_ROOTS, and give the site pulse.ciphera.net its two page rules (`exclude /<root>/*` and
//     `exclude /<root>/**`) before the page can be reached;
//   - it is an id or a name that gives no right: add it to NOT_SECRET with the reason.
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SECRET_ROUTE_ROOTS, isSecretPath } from '@/lib/secret-routes'

const APP = join(process.cwd(), 'app')
const PAGE_FILE = /^page\.(tsx|ts|jsx|js)$/
const VARIABLE = /^\[{1,2}(?:\.\.\.)?([^\]]+)\]{1,2}$/

/**
 * Variable segments that name no right, by the first segment of their page. A page reads its data behind the
 * session (or, for a shared dashboard, behind what its team chose to publish), so holding one of these opens
 * nothing by itself.
 */
const NOT_SECRET: Record<string, Record<string, string>> = {
  demo: { page: "a page name of the public demo" },
  settings: { tab: 'the name of a settings tab' },
  status: { name: "a site's domain, whose team published its status page: the address the team hands out itself" },
  share: {
    id: "the id of a site whose team made its dashboard public: the address the team hands out itself",
    page: 'a page name of the shared dashboard',
  },
  sites: {
    id: "a site's id: the page behind it asks for the session and the team",
    funnelId: "a funnel's id, behind the same session",
    key: "a visitor's key of one day, behind the same session",
  },
}

/**
 * Secret roots with no page in app/ any more, kept on purpose: a link that was already sent may still be opened (it
 * answers the not-found page), and Pulse's own tag must stay off such an address.
 */
const RETIRED_ROOTS = ['install']

/** Segment names that are a secret by what they are called. They can never be waved through as "not a secret". */
const ALWAYS_SECRET = ['token', 'code', 'secret', 'signature', 'invite']

/** Every page of app/ as its URL segments. Route groups and parallel slots add no segment; private folders and
 *  test folders are not routes. */
function pages(dir = APP, prefix: string[] = []): string[][] {
  const out: string[][] = []
  const entries = readdirSync(dir, { withFileTypes: true })
  if (entries.some((e) => e.isFile() && PAGE_FILE.test(e.name))) out.push(prefix)
  for (const e of entries) {
    if (!e.isDirectory() || e.name.startsWith('_') || e.name === '__tests__') continue
    const adds = /^\(.*\)$/.test(e.name) || e.name.startsWith('@') ? [] : [e.name]
    out.push(...pages(join(dir, e.name), [...prefix, ...adds]))
  }
  return out
}

const ALL = pages()
/** [first segment, variable segment's name, the page] for every variable segment of every page. */
const VARIABLES = ALL.flatMap((segments) =>
  segments.flatMap((s) => {
    const m = VARIABLE.exec(s)
    return m ? [{ root: segments[0], name: m[1], page: '/' + segments.join('/') }] : []
  }),
)

describe('the walk of app/ (controls)', () => {
  it('finds the pages this test is about', () => {
    const all = ALL.map((s) => '/' + s.join('/'))
    expect(all).toContain('/r/[token]')
    expect(all).toContain('/join/[code]')
    expect(all).toContain('/sites/[id]')
    expect(all.length).toBeGreaterThan(20)
  })

  it('reads every form of a variable segment', () => {
    expect(VARIABLE.exec('[token]')?.[1]).toBe('token')
    expect(VARIABLE.exec('[...rest]')?.[1]).toBe('rest')
    expect(VARIABLE.exec('[[...page]]')?.[1]).toBe('page')
    expect(VARIABLE.exec('token')).toBeNull()
    expect(VARIABLE.exec('(group)')).toBeNull()
  })
})

describe('every page with a variable segment has a decision', () => {
  it('is under a secret root, or its segment is listed as naming no right', () => {
    const undecided = VARIABLES.filter((v) => !isSecretPath(v.page) && !NOT_SECRET[v.root]?.[v.name]).map(
      (v) => `${v.page} ([${v.name}])`,
    )
    expect(undecided, 'decide for each: a secret root in lib/secret-routes.ts, or a reason in NOT_SECRET').toEqual([])
  })

  it('never lists a token, a code or the like as naming no right', () => {
    const waved = Object.entries(NOT_SECRET).flatMap(([root, names]) =>
      Object.keys(names).filter((n) => ALWAYS_SECRET.includes(n.toLowerCase())).map((n) => `${root}: [${n}]`),
    )
    expect(waved).toEqual([])
    const outside = VARIABLES.filter((v) => ALWAYS_SECRET.includes(v.name.toLowerCase()) && !isSecretPath(v.page)).map((v) => v.page)
    expect(outside, 'a page with such a segment belongs under a secret root').toEqual([])
  })

  it('holds no decision for a page that is gone', () => {
    const live = new Set(VARIABLES.map((v) => `${v.root}/${v.name}`))
    const stale = Object.entries(NOT_SECRET).flatMap(([root, names]) => Object.keys(names).map((n) => `${root}/${n}`)).filter((k) => !live.has(k))
    expect(stale).toEqual([])
    const roots = new Set(ALL.map((s) => s[0]))
    expect(SECRET_ROUTE_ROOTS.filter((r) => !roots.has(r) && !RETIRED_ROOTS.includes(r))).toEqual([])
    expect(RETIRED_ROOTS.filter((r) => !(SECRET_ROUTE_ROOTS as readonly string[]).includes(r) || roots.has(r))).toEqual([])
  })

  it('keeps a root on one list only', () => {
    expect(SECRET_ROUTE_ROOTS.filter((r) => r in NOT_SECRET)).toEqual([])
  })
})

describe('isSecretPath', () => {
  it.each([
    ['/r/AbC_dEf-123', true],
    ['/r/AbC_dEf-123/print', true],
    ['/join/k3Yq9', true],
    ['/r', true],
    ['/R/AbC_dEf-123', true],
    ['/%72/AbC_dEf-123', true],
    ['/JOIN/k3Yq9', true],
    ['/', false],
    ['', false],
    ['/sites', false],
    ['/sites/7b0c7d2e-8f0a-4c56-9d0e-3a1b2c3d4e5f', false],
    ['/share/7b0c7d2e-8f0a-4c56-9d0e-3a1b2c3d4e5f', false],
    ['/reports/r/x', false],
    ['/joinery', false],
    ['/settings/site/general', false],
    ['/demo', false],
  ])('%s -> %s', (path, want) => {
    expect(isSecretPath(path)).toBe(want)
  })

  it('reads a first segment that cannot be decoded as it stands', () => {
    expect(isSecretPath('/%E0%A4%A/x')).toBe(false)
    expect(() => isSecretPath('/%')).not.toThrow()
  })
})
