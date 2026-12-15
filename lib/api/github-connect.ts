// "Open a pull request on GitHub": the dashboard's half of pulse-backend's GitHub App connection (Cloud only; the
// Community Edition holds no App and leaves this file out, scripts/community-edition.mjs). The contract is section 5 of
// Pulse/docs/plans/10-12-2026-github-app-connection-design.md as built in pulse-backend's internal/api/
// github_connect.go, github_connect_verify.go and github_connect_routes.go; where the two differ, this file follows
// the code. Every route is a session route under /api/v1/sites/:id/github and needs integrations.manage.
//
// Every answer is parsed, never cast (security review S20): a shape this file does not know is an error, never a
// screen drawn from fields that are not there. Account and repository names, folders, versions and the file come back
// as text for the screen to show as text. Nothing here reaches a GitHub host: the browser goes to GitHub only by
// following an address the server answered, and only through followGitHub (lib/github-connect/redirect.ts).
import apiRequest, { ApiError, type SendOptions } from './client'

/** Where a pull request was started: the setup, or Site settings' Tracking script (5.1's `from`, R309). */
export type GitHubFrom = 'setup' | 'settings'

/** A request's stages as the server keeps them (5.2a, 5.10). */
export type GitHubStage = 'sent' | 'install' | 'asked' | 'verifying' | 'verified'

/** What a verification answered: its stage after the call (cancelled and none end the request), or GitHub's install page. */
export type GitHubVerifyAnswer =
  | { kind: 'stage'; stage: GitHubStage | 'cancelled' | 'none'; from: GitHubFrom | null }
  | { kind: 'install'; redirect: string; from: GitHubFrom | null }

/** One account the App is installed on that the person can reach (5.3). `installation` is an opaque handle. */
export interface GitHubAccount {
  installation: string
  login: string
  allRepositories: boolean
}

/** A request after its verification (5.3): the accounts' names are read live from GitHub and never stored. */
export interface GitHubRequestView {
  stage: GitHubStage
  from: GitHubFrom | null
  expiresAt: string
  accounts: GitHubAccount[]
  /** The person can reach more accounts than the verification kept (5 at most). */
  cut: boolean
  /**
   * The App's own page on GitHub, `https://github.com/apps/<slug>`, of the App the server is configured with (the test
   * App on staging). null with no App configured, and in an answer older than the field: the screens then link to no
   * App at all, never to an address of their own.
   */
  appUrl: string | null
}

/** One repository the person can push to (5.4). `repository` is an opaque handle bound to its account. */
export interface GitHubRepository {
  repository: string
  name: string
  private: boolean
  archived: boolean
}

/** One page of an account's repositories (5.4): GitHub's page of 100, only those in the person's set with push. */
export interface GitHubRepositoriesPage {
  repositories: GitHubRepository[]
  more: boolean
  /** Repositories on this page the person can read and not push to: left out, and counted (R260). */
  withoutPush: number
  /** The person's set was cut at a cap, or GitHub holds more than the last page Pulse reads. */
  cut: boolean
}

/** The outcomes of a plan (5.5): the first that applies. */
export type GitHubPlanOutcome = 'archived' | 'empty' | 'choose_directory' | 'unsupported' | 'too_old' | 'file_exists' | 'open_already' | 'ready'

export interface GitHubPlan {
  outcome: GitHubPlanOutcome
  /** The template's id (nextjs, nuxt, svelte, gatsby, docusaurus, remix), when the reading found one. */
  platform: string | null
  /** The framework's lowest version as the server printed it; null when it could not be read. */
  version: string | null
  /** The template's floor ("15.3"), with too_old. */
  floor: string | null
  /** The folders that hold a supported framework, when there is more than one. */
  directories: string[]
  /** The chosen folder; "" is the repository's root. */
  directory: string
  /** The default branch and the commit the plan read. */
  base: { branch: string; sha: string } | null
  /** The file the pull request adds, with ready. */
  file: { path: string; text: string } | null
  /** What is in the way, with file_exists. */
  path: string | null
  /** The open pull request, with open_already. */
  number: number | null
  url: string | null
}

/** The site's link as Pulse holds it (5.7), and the answer of an opened pull request (5.6). */
export type GitHubLinkState = 'none' | 'open' | 'merged' | 'closed' | 'gone' | 'repository_gone'

export interface GitHubLink {
  state: GitHubLinkState
  number: number | null
  /** The pull request's address. null when the answer did not ask GitHub (5.7): keep the last one given. */
  url: string | null
  /**
   * The branch the pull request stands on: the one the open created (5.6), or its head as 5.7 read it from GitHub.
   * null when the answer did not ask GitHub (5.7's minute, a stored state), as the address is: keep the last one given,
   * and never name one of the screen's own.
   */
  branch: string | null
  checkedAt: string | null
  /** When Pulse opened the pull request (5.7, the row's time in UTC). null in 5.6's answer and for a site with none. */
  createdAt: string | null
  /** The App's own page on GitHub, as 5.3's `appUrl` (5.7). null in 5.6's answer and with no App configured. */
  appUrl: string | null
}

// ------------------------------------------------------------------ parsing

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)

function unknownShape(what: string): never {
  throw new Error(`The GitHub connection's answer came in a shape this app does not know (${what}).`)
}

const FROMS: readonly GitHubFrom[] = ['setup', 'settings']
const STAGES: readonly GitHubStage[] = ['sent', 'install', 'asked', 'verifying', 'verified']
const OUTCOMES: readonly GitHubPlanOutcome[] = ['archived', 'empty', 'choose_directory', 'unsupported', 'too_old', 'file_exists', 'open_already', 'ready']
const LINK_STATES: readonly GitHubLinkState[] = ['none', 'open', 'merged', 'closed', 'gone', 'repository_gone']

const oneOf = <T extends string>(list: readonly T[], v: unknown): T | null => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : null)

/** `from` is always written by the server; an empty one (a request older than the field) is no place at all. */
const fromOf = (v: unknown): GitHubFrom | null => oneOf(FROMS, v)

/** A positive whole number, or null when absent. */
function countOf(v: unknown, what: string): number | null {
  if (v === null || v === undefined) return null
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) return unknownShape(what)
  return v
}

const flag = (v: unknown, what: string): boolean => (typeof v === 'boolean' ? v : unknownShape(what))

/** A time the server wrote (RFC 3339), or null when absent. */
function timeOf(v: unknown, what: string): string | null {
  if (v === null || v === undefined) return null
  const t = text(v)
  if (t === null || Number.isNaN(Date.parse(t))) return unknownShape(what)
  return t
}

const APP_PAGE_PREFIX = 'https://github.com/apps/'
/** A slug as GitHub prints one (and as pulse-backend checks the configured one): lowercase words joined by hyphens. */
const APP_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/**
 * `app_url` (5.3, 5.7): the App's own page, `https://github.com/apps/<slug>`, or null (no App configured, or an answer
 * older than the field). The screens put it in a link and add GitHub's install path to it, so any other text is an
 * answer this app does not know.
 */
function appPageOf(v: unknown): string | null {
  if (v === null || v === undefined) return null
  if (!isAppPage(v)) return unknownShape("an App address that is not GitHub's")
  return v
}

function isAppPage(v: unknown): v is string {
  const slug = typeof v === 'string' && v.startsWith(APP_PAGE_PREFIX) ? v.slice(APP_PAGE_PREFIX.length) : ''
  return slug.length > 0 && slug.length <= 64 && APP_SLUG.test(slug)
}

/** A pull request's address on github.com; the group is `owner/name`. */
export const GITHUB_PULL_URL = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/pull\/[0-9]+$/

/**
 * A pull request's address the screens may put in a link: GitHub's own, or null (final review F4). The server builds
 * these addresses itself, so any other text is a wrong answer, and it never becomes a link to another site. Also used
 * on an address read back from the tab's storage.
 */
export function gitHubPullUrlOf(v: unknown): string | null {
  return typeof v === 'string' && GITHUB_PULL_URL.test(v) ? v : null
}

/** The branches Pulse makes: `pulse/add-analytics`, then `-2` to `-5` (5.6). */
const PULSE_BRANCH = /^pulse\/add-analytics(?:-[2-5])?$/

/** 5.1: `{"redirect": "<address>"}`. Where the address may lead is followGitHub's to decide, not the parser's. */
export function parseStart(raw: unknown): string {
  if (!isRecord(raw)) return unknownShape('a start that is not an object')
  return text(raw.redirect) ?? unknownShape('a start without its address')
}

/** 5.2a: `{"stage", "from"}` or `{"next": "install", "redirect", "from"}`. */
export function parseVerify(raw: unknown): GitHubVerifyAnswer {
  if (!isRecord(raw)) return unknownShape('a verification that is not an object')
  const from = fromOf(raw.from)
  if (raw.next !== undefined) {
    if (raw.next !== 'install') return unknownShape('a next step this app does not know')
    return { kind: 'install', redirect: text(raw.redirect) ?? unknownShape('an install step without its address'), from }
  }
  const stage = oneOf([...STAGES, 'cancelled', 'none'] as const, raw.stage)
  if (!stage) return unknownShape('a stage this app does not know')
  return { kind: 'stage', stage, from }
}

/** 5.3. */
export function parseRequest(raw: unknown): GitHubRequestView {
  if (!isRecord(raw)) return unknownShape('a request that is not an object')
  const stage = oneOf(STAGES, raw.stage) ?? unknownShape('a request in a stage this app does not know')
  const expiresAt = text(raw.expires_at)
  if (!expiresAt || Number.isNaN(Date.parse(expiresAt))) return unknownShape('a request without its end')
  if (!Array.isArray(raw.accounts)) return unknownShape('a request without its accounts')
  const accounts = raw.accounts.map((a): GitHubAccount => {
    if (!isRecord(a)) return unknownShape('an account that is not an object')
    const installation = text(a.installation)
    const login = text(a.login)
    if (!installation || !login) return unknownShape('an account without its handle or name')
    return { installation, login, allRepositories: flag(a.all_repositories, 'an account without its repository choice') }
  })
  return { stage, from: fromOf(raw.from), expiresAt, accounts, cut: flag(raw.cut, 'a request without its cut mark'), appUrl: appPageOf(raw.app_url) }
}

/** 5.4. */
export function parseRepositories(raw: unknown): GitHubRepositoriesPage {
  if (!isRecord(raw) || !Array.isArray(raw.repositories)) return unknownShape('no list of repositories')
  const repositories = raw.repositories.map((r): GitHubRepository => {
    if (!isRecord(r)) return unknownShape('a repository that is not an object')
    const repository = text(r.repository)
    const name = text(r.name)
    if (!repository || !name) return unknownShape('a repository without its handle or name')
    return { repository, name, private: flag(r.private, 'a repository without its private mark'), archived: flag(r.archived, 'a repository without its archived mark') }
  })
  const withoutPush = countOf(raw.without_push, 'a count of read-only repositories that is not a number') ?? unknownShape('no count of read-only repositories')
  return { repositories, more: flag(raw.more, 'no next-page mark'), withoutPush, cut: flag(raw.cut, 'no cut mark') }
}

/** 5.5, and the `plan` of a 409 plan_changed. */
export function parsePlan(raw: unknown): GitHubPlan {
  if (!isRecord(raw)) return unknownShape('a plan that is not an object')
  const outcome = oneOf(OUTCOMES, raw.outcome) ?? unknownShape('a plan outcome this app does not know')
  const directories = Array.isArray(raw.directories) ? raw.directories : unknownShape('a plan without its folders')
  if (!directories.every((d) => typeof d === 'string' && d !== '')) return unknownShape('a folder that is not text')
  if (typeof raw.directory !== 'string') return unknownShape('a plan without its folder')
  let base: GitHubPlan['base'] = null
  if (raw.base !== undefined) {
    if (!isRecord(raw.base)) return unknownShape('a base that is not an object')
    const branch = text(raw.base.branch)
    const sha = text(raw.base.sha)
    if (!branch || !sha || !/^[0-9a-f]{40}$/.test(sha)) return unknownShape('a base without its branch or commit')
    base = { branch, sha }
  }
  let file: GitHubPlan['file'] = null
  if (raw.file !== undefined) {
    if (!isRecord(raw.file)) return unknownShape('a file that is not an object')
    const path = text(raw.file.path)
    if (!path || typeof raw.file.text !== 'string') return unknownShape('a file without its path or text')
    file = { path, text: raw.file.text }
  }
  const plan: GitHubPlan = {
    outcome,
    platform: text(raw.platform),
    version: text(raw.version),
    floor: text(raw.floor),
    directories: directories as string[],
    directory: raw.directory,
    base,
    file,
    path: text(raw.path),
    number: countOf(raw.number, 'a pull request number that is not a number'),
    url: text(raw.url),
  }
  // What each outcome must carry for its screen.
  if (outcome === 'ready' && (!plan.platform || !plan.file || !plan.base)) return unknownShape('a ready plan without its file')
  if (outcome === 'choose_directory' && plan.directories.length < 2) return unknownShape('a folder choice without its folders')
  if (outcome === 'too_old' && (!plan.platform || !plan.floor)) return unknownShape('a version below the floor without the floor')
  if (outcome === 'file_exists' && !plan.path) return unknownShape('a file in the way without its path')
  if (outcome === 'open_already' && !plan.number) return unknownShape('an open pull request without its number')
  return plan
}

/**
 * 5.6's answer and 5.7. `checked_at` is left out of 5.6's and of a site with no link; `branch`, `created_at` and
 * `app_url` are newer than the rest (pulse-backend#1562), so an answer without them reads as each being null: 5.6's
 * carries only the branch, and 5.7's all three.
 */
export function parseLink(raw: unknown): GitHubLink {
  if (!isRecord(raw)) return unknownShape('a link that is not an object')
  const state = oneOf(LINK_STATES, raw.state) ?? unknownShape('a link state this app does not know')
  const number = countOf(raw.number, 'a pull request number that is not a number')
  if (state !== 'none' && !number) return unknownShape('a link without its pull request')
  const url = gitHubPullUrlOf(raw.url === null || raw.url === undefined ? null : text(raw.url) ?? unknownShape('an address that is not text'))
  const branch = raw.branch === null || raw.branch === undefined ? null : text(raw.branch) ?? unknownShape('a branch that is not text')
  const checkedAt = raw.checked_at === null || raw.checked_at === undefined ? null : text(raw.checked_at)
  if (checkedAt !== null && Number.isNaN(Date.parse(checkedAt))) return unknownShape('a check time that is not a date')
  const createdAt = timeOf(raw.created_at, 'an opening time that is not a date')
  const none = state === 'none'
  return {
    state,
    number: none ? null : number,
    url,
    branch: none ? null : branch,
    checkedAt,
    createdAt: none ? null : createdAt,
    appUrl: appPageOf(raw.app_url),
  }
}

/**
 * 5.8: `{"state": "none", "manage_url": "https://github.com/apps/<slug>" | null}`. The link has ended by the time this
 * answer arrives, so an address that is not the App's page on GitHub becomes null rather than failing the answer (F4).
 */
export function parseDisconnect(raw: unknown): { manageUrl: string | null } {
  if (!isRecord(raw) || raw.state !== 'none') return unknownShape('a disconnect that did not end the link')
  return { manageUrl: isAppPage(raw.manage_url) ? raw.manage_url : null }
}

// ------------------------------------------------------------------ failures

/**
 * What a refused or failed call means for the screen, from the server's status and code (design 5 and 9; the codes of
 * github_connect.go). A 404 with no code from a route behind the kill switch is the router's own 404, which is what the
 * switch answers there (5.9), so it reads as paused.
 */
export type GitHubFailure =
  | { kind: 'expired' }
  | { kind: 'paused' }
  | { kind: 'no_permission' }
  | { kind: 'no_access' }
  | { kind: 'github_failed' }
  | { kind: 'unavailable' }
  | { kind: 'limited' }
  | { kind: 'blocked' }
  | { kind: 'path_taken' }
  | { kind: 'branch_taken' }
  | { kind: 'open_in_progress' }
  | { kind: 'pull_request_exists' }
  | { kind: 'branch_left'; branch: string }
  | { kind: 'plan_changed'; plan: GitHubPlan }

export function gitHubFailure(err: unknown): GitHubFailure {
  if (!(err instanceof ApiError)) return { kind: 'unavailable' }
  const code = typeof err.data?.error === 'string' ? err.data.error : ''
  switch (err.status) {
    case 404:
      if (code === 'request_expired') return { kind: 'expired' }
      if (code === '') return { kind: 'paused' }
      return { kind: 'unavailable' }
    case 403:
      if (code === 'no_permission') return { kind: 'no_permission' }
      if (code === 'no_repository_access') return { kind: 'no_access' }
      // not_available: the beta is off on the server for this person. The screen cannot offer anything else.
      if (code === 'not_available') return { kind: 'paused' }
      return { kind: 'unavailable' }
    case 409:
      if (code === 'plan_changed') {
        try {
          return { kind: 'plan_changed', plan: parsePlan(err.data?.plan) }
        } catch {
          return { kind: 'unavailable' }
        }
      }
      if (code === 'blocked' || code === 'path_taken' || code === 'branch_taken' || code === 'open_in_progress' || code === 'pull_request_exists') {
        return { kind: code }
      }
      return { kind: 'unavailable' }
    case 429:
      return { kind: 'limited' }
    case 502: {
      // branch_left (final review F7): another commit landed on the branch Pulse had just made, so Pulse left the
      // branch and opened nothing. The answer names the branch; a name Pulse does not make is an answer this app
      // does not know.
      if (code !== 'branch_left') return { kind: 'github_failed' }
      const branch = err.data?.branch
      return typeof branch === 'string' && PULSE_BRANCH.test(branch) ? { kind: 'branch_left', branch } : { kind: 'unavailable' }
    }
    case 503:
      return code === 'paused' ? { kind: 'paused' } : { kind: 'unavailable' }
    default:
      return { kind: 'unavailable' }
  }
}

// ------------------------------------------------------------------ the calls

const site = (siteId: string) => `/sites/${encodeURIComponent(siteId)}/github`
const request = (siteId: string, rid: string) => `${site(siteId)}/requests/${encodeURIComponent(rid)}`

/** 5.1: parks a request and answers GitHub's authorise address. */
export async function startGitHub(siteId: string, from: GitHubFrom): Promise<string> {
  return parseStart(await apiRequest<unknown>(`${site(siteId)}/start`, { method: 'POST', body: JSON.stringify({ from }) }))
}

/** What the callback passed in the address's fragment, as the verification takes it: each value optional. */
export interface GitHubReturnValues {
  code?: string
  installation_id?: string
  setup_action?: string
  error?: string
}

/** 5.2a: the code is swapped here, in the person's own session, and nowhere else (S1). */
export async function verifyGitHub(siteId: string, rid: string, values: GitHubReturnValues): Promise<GitHubVerifyAnswer> {
  const body: GitHubReturnValues = {}
  for (const k of ['code', 'installation_id', 'setup_action', 'error'] as const) if (values[k]) body[k] = values[k]
  return parseVerify(await apiRequest<unknown>(`${request(siteId, rid)}/verify`, { method: 'POST', body: JSON.stringify(body) }))
}

/** 5.3, always the server's answer of now. */
export async function readGitHubRequest(siteId: string, rid: string): Promise<GitHubRequestView> {
  return parseRequest(await apiRequest<unknown>(request(siteId, rid), { cache: 'no-store' }))
}

/** 5.4: one page (1 to 20) of an account's repositories. */
export async function listGitHubRepositories(siteId: string, rid: string, installation: string, page: number): Promise<GitHubRepositoriesPage> {
  const q = new URLSearchParams({ installation, page: String(page) })
  return parseRepositories(await apiRequest<unknown>(`${request(siteId, rid)}/repositories?${q}`, { cache: 'no-store' }))
}

/** 5.5: what a pull request would add, read from the repository. Writes nothing. */
export async function planGitHub(siteId: string, rid: string, choice: { installation: string; repository: string; directory?: string }): Promise<GitHubPlan> {
  const body = { installation: choice.installation, repository: choice.repository, ...(choice.directory ? { directory: choice.directory } : {}) }
  return parsePlan(await apiRequest<unknown>(`${request(siteId, rid)}/plan`, { method: 'POST', body: JSON.stringify(body) }))
}

/**
 * 5.6: opens the pull request for what the preview showed (`expect`). The title, the body, the branch and the file are
 * the server's own: nothing of them is sent (S11). The answer names the branch the call created.
 */
export async function openGitHubPullRequest(
  siteId: string,
  rid: string,
  choice: { installation: string; repository: string; directory: string },
  expect: { platform: string; path: string; baseSha: string },
): Promise<GitHubLink> {
  const body = {
    installation: choice.installation,
    repository: choice.repository,
    directory: choice.directory,
    expect: { platform: expect.platform, path: expect.path, base_sha: expect.baseSha },
  }
  return parseLink(await apiRequest<unknown>(`${request(siteId, rid)}/open`, { method: 'POST', body: JSON.stringify(body) }))
}

/** 5.7, always the server's answer of now (it asks GitHub at most once a minute per site). */
export async function readGitHubLink(siteId: string): Promise<GitHubLink> {
  return parseLink(await apiRequest<unknown>(site(siteId), { cache: 'no-store' }))
}

/** 5.8: Pulse's rows for the site go at once; GitHub is not called (pass the Undo window's `keepalive` through). */
export async function disconnectGitHub(siteId: string, send: SendOptions = {}): Promise<{ manageUrl: string | null }> {
  return parseDisconnect(await apiRequest<unknown>(site(siteId), { method: 'DELETE', keepalive: send.keepalive }))
}
