import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { PATCH_PLATFORMS, buildInstallFile, installPatch, patchTemplate, type InstallFileRefusal } from '@/lib/install-patch'

// The one set of fixtures both builders of the install file are held to (the GitHub App design, Pulse/docs/plans/
// 10-12-2026-github-app-connection-design.md section 6; security review S11). The file is byte for byte pulse-backend's
// internal/installfile/testdata/fixtures.json: the pull request the GitHub App opens carries the bytes the server's
// builder makes, the patch download carries the bytes this builder makes, and the person sees one file in both. A
// template change lands in both repositories or fails one of them. Each accepted case is checked for its path and its
// text; each refusal for the input it names, and for no file at all.

interface Fixture {
  name: string
  platform: string
  answer: string
  domain: string
  key: string
  path?: string
  text?: string
  refused?: InstallFileRefusal
}

const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'install-file.json')
const FIXTURES = JSON.parse(readFileSync(FILE, 'utf8')) as Fixture[]
const ACCEPTED = FIXTURES.filter((f) => !f.refused)
const REFUSED = FIXTURES.filter((f) => f.refused)

describe('the shared install-file fixtures', () => {
  it('are the set pulse-backend checks its own builder against', () => {
    // 21 accepted cases and 209 refusals on 13-12-2026 (pulse-backend 59c0bfa9). A copy that lost cases would pass
    // fewer checks and look just as green.
    expect(ACCEPTED).toHaveLength(21)
    expect(REFUSED).toHaveLength(209)
    expect(new Set(REFUSED.map((f) => f.refused))).toEqual(new Set(['platform', 'answer', 'domain', 'key']))
  })

  it('accept every platform with every answer, and with no answer', () => {
    const seen = new Set(ACCEPTED.map((f) => `${f.platform}/${f.answer}`))
    for (const platform of PATCH_PLATFORMS) {
      const q = patchTemplate(platform)!.question
      for (const answer of q ? [...q.choices.map((c) => c.value), ''] : ['']) expect(seen.has(`${platform}/${answer}`), `${platform}/${answer}`).toBe(true)
    }
  })
})

describe.each(ACCEPTED)('accepted: $name', (f) => {
  it('builds the path and the text the server builds', () => {
    const built = buildInstallFile(f.platform, f.domain, f.key, f.answer)
    expect(built.ok).toBe(true)
    if (!built.ok) return
    expect(built.file.path).toBe(f.path)
    expect(built.file.text).toBe(f.text)
    // The patch and the command carry the same bytes (lib/__tests__/install-patch.test.ts holds how).
    const patch = installPatch(f.platform, f.domain, f.key, f.answer)!
    expect(patch.text).toBe(f.text)
    expect(patch.name).toBe(`pulse-${f.domain}-${f.platform}.patch`)
  })
})

describe.each(REFUSED)('refused: $name', (f) => {
  it('makes no file and names what it refused', () => {
    expect(buildInstallFile(f.platform, f.domain, f.key, f.answer)).toEqual({ ok: false, refused: f.refused })
    expect(installPatch(f.platform, f.domain, f.key, f.answer)).toBeNull()
  })
})
