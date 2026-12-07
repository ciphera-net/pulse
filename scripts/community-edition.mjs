/**
 * The Community Edition's build switch (Community Edition plan, §19).
 *
 * `PULSE_EDITION=community` at build time selects the community build. Its one rule: a file under `community/`
 * replaces the file at the same path below the repository root (`community/lib/env.ts` replaces `lib/env.ts`), for
 * every import of it, by alias or by relative path. The replacement is made after webpack has resolved an import to a
 * file, so it cannot be bypassed by how the import is written.
 *
 * The community build runs on webpack only (`npm run dev:community`, `npm run build:community`): Turbopack would load
 * the Cloud files without a word, so next.config.ts refuses to start it in the community edition.
 */
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

export const EDITIONS = ['cloud', 'community']

/**
 * The Cloud-only packages and the community build's stand-ins for them. A package with a stand-in is loaded as that
 * file; the others are refused (CommunityReplacementPlugin's `refuse`): an import of one fails the community build,
 * with the importer named (every importer has had a replacement since 07-12-2026).
 */
export const PACKAGE_STAND_INS = { '@ciphera-net/pulse-oauth': 'lib/ce/shims/pulse-oauth.ts' }
export const REFUSED_PACKAGES = ['@ciphera-net/auth', '@ciphera-net/tessera']

/** The edition this build is for: `community` only when PULSE_EDITION says so exactly; Cloud otherwise. */
export function buildEdition(value = process.env.PULSE_EDITION) {
  if (value === undefined || value === '' || value === 'cloud') return 'cloud'
  if (value === 'community') return 'community'
  throw new Error(`PULSE_EDITION must be "cloud" or "community", not ${JSON.stringify(value)}`)
}

const SOURCE = /\.(ts|tsx|js|jsx|mjs|cjs)$/
const NOT_SOURCE = /(^|[\\/])__tests__([\\/]|$)|\.test\.[a-z]+$|\.d\.ts$/

/**
 * Every replacement the community build makes: the absolute path of the Cloud file to the absolute path of the file
 * that replaces it. A file under community/ whose counterpart is missing is an error, so a renamed Cloud file can never
 * leave its replacement silently unused.
 */
export function communityReplacements(root) {
  const base = join(root, 'community')
  const out = new Map()
  if (!existsSync(base)) return out
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name)
      if (statSync(path).isDirectory()) {
        if (name !== '__tests__') walk(path)
        continue
      }
      if (!SOURCE.test(name) || NOT_SOURCE.test(path)) continue
      const rel = relative(base, path)
      const original = join(root, rel)
      if (!existsSync(original)) {
        throw new Error(`community/${rel.split(sep).join('/')} replaces nothing: ${rel.split(sep).join('/')} does not exist`)
      }
      out.set(original, path)
    }
  }
  walk(base)
  return out
}

/**
 * A short fingerprint of what the community build resolves differently: every replacement (by path, relative to
 * `root`), the package stand-ins and the refused packages. next.config.ts adds it to the community webpack cache's
 * version.
 *
 * 🔴 Webpack's persistent cache remembers how each import resolved and is invalidated by changes to the build's
 * config FILES, never by a new file under community/: the alias table is computed by listing a folder. Measured
 * 07-12-2026: after three replacements were added, a community build still loaded Cloud's copies from the cache next
 * to the new ones. With the fingerprint in the cache version, a changed table starts a fresh cache.
 */
export function communityCacheVersion(root, replacements, refused) {
  const rel = (path) => relative(root, path).split(sep).join('/')
  const table = [...replacements].map(([original, replacement]) => `${rel(original)}=${rel(replacement)}`).sort()
  const stand = Object.entries(PACKAGE_STAND_INS).map(([name, file]) => `${name}=${file}`).sort()
  const body = JSON.stringify({ table, stand, refused: [...refused].sort() })
  return createHash('sha256').update(body).digest('hex').slice(0, 12)
}

/**
 * Swaps a resolved module for its community replacement. Runs in webpack's `afterResolve`, where `createData.resource`
 * is the absolute path (with any `?query` kept), so `@/lib/env`, `../env` and `./env.ts` are all caught. Both the
 * resource and `resourceResolveData.path` move, because Next identifies client components by the latter.
 */
export class CommunityReplacementPlugin {
  /**
   * @param replacements the map from communityReplacements()
   * @param refuse package names the community build must not load; an import of one becomes a build error naming the
   *   importing file (webpack's own `alias: false` would quietly load an empty module instead)
   */
  constructor(replacements, refuse = []) {
    this.replacements = replacements
    this.refuse = refuse
    this.used = new Set()
  }

  apply(compiler) {
    compiler.hooks.normalModuleFactory.tap('CommunityReplacementPlugin', (factory) => {
      factory.hooks.beforeResolve.tap('CommunityReplacementPlugin', (resolveData) => {
        const request = resolveData?.request
        if (typeof request !== 'string') return
        const refused = this.refuse.find((name) => request === name || request.startsWith(`${name}/`))
        if (refused) {
          const from = resolveData.contextInfo?.issuer || '(unknown importer)'
          throw new Error(`The community build must not load ${refused}: ${from} imports ${request}`)
        }
      })
      factory.hooks.afterResolve.tap('CommunityReplacementPlugin', (resolveData) => {
        const data = resolveData.createData
        if (!data || typeof data.resource !== 'string') return
        const at = data.resource.indexOf('?')
        const file = at === -1 ? data.resource : data.resource.slice(0, at)
        const to = this.replacements.get(file)
        if (!to) return
        this.used.add(file)
        data.resource = at === -1 ? to : to + data.resource.slice(at)
        // Next keys a client component by resourceResolveData.path (its React Client Manifest, so the server and the
        // client agree on a module's id): the path must move too, or a replaced client component used by a server
        // component is missing from the manifest ("Could not find the module ... in the React Client Manifest").
        const resolved = data.resourceResolveData
        if (resolved && resolved.path === file) resolved.path = to
      })
    })
  }
}
