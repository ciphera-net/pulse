// @vitest-environment node
/**
 * The Community Edition's build switch (scripts/community-edition.mjs; Community Edition plan §19). What these pin:
 * - the edition is Cloud unless PULSE_EDITION says `community` exactly, and an unknown value stops the build instead
 *   of quietly building Cloud;
 * - a file under community/ replaces the file at the same path, and one whose counterpart is missing is an error (a
 *   renamed Cloud file must never leave its replacement unused);
 * - the swap happens on the RESOLVED path, so every way of importing the file is caught, and a `?query` survives;
 * - what the Community Edition leaves out (LEFT_OUT: the paid features, Cloud's own parts) is absent from its tree,
 *   refused by its build with the importer named, and a left-out route answers "not found" in this repository's build.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildEdition,
  communityCacheVersion,
  communityReplacements,
  CommunityReplacementPlugin,
  isLeftOut,
  LEFT_OUT,
  LEFT_OUT_DESTINATION,
  leftOutRouteAddresses,
  leftOutRouteStandIns,
  ROUTE_STAND_INS,
  routeAddress,
} from '../scripts/community-edition.mjs'
import {
  filesReachingRefused,
  importsOf,
  resolveSpecifier,
  rewriteCommunitySpecifiers,
  rewriteStandInSpecifiers,
  sourceFiles,
  WALK_SKIPS,
  writeCommunityTree,
} from '../scripts/community-tree.mjs'

const ROOT = join(__dirname, '..')

describe('buildEdition', () => {
  it('is Cloud unless PULSE_EDITION is exactly community', () => {
    expect(buildEdition(undefined)).toBe('cloud')
    expect(buildEdition('')).toBe('cloud')
    expect(buildEdition('cloud')).toBe('cloud')
    expect(buildEdition('community')).toBe('community')
  })

  it('refuses any other value', () => {
    expect(() => buildEdition('Community')).toThrow(/PULSE_EDITION/)
    expect(() => buildEdition('ce')).toThrow(/PULSE_EDITION/)
  })
})

describe('communityReplacements, on this repository', () => {
  it('maps every community/ file to an existing file at the same path', () => {
    const map = communityReplacements(ROOT)
    expect(map.size).toBeGreaterThan(0)
    expect(map.get(join(ROOT, 'lib/env.ts'))).toBe(join(ROOT, 'community/lib/env.ts'))
    for (const [original, replacement] of map) {
      expect(replacement.startsWith(join(ROOT, 'community'))).toBe(true)
      expect(original).toBe(replacement.replace(join(ROOT, 'community'), ROOT))
    }
  })
})

describe('communityReplacements, on a made-up tree', () => {
  let dir = ''
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true })
    dir = ''
  })
  const file = (path: string) => {
    mkdirSync(join(dir, path, '..'), { recursive: true })
    writeFileSync(join(dir, path), 'export {}\n')
  }

  it('fails on a replacement with no counterpart', () => {
    dir = mkdtempSync(join(tmpdir(), 'ce-switch-'))
    file('community/lib/gone.ts')
    expect(() => communityReplacements(dir)).toThrow(/community\/lib\/gone\.ts replaces nothing/)
  })

  it('leaves tests and type declarations out', () => {
    dir = mkdtempSync(join(tmpdir(), 'ce-switch-'))
    file('lib/a.ts')
    file('community/lib/a.ts')
    file('community/lib/__tests__/a.test.ts')
    file('community/lib/b.test.ts')
    file('community/types.d.ts')
    const map = communityReplacements(dir)
    expect([...map.keys()]).toEqual([join(dir, 'lib/a.ts')])
  })

  it('has nothing to replace without a community/ folder', () => {
    dir = mkdtempSync(join(tmpdir(), 'ce-switch-'))
    file('lib/a.ts')
    expect(communityReplacements(dir).size).toBe(0)
  })
})

describe('CommunityReplacementPlugin', () => {
  type Hook = (data: Record<string, unknown>) => void
  /** Drives the plugin through webpack's hooks, as a compilation would: the factory's beforeResolve and afterResolve. */
  function hooksOf(plugin: CommunityReplacementPlugin) {
    const tapped: { before: Hook | null; after: Hook | null } = { before: null, after: null }
    plugin.apply({
      hooks: {
        normalModuleFactory: {
          tap: (_: string, onFactory: (factory: unknown) => void) =>
            onFactory({
              hooks: {
                beforeResolve: { tap: (_n: string, cb: Hook) => (tapped.before = cb) },
                afterResolve: { tap: (_n: string, cb: Hook) => (tapped.after = cb) },
              },
            }),
        },
      },
    } as never)
    if (!tapped.before || !tapped.after) throw new Error('the plugin did not tap both hooks')
    return tapped as { before: Hook; after: Hook }
  }
  const afterResolveOf = (plugin: CommunityReplacementPlugin) => hooksOf(plugin).after as (data: { createData?: { resource?: string } }) => void

  it('refuses a listed package, naming the importer, and lets everything else through', () => {
    const plugin = new CommunityReplacementPlugin(new Map(), ['@ciphera-net/tessera'])
    const { before } = hooksOf(plugin)
    expect(() => before({ request: '@ciphera-net/tessera', contextInfo: { issuer: '/r/lib/auth/x.ts' } })).toThrow(
      /must not load @ciphera-net\/tessera: \/r\/lib\/auth\/x\.ts imports @ciphera-net\/tessera/,
    )
    expect(() => before({ request: '@ciphera-net/tessera/wasm', contextInfo: { issuer: '/r/a.ts' } })).toThrow(/must not load/)
    expect(() => before({ request: '@ciphera-net/tessera-like', contextInfo: { issuer: '/r/a.ts' } })).not.toThrow()
    expect(() => before({ request: './local', contextInfo: { issuer: '/r/a.ts' } })).not.toThrow()
  })

  it('swaps a resolved file for its replacement and keeps the query', () => {
    const plugin = new CommunityReplacementPlugin(new Map([['/r/lib/env.ts', '/r/community/lib/env.ts']]))
    const run = afterResolveOf(plugin)
    const plain = { createData: { resource: '/r/lib/env.ts' } }
    const withQuery = { createData: { resource: '/r/lib/env.ts?__next_edge_ssr_entry__' } }
    run(plain)
    run(withQuery)
    expect(plain.createData.resource).toBe('/r/community/lib/env.ts')
    expect(withQuery.createData.resource).toBe('/r/community/lib/env.ts?__next_edge_ssr_entry__')
    expect([...plugin.used]).toEqual(['/r/lib/env.ts'])
  })

  it('moves resourceResolveData.path with the resource, as Next identifies client components by it', () => {
    const plugin = new CommunityReplacementPlugin(new Map([['/r/lib/a.tsx', '/r/community/lib/a.tsx']]))
    const run = afterResolveOf(plugin) as (data: { createData?: { resource?: string; resourceResolveData?: { path?: string } } }) => void
    const data = { createData: { resource: '/r/lib/a.tsx', resourceResolveData: { path: '/r/lib/a.tsx' } } }
    run(data)
    expect(data.createData.resource).toBe('/r/community/lib/a.tsx')
    expect(data.createData.resourceResolveData.path).toBe('/r/community/lib/a.tsx')
  })

  it('leaves every other module alone', () => {
    const plugin = new CommunityReplacementPlugin(new Map([['/r/lib/env.ts', '/r/community/lib/env.ts']]))
    const run = afterResolveOf(plugin)
    const other = { createData: { resource: '/r/lib/envy.ts' } }
    const none = {}
    run(other)
    run(none)
    expect(other.createData.resource).toBe('/r/lib/envy.ts')
    expect(none).toEqual({})
  })
})

describe('communityCacheVersion', () => {
  const root = '/repo'
  const table = (...rels: string[]) => new Map(rels.map((r) => [`${root}/${r}`, `${root}/community/${r}`]))

  it('is stable for the same table and refusals, in any order', () => {
    const a = communityCacheVersion(root, table('lib/env.ts', 'lib/a.ts'), ['x', 'y'])
    expect(communityCacheVersion(root, table('lib/a.ts', 'lib/env.ts'), ['y', 'x'])).toBe(a)
    expect(a).toMatch(/^[0-9a-f]{12}$/)
  })

  it('changes when a replacement is added or removed', () => {
    const before = communityCacheVersion(root, table('lib/env.ts'), [])
    expect(communityCacheVersion(root, table('lib/env.ts', 'lib/auth/tessera/passkey-enrol.ts'), [])).not.toBe(before)
    expect(communityCacheVersion(root, table(), [])).not.toBe(before)
  })

  it('changes when the strict refusals change', () => {
    expect(communityCacheVersion(root, table('lib/env.ts'), ['@ciphera-net/auth'])).not.toBe(
      communityCacheVersion(root, table('lib/env.ts'), []),
    )
  })
})

describe('the Community Edition tree (scripts/community-tree.mjs)', () => {
  it('rewrites @/community/ specifiers in either quote, and nothing else', () => {
    const src = [
      "import { a } from '@/community/lib/x'",
      'export * from "@/community/lib/y"',
      "const m = await import('@/community/lib/z')",
      "import { b } from '@/communityish/lib/w'",
      "// a comment naming community/lib/x stays",
    ].join('\n')
    expect(rewriteCommunitySpecifiers(src)).toBe(
      [
        "import { a } from '@/lib/x'",
        'export * from "@/lib/y"',
        "const m = await import('@/lib/z')",
        "import { b } from '@/communityish/lib/w'",
        "// a comment naming community/lib/x stays",
      ].join('\n'),
    )
  })

  it('puts each community file over the one it replaces and leaves community/ out', () => {
    const root = mkdtempSync(join(tmpdir(), 'ce-tree-src-'))
    const out = mkdtempSync(join(tmpdir(), 'ce-tree-out-'))
    try {
      const write = (rel: string, body: string) => {
        mkdirSync(join(root, rel, '..'), { recursive: true })
        writeFileSync(join(root, rel), body)
      }
      write('lib/env.ts', 'cloud env')
      write('lib/plain.ts', 'shared')
      write('community/lib/env.ts', "import { x } from '@/community/lib/other'")
      write('lib/other.ts', 'cloud other')
      write('community/lib/other.ts', 'ce other')
      execFileSync('git', ['init', '-q'], { cwd: root })
      const replaced = writeCommunityTree(root, out)
      expect(replaced).toEqual(['lib/env.ts', 'lib/other.ts'])
      expect(readFileSync(join(out, 'lib/env.ts'), 'utf8')).toBe("import { x } from '@/lib/other'")
      expect(readFileSync(join(out, 'lib/other.ts'), 'utf8')).toBe('ce other')
      expect(readFileSync(join(out, 'lib/plain.ts'), 'utf8')).toBe('shared')
      expect(existsSync(join(out, 'community'))).toBe(false)
    } finally {
      rmSync(root, { recursive: true, force: true })
      rmSync(out, { recursive: true, force: true })
    }
  })

  // The community CI step runs in node:22-alpine (the production build's image), which has no git: there the checkout
  // is listed by walking it. A binary name that cannot exist stands in for that image here.
  const NO_GIT = { git: 'git-absent-on-purpose-ce-tree' }

  /** A made-up clean checkout with its packages installed and a build left behind, as the CI step's workspace. */
  const checkout = () => {
    const root = mkdtempSync(join(tmpdir(), 'ce-tree-walk-'))
    const write = (rel: string, body = 'x') => {
      mkdirSync(join(root, rel, '..'), { recursive: true })
      writeFileSync(join(root, rel), body)
    }
    write('.gitignore', '/node_modules\n/.next/\n')
    write('lib/env.ts', 'cloud env')
    write('app/page.tsx', 'page')
    write('community/lib/env.ts', 'ce env')
    write('public/.well-known/security.txt', 'contact')
    write('node_modules/pkg/index.js', 'package')
    write('.next/server/app.js', 'build output')
    write('lib/vendored/node_modules/dep/index.js', 'nested package')
    return root
  }

  it('lists the checkout by walking it where there is no git, without WALK_SKIPS at any depth', () => {
    const root = checkout()
    try {
      mkdirSync(join(root, '.git'))
      writeFileSync(join(root, '.git', 'HEAD'), 'ref: refs/heads/main\n')
      expect(WALK_SKIPS).toEqual(['.git', 'node_modules', '.next'])
      expect(sourceFiles(root, NO_GIT)).toEqual([
        '.gitignore',
        'app/page.tsx',
        'community/lib/env.ts',
        'lib/env.ts',
        'public/.well-known/security.txt',
      ])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('writes the same tree with git and without it, from a clean checkout', () => {
    const root = checkout()
    // The nested node_modules is the one place the walk is stricter than this .gitignore: git would list it.
    rmSync(join(root, 'lib/vendored'), { recursive: true, force: true })
    const viaGit = mkdtempSync(join(tmpdir(), 'ce-tree-git-'))
    const viaWalk = mkdtempSync(join(tmpdir(), 'ce-tree-nogit-'))
    try {
      execFileSync('git', ['init', '-q'], { cwd: root })
      // git lists untracked files folder by folder, so its order can differ from a full-path sort: compare contents.
      expect(sourceFiles(root, NO_GIT)).toEqual([...sourceFiles(root)].sort())
      const list = (dir: string) => sourceFiles(dir, NO_GIT)
      expect(writeCommunityTree(root, viaWalk, NO_GIT)).toEqual(writeCommunityTree(root, viaGit))
      expect(list(viaWalk)).toEqual(list(viaGit))
      expect(list(viaWalk)).toEqual(['.gitignore', 'app/page.tsx', 'lib/env.ts', 'public/.well-known/security.txt'])
      expect(readFileSync(join(viaWalk, 'lib/env.ts'), 'utf8')).toBe('ce env')
    } finally {
      for (const dir of [root, viaGit, viaWalk]) rmSync(dir, { recursive: true, force: true })
    }
  })

  it('still stops on any other git failure, such as a folder that is not a repository', () => {
    const root = mkdtempSync(join(tmpdir(), 'ce-tree-norepo-'))
    try {
      writeFileSync(join(root, 'a.ts'), 'x')
      expect(() => sourceFiles(root)).toThrow(/not a git repository/i)
      expect(() => sourceFiles(join(root, 'missing'), NO_GIT)).toThrow(/ENOENT/)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('the Community Edition tree without the Cloud-only packages (scripts/community-tree.mjs)', () => {
  const STAND_INS = { '@ciphera-net/pulse-oauth': 'lib/ce/shims/pulse-oauth.ts' }

  it('names the stand-in wherever the package is imported, loaded or mocked, and nowhere else', () => {
    const src = [
      "import { a } from '@ciphera-net/pulse-oauth'",
      'export type { B } from "@ciphera-net/pulse-oauth"',
      "const m = await import('@ciphera-net/pulse-oauth')",
      "vi.mock('@ciphera-net/pulse-oauth', () => ({}))",
      "const STAND = { '@ciphera-net/pulse-oauth': 'lib/ce/shims/pulse-oauth.ts' }",
      "import { c } from '@ciphera-net/pulse-oauth/sub'",
      '// it lives in @ciphera-net/pulse-oauth',
    ].join('\n')
    expect(rewriteStandInSpecifiers(src, STAND_INS).split('\n')).toEqual([
      "import { a } from '@/lib/ce/shims/pulse-oauth'",
      'export type { B } from "@/lib/ce/shims/pulse-oauth"',
      "const m = await import('@/lib/ce/shims/pulse-oauth')",
      "vi.mock('@/lib/ce/shims/pulse-oauth', () => ({}))",
      "const STAND = { '@ciphera-net/pulse-oauth': 'lib/ce/shims/pulse-oauth.ts' }",
      "import { c } from '@ciphera-net/pulse-oauth/sub'",
      '// it lives in @ciphera-net/pulse-oauth',
    ])
  })

  it('reads every way a file names a module, and which of them load nothing', () => {
    const src = [
      "import a, { b as c } from './a'",
      "import type { T } from './t'",
      "export type { U } from '@/u'",
      "export * as ns from '../ns'",
      "import './side.css'",
      "export default function f() { return 1 }",
      "const lazy = () => import('@/lazy')",
      "const req = require('pkg/sub')",
    ].join('\n')
    expect(importsOf(src)).toEqual([
      { specifier: './a', typeOnly: false },
      { specifier: './t', typeOnly: true },
      { specifier: '@/u', typeOnly: true },
      { specifier: '../ns', typeOnly: false },
      { specifier: './side.css', typeOnly: false },
      { specifier: '@/lazy', typeOnly: false },
      { specifier: 'pkg/sub', typeOnly: false },
    ])
  })

  it('resolves @/ and relative specifiers to tree files, index files and .js to .ts included', () => {
    const files = new Set(['lib/a.ts', 'lib/b/index.tsx', 'lib/c.tsx', 'app/x/page.tsx'])
    expect(resolveSpecifier(files, 'app/x/page.tsx', '@/lib/a')).toBe('lib/a.ts')
    expect(resolveSpecifier(files, 'app/x/page.tsx', '@/lib/b')).toBe('lib/b/index.tsx')
    expect(resolveSpecifier(files, 'lib/a.ts', './c.js')).toBe('lib/c.tsx')
    expect(resolveSpecifier(files, 'lib/b/index.tsx', '../a')).toBe('lib/a.ts')
    expect(resolveSpecifier(files, 'lib/a.ts', 'react')).toBeNull()
    expect(resolveSpecifier(files, 'lib/a.ts', './missing')).toBeNull()
  })

  it('follows every file that loads a refused package or a left-out path back to the start, and no type-only import', () => {
    const texts = new Map([
      ['lib/auth/login.ts', "import { start } from '@ciphera-net/tessera'"],
      ['lib/auth/vector.ts', "import { v } from '@ciphera-net/auth/vectors'"],
      ['lib/auth/flow.ts', "import { x } from './login'"],
      ['components/SignIn.tsx', "import { flow } from '@/lib/auth/flow'"],
      ['components/Paid.tsx', "import { analyst } from '@/lib/api/analyst'"],
      ['lib/types-only.ts', "import type { Session } from '@ciphera-net/tessera'"],
      ['lib/uses-types.ts', "import type { T } from '@/lib/auth/login'"],
      ['lib/free.ts', "import { y } from './plain'"],
      ['lib/plain.ts', 'export const y = 1'],
      ['lib/__tests__/login.test.ts', "vi.mock('@ciphera-net/auth/vault-store')"],
      ['lib/__tests__/types.test.ts', "import type { VaultKey } from '@ciphera-net/tessera'"],
      ['lib/__tests__/plain.test.ts', "import { y } from '../plain'"],
    ])
    const reached = filesReachingRefused(texts, { leftOut: new Set(['lib/api/analyst.ts']) })
    expect([...reached].sort()).toEqual([
      'components/Paid.tsx',
      'components/SignIn.tsx',
      'lib/__tests__/login.test.ts',
      'lib/__tests__/types.test.ts',
      'lib/auth/flow.ts',
      'lib/auth/login.ts',
      'lib/auth/vector.ts',
    ])
  })

  /** A made-up checkout under git, for writeCommunityTree. */
  const repoWith = (files: Record<string, string>) => {
    const root = mkdtempSync(join(tmpdir(), 'ce-tree-cloud-'))
    for (const [rel, body] of Object.entries(files)) {
      mkdirSync(join(root, rel, '..'), { recursive: true })
      writeFileSync(join(root, rel), body)
    }
    execFileSync('git', ['init', '-q'], { cwd: root })
    return root
  }

  it('writes the tree with the stand-in named and without what only Cloud can load', () => {
    const root = repoWith({
      'lib/ce/shims/pulse-oauth.ts': 'export const isSiteHost = () => true',
      'lib/setup/chosen-site.ts': "import { isSiteHost } from '@ciphera-net/pulse-oauth'",
      'lib/auth/tessera/login.ts': "import { start } from '@ciphera-net/tessera'",
      'lib/auth/flow.ts': "import { start } from './tessera/login'",
      'app/page.tsx': "import { isSiteHost } from '@/lib/setup/chosen-site'",
    })
    const out = mkdtempSync(join(tmpdir(), 'ce-tree-cloud-out-'))
    try {
      writeCommunityTree(root, out)
      expect(readFileSync(join(out, 'lib/setup/chosen-site.ts'), 'utf8')).toBe("import { isSiteHost } from '@/lib/ce/shims/pulse-oauth'")
      expect(existsSync(join(out, 'lib/auth/tessera/login.ts'))).toBe(false)
      expect(existsSync(join(out, 'lib/auth/flow.ts'))).toBe(false)
      expect(readFileSync(join(out, 'app/page.tsx'), 'utf8')).toBe("import { isSiteHost } from '@/lib/setup/chosen-site'")
    } finally {
      rmSync(root, { recursive: true, force: true })
      rmSync(out, { recursive: true, force: true })
    }
  })

  it('stops, naming the file, when a file it keeps still imports a refused package for its types', () => {
    const root = repoWith({ 'lib/crypto/names.ts': "import type { VaultOps } from '@ciphera-net/tessera'\nexport const n = 1" })
    const out = mkdtempSync(join(tmpdir(), 'ce-tree-cloud-out-'))
    try {
      expect(() => writeCommunityTree(root, out)).toThrow(/lib\/crypto\/names\.ts/)
    } finally {
      rmSync(root, { recursive: true, force: true })
      rmSync(out, { recursive: true, force: true })
    }
  })
})

describe('LEFT_OUT, the paths the Community Edition leaves out', () => {
  it('names only paths that exist, so a renamed paid file cannot quietly stop being left out', () => {
    for (const path of [...LEFT_OUT.paid, ...LEFT_OUT.cloud]) expect(existsSync(join(ROOT, path)), path).toBe(true)
  })

  it('matches a folder by its prefix and a file exactly', () => {
    expect(isLeftOut('components/uptime/UptimePanel.tsx')).toBe(true)
    expect(isLeftOut('components/uptimeish/a.ts')).toBe(false)
    expect(isLeftOut('lib/api/uptime.ts')).toBe(true)
    expect(isLeftOut('lib/api/uptime.tsx')).toBe(false)
    expect(isLeftOut('lib/api/sites.ts')).toBe(false)
  })

  it('keeps the seams the community build loads in their place', () => {
    for (const rel of ['lib/edition.ts', 'lib/swr/dashboard-paid.ts', 'lib/swr/dashboard-cloud.ts', 'lib/api/page-preview.ts', 'lib/api/billing-types.ts', 'components/dashboard/edition.tsx', 'components/public/edition.tsx']) {
      expect(isLeftOut(rel), rel).toBe(false)
    }
  })

  it('leaves out the public status page, its feed and its badge with the rest of Uptime monitoring', () => {
    for (const rel of ['app/status/[name]/page.tsx', 'app/status/[name]/feed.xml/route.ts', 'app/status/[name]/badge.svg/route.ts', 'lib/api/statusPage.ts', 'lib/status-page/publicRead.ts']) {
      expect(isLeftOut(rel), rel).toBe(true)
    }
    // The files that only name the route load nothing of the feature, and stay.
    for (const rel of ['lib/auth/appRoutes.ts', 'middleware.ts', 'app/layout-content.tsx']) expect(isLeftOut(rel), rel).toBe(false)
  })

  it('leaves out the GitHub App connection, Cloud only, and keeps its seam and the head script every edition runs', () => {
    for (const rel of ['components/github-connect/Flow.tsx', 'components/github-connect/words.ts', 'lib/api/github-connect.ts']) {
      expect(isLeftOut(rel), rel).toBe(true)
    }
    for (const rel of ['components/sites/github-edition.tsx', 'lib/github-return.ts', 'components/setup-flow/routes.tsx', 'lib/install-patch.ts']) {
      expect(isLeftOut(rel), rel).toBe(false)
    }
  })

  it('leaves out Search Console and Bing, the Data page connected services and the Notifications page, as paid (10-12-2026)', () => {
    for (const rel of [
      'app/sites/[id]/search/page.tsx',
      'components/search/SearchOverviewTile.tsx',
      'components/search/v2/SearchPageV2.tsx',
      'components/surfaces/SearchSurface.tsx',
      'components/settings/pages/data/ConnectedServices.tsx',
      'lib/api/gsc.ts',
      'lib/api/bing.ts',
      'lib/api/searchV2.ts',
      'lib/swr/searchV2.ts',
    ]) {
      expect(isLeftOut(rel), rel).toBe(true)
    }
    // And the Notifications page, every email switch on it: the Community Edition sends no email.
    for (const rel of ['components/settings/pages/notifications/NotificationsPage.tsx', 'components/settings/pages/notifications/SignInEmails.tsx']) {
      expect(isLeftOut(rel), rel).toBe(true)
    }
    // The dashboard's filter box is not Search Console, and the Data page and its seam stay.
    for (const rel of ['components/dashboard/filter/search/values.ts', 'components/settings/pages/data/DataPage.tsx', 'components/settings/pages/data/edition.tsx', 'components/settings/pages/data/words.ts']) {
      expect(isLeftOut(rel), rel).toBe(false)
    }
  })
})

describe('leftOutRouteStandIns', () => {
  let dir = ''
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true })
    dir = ''
  })
  const file = (path: string) => {
    mkdirSync(join(dir, path, '..'), { recursive: true })
    writeFileSync(join(dir, path), 'export {}\n')
  }

  it("maps a left-out route's page, layout, error boundary and route handler to their stand-ins, and nothing else", () => {
    dir = mkdtempSync(join(tmpdir(), 'ce-routes-'))
    file('app/switch/page.tsx')
    file('app/switch/layout.tsx')
    file('app/switch/helper.ts')
    file('app/demo/[[...page]]/page.tsx')
    file('app/demo/error.tsx')
    file('app/status/[name]/feed.xml/route.ts')
    file('app/login/page.tsx')
    const map = leftOutRouteStandIns(dir)
    expect(Object.fromEntries([...map].map(([from, to]) => [from.slice(dir.length + 1), to.slice(dir.length + 1)]))).toEqual({
      'app/switch/page.tsx': ROUTE_STAND_INS.page,
      'app/switch/layout.tsx': ROUTE_STAND_INS.layout,
      'app/demo/[[...page]]/page.tsx': ROUTE_STAND_INS.page,
      'app/demo/error.tsx': ROUTE_STAND_INS.error,
      'app/status/[name]/feed.xml/route.ts': ROUTE_STAND_INS.route,
    })
  })

  it("answers every method of a left-out route handler with 404", async () => {
    const standIn = await import('../lib/ce/routes/not-found-route')
    for (const method of ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'] as const) {
      expect(standIn[method]().status, method).toBe(404)
    }
  })

  it('refuses a kind of route file it has no stand-in for', () => {
    dir = mkdtempSync(join(tmpdir(), 'ce-routes-'))
    file('app/switch/loading.tsx')
    expect(() => leftOutRouteStandIns(dir)).toThrow(/app\/switch\/loading\.tsx is a left-out route's loading file and has no stand-in/)
  })

  it('refuses a community/ file that replaces a left-out one', () => {
    dir = mkdtempSync(join(tmpdir(), 'ce-routes-'))
    file('app/switch/page.tsx')
    file('community/app/switch/page.tsx')
    expect(() => communityReplacements(dir)).toThrow(/replaces a file the Community Edition leaves out/)
  })

  it('on this repository, sends every left-out route file to a stand-in that exists', () => {
    const map = leftOutRouteStandIns(ROOT)
    expect(map.get(join(ROOT, 'app/switch/page.tsx'))).toBe(join(ROOT, ROUTE_STAND_INS.page))
    expect(map.get(join(ROOT, 'app/status/[name]/badge.svg/route.ts'))).toBe(join(ROOT, ROUTE_STAND_INS.route))
    for (const [, to] of map) expect(existsSync(to), to).toBe(true)
  })
})

describe('leftOutRouteAddresses: a left-out route answers 404 in the community build', () => {
  it("writes a page's or a route handler's address as a rewrite's source, and nothing for the other route files", () => {
    expect(routeAddress('app/sites/[id]/uptime/page.tsx')).toBe('/sites/:id/uptime')
    expect(routeAddress('app/demo/[[...page]]/page.tsx')).toBe('/demo/:page*')
    expect(routeAddress('app/(group)/docs/[...slug]/page.tsx')).toBe('/docs/:slug+')
    expect(routeAddress('app/status/[name]/feed.xml/route.ts')).toBe('/status/:name/feed.xml')
    expect(routeAddress('app/switch/layout.tsx')).toBeNull()
    expect(routeAddress('app/switch/error.tsx')).toBeNull()
    expect(routeAddress('app/_parts/page.tsx')).toBeNull()
    expect(routeAddress('app/@modal/page.tsx')).toBeNull()
  })

  it('stops on a folder name it cannot write, never a wrong pattern', () => {
    expect(() => routeAddress('app/a(b)/page.tsx')).toThrow(/cannot be written as a rewrite's source/)
  })

  it("on this repository, names every left-out page's address and no free one", () => {
    const addresses = leftOutRouteAddresses(ROOT)
    for (const address of ['/sites/:id/uptime', '/sites/:id/cdn', '/sites/:id/performance', '/sites/:id/analyst', '/sites/:id/search', '/setup/plan', '/switch', '/demo/:page*', '/status/:name/badge.svg']) {
      expect(addresses, address).toContain(address)
    }
    for (const address of ['/sites/:id', '/sites/:id/pages', '/sites/:id/funnels', '/setup/site', '/login']) expect(addresses, address).not.toContain(address)
  })

  it('rewrites to an address no route can have', () => {
    expect(LEFT_OUT_DESTINATION.startsWith('/_')).toBe(true)
    expect(existsSync(join(ROOT, 'app', LEFT_OUT_DESTINATION.slice(1)))).toBe(false)
  })

  it('has none in a tree without the left-out routes, as the Community Edition ships', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ce-addresses-'))
    try {
      mkdirSync(join(dir, 'app/sites/[id]'), { recursive: true })
      writeFileSync(join(dir, 'app/sites/[id]/page.tsx'), 'export {}\n')
      expect(leftOutRouteAddresses(dir)).toEqual([])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('CommunityReplacementPlugin, the left-out paths', () => {
  const afterOf = (plugin: CommunityReplacementPlugin) => {
    let after: ((data: Record<string, unknown>) => void) | null = null
    plugin.apply({
      hooks: {
        normalModuleFactory: {
          tap: (_: string, onFactory: (factory: unknown) => void) =>
            onFactory({
              hooks: {
                beforeResolve: { tap: () => undefined },
                afterResolve: { tap: (_n: string, cb: (data: Record<string, unknown>) => void) => (after = cb) },
              },
            }),
        },
      },
    } as never)
    if (!after) throw new Error('the plugin did not tap afterResolve')
    return after as (data: Record<string, unknown>) => void
  }

  it('refuses a module that resolves to a left-out path, naming the importer', () => {
    const run = afterOf(new CommunityReplacementPlugin(new Map(), [], '/r'))
    expect(() => run({ createData: { resource: '/r/lib/api/uptime.ts' }, contextInfo: { issuer: '/r/components/x.tsx' } })).toThrow(
      /must not load lib\/api\/uptime\.ts, which the Community Edition leaves out: \/r\/components\/x\.tsx imports it/,
    )
    expect(() => run({ createData: { resource: '/r/components/uptime/A.tsx?x' }, contextInfo: {} })).toThrow(/leaves out/)
    expect(() => run({ createData: { resource: '/r/lib/api/sites.ts' }, contextInfo: {} })).not.toThrow()
    expect(() => run({ createData: { resource: '/elsewhere/lib/api/uptime.ts' }, contextInfo: {} })).not.toThrow()
  })

  it("lets a left-out route through once it is swapped for its stand-in", () => {
    const run = afterOf(new CommunityReplacementPlugin(new Map([['/r/app/switch/page.tsx', '/r/lib/ce/routes/not-found-page.tsx']]), [], '/r'))
    const data = { createData: { resource: '/r/app/switch/page.tsx' }, contextInfo: {} }
    run(data)
    expect(data.createData.resource).toBe('/r/lib/ce/routes/not-found-page.tsx')
  })

  it('refuses nothing without a root', () => {
    const run = afterOf(new CommunityReplacementPlugin(new Map()))
    expect(() => run({ createData: { resource: '/r/lib/api/uptime.ts' }, contextInfo: {} })).not.toThrow()
  })
})

describe('the Community Edition tree, without LEFT_OUT', () => {
  it('leaves every left-out file out', () => {
    const root = mkdtempSync(join(tmpdir(), 'ce-tree-src-'))
    const out = mkdtempSync(join(tmpdir(), 'ce-tree-out-'))
    try {
      for (const rel of ['lib/api/uptime.ts', 'lib/api/sites.ts', 'components/uptime/A.tsx', 'app/switch/page.tsx']) {
        mkdirSync(join(root, rel, '..'), { recursive: true })
        writeFileSync(join(root, rel), 'export {}\n')
      }
      execFileSync('git', ['init', '-q'], { cwd: root })
      writeCommunityTree(root, out)
      expect(existsSync(join(out, 'lib/api/sites.ts'))).toBe(true)
      expect(existsSync(join(out, 'lib/api/uptime.ts'))).toBe(false)
      expect(existsSync(join(out, 'components/uptime'))).toBe(false)
      expect(existsSync(join(out, 'app/switch'))).toBe(false)
    } finally {
      rmSync(root, { recursive: true, force: true })
      rmSync(out, { recursive: true, force: true })
    }
  })
})
