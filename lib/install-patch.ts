import { docsUrl } from '@/lib/docs'
import { tagDomain, tagKey } from '@/lib/tracking-script'
import { EVENTS_ORIGIN, SCRIPT_ORIGIN, TAG_NAMES_EVENTS_ORIGIN } from '@/lib/tracker-hosts'

/**
 * The one file a code project adds to load Pulse, and the two other ways to take it: a patch to download and a
 * command to paste into a terminal, the same bytes in all three (step 8 of the onboarding overhaul, PUL-103: rulings
 * R199 to R201 and R233 to R235; design Pulse/docs/plans/08-12-2026-patch-download-design.md, sections 3 and 5). ONE
 * builder for every surface that shows it (the setup's "I add it myself" and Settings' Tracking script), as
 * trackingScript is one builder for the tag.
 *
 * Every template ADDS one file the framework loads by itself, so the patch carries no context lines and applies to any
 * project, whatever its own files look like. A project that has a file of that name already gets git's refusal
 * ("already exists in working directory") and nothing changes. A file of the same role with another extension is not
 * something git can see: the words under the actions name it (components/sites/InstallFile.tsx).
 *
 * What each file does (design section 2): the browser's own code adds the tag (Next.js, SvelteKit, Remix and React
 * Router), or the framework renders a real tag into the page's head (Nuxt, Gatsby, Docusaurus). Either way it adds the
 * tag only in a production build (the tracker has no localhost guard, R201's stated default) and carries the site's
 * domain and key through the tag's own two cuts (lib/tracking-script.ts), then JSON-encoded, so no value can leave
 * its string. The tracker itself runs once whatever the number of tags (`window.__pulseInstalled`).
 *
 * 🔴 Each template is proven by the harness in Pulse/docs/data/09-12-2026-patch-download-build/ (a fresh project at
 * the floor and the newest version, the patch applied, a production build that loads the script with the site's
 * domain and key, a development server that loads none). A floor in FLOORS is the lowest version that harness ran.
 * A template that stops passing after a framework release leaves this file until it passes again.
 */

/** The registry ids (lib/integrations) that have a template. Every other platform keeps its layout steps. */
export const PATCH_PLATFORMS = ['nextjs', 'nuxt', 'svelte', 'gatsby', 'docusaurus', 'remix'] as const
export type PatchPlatform = (typeof PATCH_PLATFORMS)[number]

/** Words with code names in them: a `{ code }` part is set in the code face wherever it stands. */
export type Words = readonly (string | { code: string })[]

/** Words as plain text, for an accessible name and for tests. */
export const wordsText = (words: Words): string => words.map((p) => (typeof p === 'string' ? p : p.code)).join('')

export interface PatchChoice {
  value: string
  label: string
}

/** A question with two buttons, asked where one file name cannot fit every project (R201, R235). */
export interface PatchQuestion {
  words: Words
  /** The two answers, in the order the buttons stand. */
  choices: readonly [PatchChoice, PatchChoice]
  /** The answer chosen until the person picks one. */
  initial: string
}

export interface PatchTemplate {
  platform: PatchPlatform
  question: PatchQuestion | null
  /** The framework and the lowest version the file works on, as the words name them ("Next.js 15.3"). */
  floor: (answer: string) => string
  /**
   * The second sentence under the actions: where the lines go when the project has a file of the same role already.
   * Null where the file's name is Pulse's own (Nuxt's plugin), which no project has before.
   */
  exists: Words | null
}

const YES_NO: readonly [PatchChoice, PatchChoice] = [
  { value: 'no', label: 'No' },
  { value: 'yes', label: 'Yes' },
]

/**
 * The floors the harness proved (Pulse/docs/data/09-12-2026-patch-download-build/README.md). The words state them
 * above the download, because a file a framework is too old to load applies cleanly and loads nothing.
 */
export const FLOORS = {
  nextjs: 'Next.js 15.3',
  nuxt: 'Nuxt 3.7',
  svelte: 'SvelteKit 1.0',
  gatsby: 'Gatsby 2.0',
  docusaurus: 'Docusaurus 2.0',
  remix2: 'Remix 2.0',
  rr7: 'React Router 7.0',
} as const

const TEMPLATES: Record<PatchPlatform, PatchTemplate> = {
  nextjs: {
    platform: 'nextjs',
    // R201: two buttons, "No" first and chosen.
    question: { words: ['Does your project have a ', { code: 'src' }, ' folder?'], choices: YES_NO, initial: 'no' },
    floor: () => FLOORS.nextjs,
    exists: ['If your project already has ', { code: 'instrumentation-client.ts' }, ' or ', { code: '.js' }, ', add these lines to it instead.'],
  },
  nuxt: {
    platform: 'nuxt',
    // R235: "Yes" chosen, because Nuxt 4's source folder is app/.
    question: { words: ['Does your project have an ', { code: 'app' }, ' folder?'], choices: YES_NO, initial: 'yes' },
    floor: () => FLOORS.nuxt,
    exists: null,
  },
  svelte: {
    platform: 'svelte',
    question: null,
    floor: () => FLOORS.svelte,
    exists: ['If your project already has ', { code: 'src/hooks.client.ts' }, ' or ', { code: '.js' }, ', add these lines to it instead.'],
  },
  gatsby: {
    platform: 'gatsby',
    question: null,
    floor: () => FLOORS.gatsby,
    exists: ['If your project already has ', { code: 'gatsby-ssr.tsx' }, ' or ', { code: '.js' }, ', add these lines to it instead.'],
  },
  docusaurus: {
    platform: 'docusaurus',
    question: null,
    floor: () => FLOORS.docusaurus,
    exists: ['If your project already has ', { code: 'src/theme/Root.js' }, ', add the ', { code: '<Head>' }, ' part to it instead.'],
  },
  remix: {
    platform: 'remix',
    // R235: one registry entry for both; "React Router 7" chosen, Remix's own successor.
    question: {
      words: ['Remix 2 or React Router 7?'],
      choices: [
        { value: 'remix2', label: 'Remix 2' },
        { value: 'rr7', label: 'React Router 7' },
      ],
      initial: 'rr7',
    },
    floor: (answer) => (answer === 'remix2' ? FLOORS.remix2 : FLOORS.rr7),
    exists: ['If your project already has ', { code: 'app/entry.client.tsx' }, ' or ', { code: '.jsx' }, ', add these lines to it instead.'],
  },
}

const isPatchPlatform = (id: string): id is PatchPlatform => (PATCH_PLATFORMS as readonly string[]).includes(id)

/** The template for a registry id, or null for a platform that keeps its layout steps (Vite, Angular, Hugo, ...). */
export function patchTemplate(platformId: string | null | undefined): PatchTemplate | null {
  return platformId && isPatchPlatform(platformId) ? TEMPLATES[platformId] : null
}

/** The answer a template is built for: the one given when it is one of the question's, else the question's own. */
export function patchAnswer(template: PatchTemplate, answer?: string | null): string {
  const q = template.question
  if (!q) return ''
  return q.choices.some((c) => c.value === answer) ? (answer as string) : q.initial
}

// ------------------------------------------------------------------ the file

const q = (s: string) => JSON.stringify(s)
const SCRIPT_SRC = `${SCRIPT_ORIGIN}/script.js`

/** The tag's attributes in the tag's own order (trackingScript): domain, key, the edition's API, src. */
function attributes(domain: string, key: string | null): [string, string][] {
  return [
    ['data-domain', domain],
    ...(key ? ([['data-site-key', key]] as [string, string][]) : []),
    ...(TAG_NAMES_EVENTS_ORIGIN ? ([['data-api', EVENTS_ORIGIN]] as [string, string][]) : []),
  ]
}

/** The file's first lines: what it is, the guide, and how to take Pulse out again. */
const head = (domain: string) => [`// This file adds Pulse to ${domain}.`, `// Guide: ${docsUrl('framework-guides')}`, '// To remove Pulse, delete this file.']

/** The lines that add the tag in the browser, once: inside the `if` that holds the build's own condition. */
function addTag(domain: string, key: string | null, when: string): string[] {
  const dataset: Record<string, string> = { 'data-domain': 'domain', 'data-site-key': 'siteKey', 'data-api': 'api' }
  return [
    'const existing = document.querySelector("script[data-domain]")',
    '',
    `if (${when} && !existing) {`,
    '  const script = document.createElement("script")',
    '  script.defer = true',
    ...attributes(domain, key).map(([name, value]) => `  script.dataset.${dataset[name]} = ${q(value)}`),
    `  script.src = ${q(SCRIPT_SRC)}`,
    '  document.head.appendChild(script)',
    '}',
  ]
}

/** The framework's own start-up code, which an added `entry.client` replaces (R201: each version's default). */
function hydrate(router: 'remix2' | 'rr7'): { imports: string[]; start: string[] } {
  const tag = router === 'remix2' ? 'RemixBrowser' : 'HydratedRouter'
  return {
    imports: [
      router === 'remix2' ? 'import { RemixBrowser } from "@remix-run/react"' : 'import { HydratedRouter } from "react-router/dom"',
      'import { startTransition, StrictMode } from "react"',
      'import { hydrateRoot } from "react-dom/client"',
    ],
    start: ['startTransition(() => {', '  hydrateRoot(', '    document,', '    <StrictMode>', `      <${tag} />`, '    </StrictMode>', '  )', '})'],
  }
}

export interface InstallFile {
  /** Where the file goes, from the site's folder. */
  path: string
  /** The file's bytes. */
  text: string
}

/** The file for a template, the site and an answer (cut and encoded as the tag is). */
function fileFor(template: PatchTemplate, domain: string, key: string | null, answer: string): InstallFile {
  const lines = head(domain)
  const jsx = (name: string, value: string) => `${name}=${q(value)}`
  switch (template.platform) {
    case 'nextjs':
      return {
        path: answer === 'yes' ? 'src/instrumentation-client.js' : 'instrumentation-client.js',
        text: [...lines, 'const production = process.env.NODE_ENV === "production"', ...addTag(domain, key, 'production')].join('\n') + '\n',
      }
    case 'svelte':
      return {
        path: 'src/hooks.client.js',
        text: [...lines, 'import { dev } from "$app/environment"', '', ...addTag(domain, key, '!dev')].join('\n') + '\n',
      }
    case 'remix': {
      const router = answer === 'remix2' ? 'remix2' : 'rr7'
      const { imports, start } = hydrate(router)
      return {
        path: 'app/entry.client.jsx',
        text:
          [...lines, ...imports, '', 'const production = process.env.NODE_ENV === "production"', ...addTag(domain, key, 'production'), '', ...start].join('\n') + '\n',
      }
    }
    case 'nuxt':
      return {
        path: answer === 'no' ? 'plugins/pulse-analytics.js' : 'app/plugins/pulse-analytics.js',
        text:
          [
            ...lines,
            'export default defineNuxtPlugin(() => {',
            '  if (import.meta.dev) return',
            '  useHead({',
            '    script: [',
            '      {',
            '        defer: true,',
            ...attributes(domain, key).map(([name, value]) => `        ${q(name)}: ${q(value)},`),
            `        src: ${q(SCRIPT_SRC)},`,
            '      },',
            '    ],',
            '  })',
            '})',
          ].join('\n') + '\n',
      }
    case 'gatsby':
      return {
        path: 'gatsby-ssr.js',
        text:
          [
            ...lines,
            'import React from "react"',
            '',
            'export const onRenderBody = ({ setHeadComponents }) => {',
            '  if (process.env.NODE_ENV !== "production") return',
            '  setHeadComponents([',
            '    <script',
            '      key="pulse-analytics"',
            '      defer',
            ...attributes(domain, key).map(([name, value]) => `      ${jsx(name, value)}`),
            `      ${jsx('src', SCRIPT_SRC)}`,
            '    />,',
            '  ])',
            '}',
          ].join('\n') + '\n',
      }
    case 'docusaurus':
      // 🔴 `defer=""`, never a bare `defer`: Docusaurus 3.10's HTML minifier writes the server's tag with an empty
      // defer, react-helmet-async builds the same tag on the browser with `defer="true"`, finds the two unequal, and
      // swaps them, so the script ran a second time (the harness, 09-12-2026). With "" the two are equal.
      return {
        path: 'src/theme/Root.js',
        text:
          [
            ...lines,
            'import React from "react"',
            'import Head from "@docusaurus/Head"',
            '',
            'export default function Root({ children }) {',
            '  return (',
            '    <>',
            '      {process.env.NODE_ENV === "production" && (',
            '        <Head>',
            `          <script defer="" ${[...attributes(domain, key), ['src', SCRIPT_SRC] as [string, string]].map(([n, v]) => jsx(n, v)).join(' ')} />`,
            '        </Head>',
            '      )}',
            '      {children}',
            '    </>',
            '  )',
            '}',
          ].join('\n') + '\n',
      }
  }
}

export interface InstallPatch extends InstallFile {
  /** The download's name: `pulse-<domain>-<registry id>.patch` (design section 5). */
  name: string
  /** One git diff that adds the file: `git apply`, `git apply --check` and `patch -p1` all read it. */
  diff: string
  /** The same diff inside a quoted here-document, for one paste into a terminal in the site's folder. */
  command: string
}

/** The diff that adds one file: no context lines, so it applies whatever the project's own files say. */
export function newFileDiff(file: InstallFile): string {
  const body = file.text.replace(/\n$/, '').split('\n')
  return (
    [
      `diff --git a/${file.path} b/${file.path}`,
      'new file mode 100644',
      '--- /dev/null',
      `+++ b/${file.path}`,
      `@@ -0,0 +1,${body.length} @@`,
      ...body.map((line) => `+${line}`),
    ].join('\n') + '\n'
  )
}

/** The terminal command: the diff in a here-document whose quoted end word keeps the shell from reading inside it. */
export const applyCommand = (diff: string): string => `git apply <<'PULSE'\n${diff}PULSE\n`

/**
 * The file, the patch and the command for a platform, a site and an answer to the platform's question; null for a
 * platform without a template. The three carry the same bytes: the diff's added lines ARE the file, and the command
 * IS the diff.
 */
export function installPatch(platformId: string | null | undefined, domain: string, siteKey: string | null | undefined, answer?: string | null): InstallPatch | null {
  const template = patchTemplate(platformId)
  if (!template) return null
  const site = tagDomain(domain)
  const file = fileFor(template, site, tagKey(siteKey), patchAnswer(template, answer))
  const diff = newFileDiff(file)
  return { ...file, name: `pulse-${site}-${template.platform}.patch`, diff, command: applyCommand(diff) }
}
