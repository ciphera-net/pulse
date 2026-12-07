// @vitest-environment node
/**
 * The Community Edition's build switch (scripts/community-edition.mjs; Community Edition plan §19). What these pin:
 * - the edition is Cloud unless PULSE_EDITION says `community` exactly, and an unknown value stops the build instead
 *   of quietly building Cloud;
 * - a file under community/ replaces the file at the same path, and one whose counterpart is missing is an error (a
 *   renamed Cloud file must never leave its replacement unused);
 * - the swap happens on the RESOLVED path, so every way of importing the file is caught, and a `?query` survives.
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
} from '../scripts/community-edition.mjs'
import { rewriteCommunitySpecifiers, writeCommunityTree } from '../scripts/community-tree.mjs'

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
})
