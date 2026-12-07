/**
 * The Community Edition's source tree as it will stand in `pulse-ce` (Community Edition plan §19, Phase 6): every file
 * of this repository, with each file under community/ moved over the file it replaces, community/ itself gone, and
 * every path the Community Edition leaves out (LEFT_OUT: the paid features, the Cloud-only parts) absent.
 *
 * Moving a file changes how it names its neighbours: a community file imports another community file by its own path
 * (`@/community/lib/...`), because tsc knows nothing of editions, and in the CE's tree that file IS `@/lib/...`. So
 * those specifiers are rewritten. Nothing else is touched.
 *
 * Used by scripts/community-typecheck.mjs (the type-check of that tree), and meant for the export that writes
 * `pulse-ce` (Phase 6), so the type-check checks the tree that ships.
 */
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { communityReplacements, isLeftOut } from './community-edition.mjs'

/** `@/community/x` → `@/x` in an import or export specifier, in single or double quotes. */
export function rewriteCommunitySpecifiers(source) {
  return source.replace(/(['"])@\/community\//g, '$1@/')
}

/**
 * The repository's files as git sees them: tracked, plus untracked ones not ignored (a laptop's uncommitted work is
 * checked too). Paths are relative to `root`, with forward slashes.
 */
export function sourceFiles(root) {
  const out = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
    cwd: root,
    maxBuffer: 64 * 1024 * 1024,
  })
  return out
    .toString('utf8')
    .split('\0')
    .filter(Boolean)
    // A file deleted in the working tree is still listed by --cached until the deletion is staged.
    .filter((rel) => existsSync(join(root, rel)))
}

/**
 * Writes the Community Edition's tree from `root` into `out` (an empty directory). Returns the replaced paths
 * (relative), so a caller can say which file an error is really in.
 */
export function writeCommunityTree(root, out) {
  const replacements = communityReplacements(root)
  const replaced = new Map()
  for (const [original, replacement] of replacements) {
    replaced.set(relative(root, original).split(sep).join('/'), replacement)
  }
  for (const rel of sourceFiles(root)) {
    if (rel === 'community' || rel.startsWith('community/')) continue
    if (isLeftOut(rel)) continue
    const target = join(out, rel)
    mkdirSync(dirname(target), { recursive: true })
    const replacement = replaced.get(rel)
    if (replacement) {
      writeFileSync(target, rewriteCommunitySpecifiers(readFileSync(replacement, 'utf8')))
    } else {
      copyFileSync(join(root, rel), target)
    }
  }
  return [...replaced.keys()].sort()
}
