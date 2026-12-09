/**
 * The Community Edition's source tree as it will stand in `pulse-ce` (Community Edition plan §19, Phase 6): every file
 * of this repository, with each file under community/ moved over the file it replaces, community/ itself gone, and
 * every path the Community Edition leaves out (LEFT_OUT: the paid features, the Cloud-only parts) absent.
 *
 * Moving a file changes how it names its neighbours: a community file imports another community file by its own path
 * (`@/community/lib/...`), because tsc knows nothing of editions, and in the CE's tree that file IS `@/lib/...`. So
 * those specifiers are rewritten.
 *
 * The tree also holds only what it can build without the Cloud-only packages, as `pulse-ce` will (it does not install
 * them): an import of a package with a stand-in (PACKAGE_STAND_INS) names the stand-in, as the community build loads
 * it; and a file that loads a refused package (REFUSED_PACKAGES), or loads a file that does, is left out. The community
 * build refuses those packages, so no file the CE runs can reach one, and leaving them out removes only Cloud's
 * sign-in code and its tests. A file left in the tree that still names a refused package stops the writing.
 *
 * Used by scripts/community-typecheck.mjs (the type-check of that tree), and by the export that writes `pulse-ce`
 * (pulse-backend's scripts/ce-export), so the type-check checks the tree that ships.
 */
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, posix, relative, sep } from 'node:path'
import { communityReplacements, isLeftOut, PACKAGE_STAND_INS, REFUSED_PACKAGES } from './community-edition.mjs'

/** `@/community/x` → `@/x` in an import or export specifier, in single or double quotes. */
export function rewriteCommunitySpecifiers(source) {
  return source.replace(/(['"])@\/community\//g, '$1@/')
}

/** The source files whose imports the tree follows. */
const SOURCE = /\.(?:[cm]?[jt]sx?)$/

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Each package with a stand-in, named where it is imported, exported from, loaded or mocked in a test, becomes the
 * stand-in's own `@/` specifier (`'@ciphera-net/pulse-oauth'` → `'@/lib/ce/shims/pulse-oauth'`). A mention anywhere
 * else (a list of names, a comment) stays as it is.
 */
export function rewriteStandInSpecifiers(source, standIns = PACKAGE_STAND_INS) {
  let out = source
  for (const [name, file] of Object.entries(standIns)) {
    const target = `@/${file.replace(SOURCE, '')}`
    const lead = '\\bfrom\\s*|\\bimport\\s*\\(\\s*|\\brequire\\s*\\(\\s*|\\bimport\\s+|\\bvi\\.(?:mock|doMock|unmock|importActual|importMock)\\s*\\(\\s*'
    const at = new RegExp(`(${lead})(['"])${escapeRegExp(name)}\\2`, 'g')
    out = out.replace(at, (_, lead, quote) => `${lead}${quote}${target}${quote}`)
  }
  return out
}

/**
 * The modules a source file names: `{ specifier, typeOnly }` for each static import or export-from (typeOnly for
 * `import type` and `export type`, which load nothing), side-effect import, dynamic import() and require().
 */
export function importsOf(source) {
  const found = []
  for (const m of source.matchAll(/\b(?:import|export)\s+(type\s+)?[\w\s{},*$]*?\bfrom\s*(['"])([^'"\n]+)\2/g)) {
    found.push({ specifier: m[3], typeOnly: Boolean(m[1]) })
  }
  for (const m of source.matchAll(/\bimport\s*(['"])([^'"\n]+)\1/g)) found.push({ specifier: m[2], typeOnly: false })
  for (const m of source.matchAll(/\b(?:import|require)\s*\(\s*(['"])([^'"\n]+)\1/g)) found.push({ specifier: m[2], typeOnly: false })
  return found
}

const EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts']

/** The tree file an `@/` or relative specifier names from `from`, or null (a package, or no such file). */
export function resolveSpecifier(files, from, specifier) {
  let base
  if (specifier.startsWith('@/')) base = specifier.slice(2)
  else if (specifier.startsWith('./') || specifier.startsWith('../')) base = posix.normalize(posix.join(posix.dirname(from), specifier))
  else return null
  base = base.replace(/[?#].*$/, '')
  const stem = base.replace(/\.[cm]?jsx?$/, '')
  const candidates = [base, ...EXTENSIONS.map((e) => `${stem}${e}`), ...EXTENSIONS.map((e) => `${base}/index${e}`)]
  return candidates.find((c) => files.has(c)) ?? null
}

const namesPackage = (specifier, names) => names.some((n) => specifier === n || specifier.startsWith(`${n}/`))

/** Test files: never built, and nothing imports one, so leaving one out cannot take anything else with it. */
export const TEST_FILE = /(?:^|\/)__tests__\/|\.(?:test|spec)\.[cm]?[jt]sx?$/

/** Whether a test imports (types too) or mocks one of `names`: in a tree without those packages it cannot run. */
export function testNeedsPackage(source, names) {
  for (const { specifier } of importsOf(source)) if (namesPackage(specifier, names)) return true
  for (const m of source.matchAll(/\bvi\.(?:mock|doMock|unmock|importActual|importMock)\s*\(\s*(['"])([^'"\n]+)\1/g)) {
    if (namesPackage(m[2], names)) return true
  }
  return false
}

/**
 * The files of `texts` (relative path → source) that cannot be part of the Community Edition's build: each file that
 * loads a refused package or a left-out path (`leftOut`) at run time, which the community build refuses, so no file
 * the CE runs can do it; every file that loads one of those at run time, followed back to the start; and each test
 * that imports or mocks a refused package. A type-only import loads nothing, so it is no path.
 */
export function filesReachingRefused(texts, { refused = REFUSED_PACKAGES, leftOut = new Set() } = {}) {
  const files = new Set([...texts.keys(), ...leftOut])
  const importers = new Map()
  const reached = new Set()
  for (const [rel, text] of texts) {
    if (TEST_FILE.test(rel) && testNeedsPackage(text, refused)) {
      reached.add(rel)
      continue
    }
    for (const { specifier, typeOnly } of importsOf(text)) {
      if (typeOnly) continue
      if (namesPackage(specifier, refused)) {
        reached.add(rel)
        continue
      }
      const target = resolveSpecifier(files, rel, specifier)
      if (target === null || target === rel) continue
      if (leftOut.has(target)) {
        reached.add(rel)
        continue
      }
      if (!importers.has(target)) importers.set(target, new Set())
      importers.get(target).add(rel)
    }
  }
  const queue = [...reached]
  while (queue.length) {
    for (const importer of importers.get(queue.pop()) ?? []) {
      if (!reached.has(importer)) {
        reached.add(importer)
        queue.push(importer)
      }
    }
  }
  return reached
}

/**
 * Folders the walk never enters, at any depth: git's own, the installed packages and Next's build output. In a clean
 * checkout with its packages installed (the CI step), the walk then lists what `git ls-files` lists.
 */
export const WALK_SKIPS = Object.freeze(['.git', 'node_modules', '.next'])

/** The walk's one line is said once per run, however many callers list the tree. */
let walkSaid = false

/**
 * The repository's files as git sees them: tracked, plus untracked ones not ignored (a laptop's uncommitted work is
 * checked too). Paths are relative to `root`, with forward slashes.
 *
 * Where there is no git binary (the community CI step runs in node:22-alpine, the production build's image, which has
 * none), the checkout is listed by walking it instead, without WALK_SKIPS, and one line says so. Only a missing binary
 * falls back: any other git failure (not a repository, a broken index) still stops the caller. `git` names the binary,
 * so a test can name one that does not exist.
 */
export function sourceFiles(root, { git = 'git' } = {}) {
  let out
  try {
    out = execFileSync(git, ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
      cwd: root,
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  } catch (error) {
    if (error?.code !== 'ENOENT' || !existsSync(root)) throw error
    if (!walkSaid) {
      walkSaid = true
      console.log(`community tree: no ${git} here, so the checkout is listed by walking it (skipping ${WALK_SKIPS.join(', ')})`)
    }
    return walkFiles(root)
  }
  return out
    .toString('utf8')
    .split('\0')
    .filter(Boolean)
    // A file deleted in the working tree is still listed by --cached until the deletion is staged.
    .filter((rel) => existsSync(join(root, rel)))
}

/** Every file and symbolic link under `root` (folders in WALK_SKIPS left out), relative, forward slashes, sorted. */
function walkFiles(root) {
  const files = []
  const visit = (dir) => {
    for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
      const rel = dir ? `${dir}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        if (!WALK_SKIPS.includes(entry.name)) visit(rel)
      } else if (entry.isFile() || entry.isSymbolicLink()) {
        files.push(rel)
      }
    }
  }
  visit('')
  return files.sort()
}

/**
 * Writes the Community Edition's tree from `root` into `out` (an empty directory). Returns the replaced paths
 * (relative), so a caller can say which file an error is really in. `options` goes to sourceFiles.
 */
export function writeCommunityTree(root, out, options) {
  const replacements = communityReplacements(root)
  const replaced = new Map()
  for (const [original, replacement] of replacements) {
    replaced.set(relative(root, original).split(sep).join('/'), replacement)
  }
  // * The tree's files, and each source file's text as it ships (a replacement's, or its own).
  const files = []
  const texts = new Map()
  const leftOut = new Set()
  for (const rel of sourceFiles(root, options)) {
    if (rel === 'community' || rel.startsWith('community/')) continue
    if (isLeftOut(rel)) {
      leftOut.add(rel)
      continue
    }
    files.push(rel)
    const replacement = replaced.get(rel)
    if (replacement) texts.set(rel, rewriteCommunitySpecifiers(readFileSync(replacement, 'utf8')))
    else if (SOURCE.test(rel)) texts.set(rel, readFileSync(join(root, rel), 'utf8'))
  }
  const cloudOnly = filesReachingRefused(texts, { leftOut })
  const named = []
  for (const rel of files) {
    if (cloudOnly.has(rel)) continue
    const target = join(out, rel)
    mkdirSync(dirname(target), { recursive: true })
    const text = texts.get(rel)
    if (text === undefined) {
      copyFileSync(join(root, rel), target)
      continue
    }
    const shipped = rewriteStandInSpecifiers(text)
    const cloudPackages = [...REFUSED_PACKAGES, ...Object.keys(PACKAGE_STAND_INS)]
    if (!TEST_FILE.test(rel) && importsOf(shipped).some(({ specifier }) => namesPackage(specifier, cloudPackages))) {
      named.push(rel)
    }
    if (shipped === text && !replaced.has(rel)) copyFileSync(join(root, rel), target)
    else writeFileSync(target, shipped)
  }
  if (named.length) {
    throw new Error(
      `These files of the Community Edition's tree still import a Cloud-only package (a type-only import of one is ` +
        `enough, since pulse-ce does not install them): ${named.join(', ')}`,
    )
  }
  return [...replaced.keys()].sort()
}
