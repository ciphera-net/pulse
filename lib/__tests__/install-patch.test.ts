import { afterEach, describe, expect, it, vi } from 'vitest'
import { trackingScript } from '@/lib/tracking-script'
import {
  FLOORS,
  PATCH_PLATFORMS,
  buildInstallFile,
  installPatch,
  newFileDiff,
  patchAnswer,
  patchTemplate,
  wordsText,
  type InstallPatch,
  type PatchPlatform,
} from '@/lib/install-patch'

// The file, the patch and the command of step 8 (design Pulse/docs/plans/08-12-2026-patch-download-design.md,
// section 5): every template and every answer, the same bytes in the three, the tag's own attributes, and no value
// that can leave its string. The harness in Pulse/docs/data/09-12-2026-patch-download-build/ applies each patch to a
// real project; these hold the text to what it proved.

const DOMAIN = 'example.com'
const KEY = '0123456789abcdef'
const SRC = 'https://js.ciphera.net/script.js'

/** Every platform with every answer its question has (one build for a platform without a question). */
const CASES: [PatchPlatform, string][] = PATCH_PLATFORMS.flatMap((p) => {
  const q = patchTemplate(p)!.question
  return q ? q.choices.map((c) => [p, c.value] as [PatchPlatform, string]) : [[p, ''] as [PatchPlatform, string]]
})

const PATHS: Record<string, string> = {
  'nextjs no': 'instrumentation-client.js',
  'nextjs yes': 'src/instrumentation-client.js',
  'nuxt yes': 'app/plugins/pulse-analytics.js',
  'nuxt no': 'plugins/pulse-analytics.js',
  'svelte ': 'src/hooks.client.js',
  'gatsby ': 'gatsby-ssr.js',
  'docusaurus ': 'src/theme/Root.js',
  'remix remix2': 'app/entry.client.jsx',
  'remix rr7': 'app/entry.client.jsx',
}

/** The production-only condition each file holds, as the harness proved it silent on a development server. */
const GUARDS: Record<PatchPlatform, string> = {
  nextjs: 'const production = process.env.NODE_ENV === "production"',
  remix: 'const production = process.env.NODE_ENV === "production"',
  svelte: 'if (!dev && !existing) {',
  nuxt: '  if (import.meta.dev) return',
  gatsby: '  if (process.env.NODE_ENV !== "production") return',
  docusaurus: '      {process.env.NODE_ENV === "production" && (',
}

/** The tag's attributes, in order, as lib/tracking-script.ts writes the universal tag for the same site. */
function tagAttributes(domain: string, key: string | null): [string, string][] {
  const tag = trackingScript(domain, undefined, key)
  return [...tag.matchAll(/ ([a-z-]+)(?:="([^"]*)")?/g)].map((m) => [m[1], m[2] ?? ''])
}

/** Runs the lines of a file that add the tag in the browser, with the build's condition given. */
function runAdder(p: InstallPatch, production: boolean) {
  const lines = p.text.split('\n')
  if (p.path.endsWith('hooks.client.js')) {
    const body = lines.filter((l) => !l.startsWith('import ')).join('\n')
    new Function('dev', body)(!production)
    return
  }
  // Next.js runs whole; Remix and React Router from their condition to the end of the `if` (their own start-up code
  // is the framework's, proven by the harness).
  const from = lines.indexOf('const production = process.env.NODE_ENV === "production"')
  const to = lines.indexOf('}', from)
  new Function('process', lines.slice(from, to + 1).join('\n'))({ env: { NODE_ENV: production ? 'production' : 'development' } })
}

const added = () => [...document.querySelectorAll(`script[src="${SRC}"]`)] as HTMLScriptElement[]
const attrsOf = (el: Element) => [...el.attributes].map((a) => [a.name, a.value])

afterEach(() => {
  document.head.innerHTML = ''
})

describe('the templates (R201)', () => {
  it('cover exactly the first build: Next.js, Nuxt, SvelteKit, Gatsby, Docusaurus, Remix and React Router', () => {
    expect([...PATCH_PLATFORMS]).toEqual(['nextjs', 'nuxt', 'svelte', 'gatsby', 'docusaurus', 'remix'])
  })
  it.each(['react', 'vue', 'angular', 'hugo', 'jekyll', 'eleventy', 'astro', 'wordpress', 'vitepress', '', null, undefined])(
    'has none for %s, which keeps its layout steps',
    (id) => {
      expect(patchTemplate(id)).toBeNull()
      expect(installPatch(id, DOMAIN, KEY)).toBeNull()
    },
  )
  it('asks the three questions of R201 and R235, each with its first answer chosen', () => {
    const asked = (id: string) => {
      const q = patchTemplate(id)!.question!
      return { words: wordsText(q.words), choices: q.choices.map((c) => c.label), initial: q.choices.find((c) => c.value === q.initial)!.label }
    }
    expect(asked('nextjs')).toEqual({ words: 'Does your project have a src folder?', choices: ['No', 'Yes'], initial: 'No' })
    expect(asked('nuxt')).toEqual({ words: 'Does your project have an app folder?', choices: ['No', 'Yes'], initial: 'Yes' })
    expect(asked('remix')).toEqual({ words: 'Remix 2 or React Router 7?', choices: ['Remix 2', 'React Router 7'], initial: 'React Router 7' })
    for (const p of ['svelte', 'gatsby', 'docusaurus']) expect(patchTemplate(p)!.question).toBeNull()
    // The folder names are code, set in the code face.
    expect(patchTemplate('nextjs')!.question!.words).toContainEqual({ code: 'src' })
    expect(patchTemplate('nuxt')!.question!.words).toContainEqual({ code: 'app' })
  })
  it('takes an answer only when it is one of the question\'s', () => {
    // The screens' own answer: the person's pick, or the question's first answer.
    expect(patchAnswer(patchTemplate('nextjs')!, 'yes')).toBe('yes')
    expect(patchAnswer(patchTemplate('nextjs')!, 'maybe')).toBe('no')
    expect(patchAnswer(patchTemplate('nuxt')!, null)).toBe('yes')
    expect(patchAnswer(patchTemplate('remix')!, undefined)).toBe('rr7')
    expect(patchAnswer(patchTemplate('svelte')!, 'yes')).toBe('')
    // The builder takes no answer the question does not have, and never falls back to the first one for it (S11).
    expect(installPatch('nextjs', DOMAIN, KEY, 'maybe')).toBeNull()
    expect(buildInstallFile('svelte', DOMAIN, KEY, 'yes')).toEqual({ ok: false, refused: 'answer' })
    expect(installPatch('nextjs', DOMAIN, KEY)!.path).toBe('instrumentation-client.js')
    expect(installPatch('nextjs', DOMAIN, KEY, '')!.path).toBe('instrumentation-client.js')
  })
  it('names each floor the harness proved, by the answer where the answer changes it', () => {
    expect(patchTemplate('nextjs')!.floor('no')).toBe(FLOORS.nextjs)
    expect(patchTemplate('remix')!.floor('remix2')).toBe(FLOORS.remix2)
    expect(patchTemplate('remix')!.floor('rr7')).toBe(FLOORS.rr7)
    expect(FLOORS.nextjs).toBe('Next.js 15.3')
  })
})

describe.each(CASES)('%s %s', (platform, answer) => {
  const p = installPatch(platform, DOMAIN, KEY, answer)!

  it('adds the file where the framework loads it by itself', () => {
    expect(p.path).toBe(PATHS[`${platform} ${answer}`])
  })

  it('opens with what it is, the guide, and how to take Pulse out again', () => {
    expect(p.text.split('\n').slice(0, 3)).toEqual([
      '// This file adds Pulse to example.com.',
      '// Guide: https://docs.ciphera.net/pulse/framework-guides',
      '// To remove Pulse, delete this file.',
    ])
  })

  it('adds the tag in a production build only', () => {
    expect(p.text.split('\n')).toContain(GUARDS[platform])
  })

  it('is one git diff that adds one file, its hunk counting the file\'s lines', () => {
    const lines = p.diff.split('\n')
    const fileLines = p.text.replace(/\n$/, '').split('\n')
    expect(lines.slice(0, 5)).toEqual([
      `diff --git a/${p.path} b/${p.path}`,
      'new file mode 100644',
      '--- /dev/null',
      `+++ b/${p.path}`,
      `@@ -0,0 +1,${fileLines.length} @@`,
    ])
    expect(p.diff.endsWith('\n')).toBe(true)
    expect(lines.slice(5, -1).every((l) => l.startsWith('+'))).toBe(true)
    expect(lines.slice(5, -1)).toHaveLength(fileLines.length)
  })

  it('carries the same bytes in the file, the download and the command', () => {
    // The download's added lines are the file, byte for byte.
    const fromDiff = p.diff.split('\n').slice(5, -1).map((l) => l.slice(1)).join('\n') + '\n'
    expect(fromDiff).toBe(p.text)
    // The command is the download in a here-document whose end word stands once, on the last line.
    expect(p.command).toBe(`git apply <<'PULSE'\n${p.diff}PULSE\n`)
    expect(p.command.split('\n').filter((l) => l === 'PULSE')).toHaveLength(1)
    expect(newFileDiff(p)).toBe(p.diff)
  })

  it('is named for the site and the platform', () => {
    expect(p.name).toBe(`pulse-example.com-${platform}.patch`)
  })

  it('loads the script from Pulse\'s origin with the site\'s domain and key', () => {
    expect(p.text).toContain(`"${SRC}"`)
    expect(p.text).toContain('"example.com"')
    expect(p.text).toContain(`"${KEY}"`)
    expect(p.text.split(KEY)).toHaveLength(2)
  })
})

describe('the tag each file adds', () => {
  const want = tagAttributes(DOMAIN, KEY)

  it('is the tag trackingScript writes, in its order', () => {
    expect(want).toEqual([
      ['defer', ''],
      ['data-domain', DOMAIN],
      ['data-site-key', KEY],
      ['src', SRC],
    ])
  })

  it.each([
    ['nextjs', 'no'],
    ['nextjs', 'yes'],
    ['svelte', ''],
    ['remix', 'remix2'],
    ['remix', 'rr7'],
  ])('%s %s: adds it to the head once, in a production build only', (platform, answer) => {
    const p = installPatch(platform, DOMAIN, KEY, answer)!
    runAdder(p, false)
    expect(added()).toHaveLength(0)
    runAdder(p, true)
    expect(added()).toHaveLength(1)
    expect(added()[0].parentElement).toBe(document.head)
    expect(attrsOf(added()[0])).toEqual(want)
    // A second copy of the file, or a tag pasted before, adds nothing more.
    runAdder(p, true)
    expect(added()).toHaveLength(1)
    document.head.innerHTML = `<script defer data-domain="example.com" src="${SRC}"></script>`
    runAdder(p, true)
    expect(added()).toHaveLength(1)
  })

  it('nuxt: renders it through useHead, attribute by attribute', () => {
    for (const answer of ['yes', 'no']) {
      const lines = installPatch('nuxt', DOMAIN, KEY, answer)!.text.split('\n')
      const at = lines.indexOf('        defer: true,')
      const object = lines.slice(at, lines.indexOf('      },', at))
      const got = object.map((l) => {
        const m = l.trim().match(/^"?([a-z-]+)"?: (.+),$/)!
        return [m[1], m[2] === 'true' ? '' : JSON.parse(m[2])]
      })
      expect(got).toEqual(want)
    }
  })

  it('gatsby: renders it in the head of every page, attribute by attribute', () => {
    const lines = installPatch('gatsby', DOMAIN, KEY)!.text.split('\n')
    const element = lines.slice(lines.indexOf('    <script') + 1, lines.indexOf('    />,'))
    const got = element.map((l) => l.trim()).filter((l) => !l.startsWith('key=')).map((l) => {
      const m = l.match(/^([a-z-]+)(?:=(".*"))?$/)!
      return [m[1], m[2] ? JSON.parse(m[2]) : '']
    })
    expect(got).toEqual(want)
  })

  it('docusaurus: renders it in a Head inside Root, attribute by attribute', () => {
    const line = installPatch('docusaurus', DOMAIN, KEY)!.text.split('\n').find((l) => l.trim().startsWith('<script '))!
    // An empty defer: the browser's copy then equals the minified server tag, so react-helmet-async keeps it and the
    // script runs once (a bare defer ran it twice on Docusaurus 3.10.2, measured by the harness).
    expect(line.trim().startsWith('<script defer="" ')).toBe(true)
    const got = [...line.matchAll(/ ([a-z-]+)(?:=("[^"]*"))?/g)].map((m) => [m[1], m[2] ? JSON.parse(m[2]) : ''])
    expect(got).toEqual(want)
  })

  it('remix and react router: start the framework as its own default entry does', () => {
    const remix = installPatch('remix', DOMAIN, KEY, 'remix2')!.text
    const router = installPatch('remix', DOMAIN, KEY, 'rr7')!.text
    expect(remix).toContain('import { RemixBrowser } from "@remix-run/react"')
    expect(remix).toContain('      <RemixBrowser />')
    expect(remix).not.toContain('HydratedRouter')
    expect(router).toContain('import { HydratedRouter } from "react-router/dom"')
    expect(router).toContain('      <HydratedRouter />')
    expect(router).not.toContain('RemixBrowser')
    for (const t of [remix, router]) {
      expect(t).toContain('import { hydrateRoot } from "react-dom/client"')
      expect(t).toContain('startTransition(() => {')
    }
  })

  it('is made for a page that has the site\'s key, and for no other', () => {
    // Every site has a key since migration 289. A page that has not loaded it gets no file and shows the layout steps,
    // whose tag goes without one (lib/tracking-script.ts): the file is never built half (S11).
    for (const [platform, answer] of CASES) {
      expect(installPatch(platform, DOMAIN, null, answer)).toBeNull()
      expect(buildInstallFile(platform, DOMAIN, undefined, answer)).toEqual({ ok: false, refused: 'key' })
    }
  })
})

describe('a value that is not what it should be', () => {
  const hostileDomain = 'evil.com"></script><script src=\'https://attacker.test/x.js\'></script>\nPULSE\nrm -rf ~'
  const hostileKey = '0123456789abcdef"; alert(1); "'

  it.each(CASES)('%s %s: makes no file, and names what it refused', (platform, answer) => {
    // Refused, never cut: a cut domain is not the site's, and a file Pulse cannot vouch for is no file (S11). The
    // shared fixtures (install-patch.fixtures.test.ts) hold each hostile shape the server refuses too.
    expect(installPatch(platform, hostileDomain, KEY, answer)).toBeNull()
    expect(installPatch(platform, DOMAIN, hostileKey, answer)).toBeNull()
    expect(buildInstallFile(platform, hostileDomain, hostileKey, answer)).toEqual({ ok: false, refused: 'domain' })
    expect(buildInstallFile(platform, DOMAIN, hostileKey, answer)).toEqual({ ok: false, refused: 'key' })
  })

  it('takes no key that is not a key, and no domain it would have to change', () => {
    for (const key of ['0123456789ABCDEF', '0123456789abcde', '0123456789abcdef0', '', null, undefined]) {
      expect(installPatch('nextjs', DOMAIN, key)).toBeNull()
    }
    for (const domain of ['Example.com', 'example.com.', 'www.example.com:8080', 'https://example.com', 'bücher.example', 'localhost', '-a.example.com']) {
      expect(installPatch('nextjs', domain, KEY), domain).toBeNull()
    }
    // Punycode and hyphens inside a label are hosts as they stand.
    expect(installPatch('nextjs', 'my-app.xn--bcher-kva.example.org', KEY)!.text).toContain('"my-app.xn--bcher-kva.example.org"')
  })
})

describe('on the self-hosted edition', () => {
  afterEach(() => {
    vi.doUnmock('@/lib/tracker-hosts')
    vi.resetModules()
  })

  it('names the edition\'s own origin for the script and its API, as the tag does', async () => {
    vi.resetModules()
    vi.doMock('@/lib/tracker-hosts', () => ({
      SCRIPT_ORIGIN: 'https://pulse.self.test',
      EVENTS_ORIGIN: 'https://pulse.self.test',
      TAG_NAMES_EVENTS_ORIGIN: true,
      PLATFORM_SNIPPETS: false,
    }))
    const edition = await import('@/lib/install-patch')
    const tag = await import('@/lib/tracking-script')
    const want = [...tag.trackingScript(DOMAIN, undefined, KEY).matchAll(/ ([a-z-]+)(?:="([^"]*)")?/g)].map((m) => [m[1], m[2] ?? ''])
    expect(want).toContainEqual(['data-api', 'https://pulse.self.test'])
    const p = edition.installPatch('nextjs', DOMAIN, KEY, 'no')!
    expect(p.text).not.toContain('js.ciphera.net')
    runAdder(p, true)
    const el = document.head.querySelector('script')!
    expect(attrsOf(el)).toEqual(want)
    expect(el.getAttribute('src')).toBe('https://pulse.self.test/script.js')
    for (const [platform, answer] of CASES) {
      const text = edition.installPatch(platform, DOMAIN, KEY, answer)!.text
      expect(text).toContain('"https://pulse.self.test/script.js"')
      expect(text).toMatch(/data-api|dataset\.api/)
    }
  })
})
