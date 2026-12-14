// The GitHub screens' test harness: the API client as a table of stand-in answers (nothing reaches a network, and an
// unexpected call fails the test that made it), the server's answer shapes, and the screens rendered as the setup
// draws them. Not a test file: the suites import it.
import { vi } from 'vitest'
import { SWRConfig } from 'swr'
import type { ReactNode } from 'react'
import { ApiError } from '@/lib/api/client'
import { Flow } from '../Flow'
import { useGitHubFlow, writeFlow, type GitHubFlowEntry } from '../store'

export const SITE = '0a000000-0000-4000-8000-000000000001'
export const DOMAIN = 'look-test.ciphera.net'
export const RID = 'abcdefghijklmnopqrstuvwxyz'
export const ACCOUNT = 'a'.repeat(64)
export const OTHER_ACCOUNT = 'c'.repeat(64)
export const SHA = 'f'.repeat(40)
export const repoHandle = (i: number) => i.toString(16).padStart(64, 'b')

type Answer = (path: string, init?: { method?: string; body?: string }) => unknown
const table: Array<[RegExp, Answer]> = []

/** Answers `path` (matched by `re`) with `answer`; a later entry for the same path wins. */
export function on(re: RegExp, answer: Answer) {
  table.unshift([re, answer])
}

export function resetAnswers() {
  table.length = 0
}

/** The client's stand-in: the first matching answer, or a failure naming the call. */
export async function answerFor(path: string, init?: { method?: string; body?: string }): Promise<unknown> {
  for (const [re, answer] of table) if (re.test(path)) return answer(path, init)
  throw new Error(`no stand-in answer for ${path}`)
}

/** A refusal as the client throws it. */
export const refuse = (status: number, error?: string, extra: Record<string, unknown> = {}) => () => {
  throw new ApiError('refused', status, error ? { error, ...extra } : {})
}

export const PATHS = {
  start: /\/github\/start$/,
  verify: /\/requests\/[a-z2-7]{26}\/verify$/,
  read: /\/requests\/[a-z2-7]{26}$/,
  repositories: /\/requests\/[a-z2-7]{26}\/repositories\?/,
  plan: /\/requests\/[a-z2-7]{26}\/plan$/,
  open: /\/requests\/[a-z2-7]{26}\/open$/,
  link: /\/sites\/[0-9a-f-]{36}\/github$/,
}

/**
 * The App's own page as staging's server answers it (the test App). The screens link to the answer's App, so a link to
 * any other App (the production one written into the screens, say) fails the checks that use this.
 */
export const APP_URL = 'https://github.com/apps/pulse-analytics-test'

export const view = (accounts: { installation: string; login: string }[] = [{ installation: ACCOUNT, login: 'ciphera-net' }], over: Record<string, unknown> = {}) => ({
  stage: 'verified',
  from: 'setup',
  expires_at: '2026-12-13T23:30:00Z',
  accounts: accounts.map((a) => ({ ...a, all_repositories: false })),
  cut: false,
  app_url: APP_URL,
  ...over,
})

/** A 5.3 answer as a server older than `app_url` wrote it. */
export const viewWithoutApp = () => {
  const v: Record<string, unknown> = view()
  delete v.app_url
  return v
}

export const repo = (i: number, name: string, over: { private?: boolean; archived?: boolean } = {}) => ({
  repository: repoHandle(i),
  name,
  private: over.private ?? true,
  archived: over.archived ?? false,
})

export const page = (repositories: unknown[], over: { more?: boolean; without_push?: number; cut?: boolean } = {}) => ({
  repositories,
  more: over.more ?? false,
  without_push: over.without_push ?? 0,
  cut: over.cut ?? false,
})

export const FILE_TEXT = '// This file adds Pulse to look-test.ciphera.net.\n// Guide: https://docs.ciphera.net/pulse/framework-guides\n'

export const ready = (over: Record<string, unknown> = {}) => ({
  outcome: 'ready',
  platform: 'nextjs',
  version: '16.0.3',
  directories: [],
  directory: '',
  base: { branch: 'main', sha: SHA },
  file: { path: 'src/instrumentation-client.js', text: FILE_TEXT },
  pull_request: { title: 'Add Pulse Analytics', body: 'This pull request adds one file' },
  ...over,
})

export const entryFor = (over: Partial<GitHubFlowEntry> = {}): GitHubFlowEntry => ({
  siteId: SITE,
  place: 'setup',
  rid: RID,
  from: 'setup',
  outcome: null,
  opened: null,
  at: Date.now(),
  ...over,
})

export const spies = { onFile: vi.fn(), onLayout: vi.fn() }

/** The screens for the site's entry, as the setup draws them, with a cache of their own. */
export function FlowFor() {
  const entry = useGitHubFlow(SITE)
  if (!entry) return <p data-testid="no-entry" />
  return <Flow site={{ id: SITE, domain: DOMAIN }} entry={entry} onFile={spies.onFile} onLayout={spies.onLayout} />
}

export function Fresh({ children }: { children: ReactNode }) {
  return <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, errorRetryCount: 0 }}>{children}</SWRConfig>
}

/** Writes the entry the screens start from. */
export function seed(entry: GitHubFlowEntry = entryFor()) {
  writeFlow(entry)
}
