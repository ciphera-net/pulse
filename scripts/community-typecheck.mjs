#!/usr/bin/env node
/**
 * The Community Edition's type-check (Community Edition plan §19). `npm run type-check` checks every caller against
 * Cloud's files only, so a community replacement whose exports no longer match what Cloud's callers import would pass
 * it and fail first in `pulse-ce`. This writes the CE's own tree (scripts/community-tree.mjs: each community/ file in
 * place of the file it replaces) into a temporary directory and runs tsc there, with this checkout's node_modules.
 *
 * Tests are left out: they mock Cloud's modules by path and would be checked against the CE's files.
 *
 * Usage: node scripts/community-typecheck.mjs   (exit 0 clean, 1 type errors, 2 the tree could not be built)
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sourceFiles, writeCommunityTree } from './community-tree.mjs'

const root = process.cwd()
const SOURCE = /\.(ts|tsx|js|jsx|mjs|cjs)$/

// Tests are never built (and the tree's own test names @/community/ as sample text).
const TEST = /(^|\/)__tests__\/|\.test\.(ts|tsx|js|mjs)$/

// A Cloud file must never name a community file: the Cloud build would load it.
const leaks = sourceFiles(root).filter(
  (rel) =>
    !rel.startsWith('community/') &&
    SOURCE.test(rel) &&
    !TEST.test(rel) &&
    /(['"])@\/community\//.test(readFileSync(join(root, rel), 'utf8')),
)
if (leaks.length) {
  console.error(`These files outside community/ import @/community/…, which the Cloud build would load:\n  ${leaks.join('\n  ')}`)
  process.exit(2)
}

const out = mkdtempSync(join(tmpdir(), 'pulse-ce-tree-'))
let status = 2
try {
  const replaced = writeCommunityTree(root, out)
  if (existsSync(join(root, 'next-env.d.ts')) && !existsSync(join(out, 'next-env.d.ts'))) {
    writeFileSync(join(out, 'next-env.d.ts'), readFileSync(join(root, 'next-env.d.ts')))
  }
  symlinkSync(join(root, 'node_modules'), join(out, 'node_modules'), 'dir')
  writeFileSync(
    join(out, 'tsconfig.community.json'),
    JSON.stringify(
      {
        extends: './tsconfig.json',
        compilerOptions: { incremental: false },
        exclude: ['node_modules', 'playwright.config.ts', 'tests', '**/__tests__/**', '**/*.test.ts', '**/*.test.tsx'],
      },
      null,
      2,
    ),
  )
  console.log(`community type-check: ${replaced.length} replaced files in the tree`)
  const tsc = spawnSync(join(root, 'node_modules', '.bin', 'tsc'), ['--noEmit', '-p', 'tsconfig.community.json'], {
    cwd: out,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  // An error in a replaced file is reported at its community/ path, where it is fixed.
  const mark = new Set(replaced)
  const text = `${tsc.stdout}${tsc.stderr}`
    .split('\n')
    .map((line) => {
      const file = line.match(/^([^(:\s]+)\(\d+,\d+\)/)?.[1]
      return file && mark.has(file) ? `community/${line}` : line
    })
    .join('\n')
  if (text.trim()) console.log(text.trimEnd())
  status = tsc.status === 0 ? 0 : 1
  console.log(status === 0 ? 'community type-check: clean' : 'community type-check: errors above')
} finally {
  rmSync(out, { recursive: true, force: true })
}
process.exit(status)
