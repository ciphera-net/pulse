// The GitHub App connection's calls and the parsers of every answer (pulse-backend internal/api/github_connect.go,
// github_connect_verify.go and github_connect_routes.go, as built on main at 59c0bfa9). The answers below are the
// server's own JSON shapes; each parser is given a shape it does not know too, and must refuse it rather than draw
// from fields that are not there (S20). apiRequest is a stand-in: nothing here reaches a network.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiRequest = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  default: apiRequest,
}))

import { ApiError } from '@/lib/api/client'
import {
  disconnectGitHub,
  gitHubFailure,
  listGitHubRepositories,
  openGitHubPullRequest,
  parseLink,
  parsePlan,
  parseRepositories,
  parseRequest,
  parseVerify,
  planGitHub,
  readGitHubLink,
  readGitHubRequest,
  startGitHub,
  verifyGitHub,
} from '../github-connect'

const SITE = '0a000000-0000-4000-8000-000000000001'
const RID = 'abcdefghijklmnopqrstuvwxyz'
const HANDLE = 'a'.repeat(64)
const SHA = 'f'.repeat(40)

beforeEach(() => apiRequest.mockReset())

const ready = (over: Record<string, unknown> = {}) => ({
  outcome: 'ready',
  platform: 'nextjs',
  version: '16.0.3',
  directories: [],
  directory: '',
  base: { branch: 'main', sha: SHA },
  file: { path: 'src/instrumentation-client.js', text: '// This file adds Pulse to example.com.\n' },
  pull_request: { title: 'Add Pulse Analytics', body: 'This pull request adds one file' },
  ...over,
})

describe('the calls', () => {
  it('start parks a request for the page it is started on, and answers the address', async () => {
    apiRequest.mockResolvedValueOnce({ redirect: 'https://github.com/login/oauth/authorize?state=x' })
    await expect(startGitHub(SITE, 'settings')).resolves.toBe('https://github.com/login/oauth/authorize?state=x')
    expect(apiRequest).toHaveBeenCalledWith(`/sites/${SITE}/github/start`, { method: 'POST', body: JSON.stringify({ from: 'settings' }) })
  })

  it('verify sends only the values that came back, in the person\'s own session', async () => {
    apiRequest.mockResolvedValueOnce({ stage: 'verified', from: 'setup' })
    await verifyGitHub(SITE, RID, { code: 'c0de', installation_id: '42', setup_action: undefined, error: undefined })
    expect(apiRequest).toHaveBeenCalledWith(`/sites/${SITE}/github/requests/${RID}/verify`, {
      method: 'POST',
      body: JSON.stringify({ code: 'c0de', installation_id: '42' }),
    })
  })

  it('reads the request, the repositories and the link afresh, past the two-second answer cache', async () => {
    apiRequest.mockResolvedValueOnce({ stage: 'sent', from: 'setup', expires_at: '2026-12-13T22:00:00Z', accounts: [], cut: false })
    await readGitHubRequest(SITE, RID)
    expect(apiRequest).toHaveBeenLastCalledWith(`/sites/${SITE}/github/requests/${RID}`, { cache: 'no-store' })
    apiRequest.mockResolvedValueOnce({ repositories: [], more: false, without_push: 0, cut: false })
    await listGitHubRepositories(SITE, RID, HANDLE, 3)
    expect(apiRequest).toHaveBeenLastCalledWith(`/sites/${SITE}/github/requests/${RID}/repositories?installation=${HANDLE}&page=3`, { cache: 'no-store' })
    apiRequest.mockResolvedValueOnce({ state: 'none', number: null, url: null, checked_at: null })
    await readGitHubLink(SITE)
    expect(apiRequest).toHaveBeenLastCalledWith(`/sites/${SITE}/github`, { cache: 'no-store' })
  })

  it('plan sends the handles and a folder only when one is chosen', async () => {
    apiRequest.mockResolvedValue(ready())
    await planGitHub(SITE, RID, { installation: HANDLE, repository: HANDLE })
    expect(JSON.parse(apiRequest.mock.calls[0][1].body)).toEqual({ installation: HANDLE, repository: HANDLE })
    await planGitHub(SITE, RID, { installation: HANDLE, repository: HANDLE, directory: 'apps/web' })
    expect(JSON.parse(apiRequest.mock.calls[1][1].body)).toEqual({ installation: HANDLE, repository: HANDLE, directory: 'apps/web' })
  })

  it('open sends what the preview showed, and never a title, a body, a branch or the file (S11)', async () => {
    // The answer names the branch the call created (pulse-backend#1562): here the first name was taken.
    apiRequest.mockResolvedValueOnce({ state: 'open', number: 12, url: 'https://github.com/o/r/pull/12', branch: 'pulse/add-analytics-2' })
    const link = await openGitHubPullRequest(SITE, RID, { installation: HANDLE, repository: HANDLE, directory: '' }, { platform: 'nextjs', path: 'instrumentation-client.js', baseSha: SHA })
    expect(link).toEqual({ state: 'open', number: 12, url: 'https://github.com/o/r/pull/12', branch: 'pulse/add-analytics-2', checkedAt: null, createdAt: null, appUrl: null })
    const [path, init] = apiRequest.mock.calls[0]
    expect(path).toBe(`/sites/${SITE}/github/requests/${RID}/open`)
    const body = JSON.parse(init.body)
    expect(body).toEqual({ installation: HANDLE, repository: HANDLE, directory: '', expect: { platform: 'nextjs', path: 'instrumentation-client.js', base_sha: SHA } })
    expect(JSON.stringify(body)).not.toMatch(/title|body|branch|text/)
  })

  it('disconnect passes the Undo window\'s keepalive through, and reads the App\'s page from the answer', async () => {
    apiRequest.mockResolvedValueOnce({ state: 'none', manage_url: 'https://github.com/apps/pulse-analytics-app' })
    await expect(disconnectGitHub(SITE, { keepalive: true })).resolves.toEqual({ manageUrl: 'https://github.com/apps/pulse-analytics-app' })
    expect(apiRequest).toHaveBeenCalledWith(`/sites/${SITE}/github`, { method: 'DELETE', keepalive: true })
  })

  it('disconnect reads an address that is not the App\'s page on GitHub as none, and still ends the link (F4)', async () => {
    for (const manage of ['https://example.com/apps/pulse-analytics-app', 'https://github.com/settings/apps', 'javascript:alert(1)', 'https://github.com/apps/', 7]) {
      apiRequest.mockResolvedValueOnce({ state: 'none', manage_url: manage })
      await expect(disconnectGitHub(SITE)).resolves.toEqual({ manageUrl: null })
    }
  })
})

describe('parseVerify', () => {
  it('reads a stage with where the request was started', () => {
    expect(parseVerify({ stage: 'verified', from: 'settings' })).toEqual({ kind: 'stage', stage: 'verified', from: 'settings' })
    expect(parseVerify({ stage: 'cancelled', from: 'setup' })).toEqual({ kind: 'stage', stage: 'cancelled', from: 'setup' })
    // A verification that lost the race answers the stage it found (5.2a, S17).
    expect(parseVerify({ stage: 'verifying', from: 'setup' })).toEqual({ kind: 'stage', stage: 'verifying', from: 'setup' })
    // An older request has no `from`: no place at all.
    expect(parseVerify({ stage: 'asked', from: '' })).toEqual({ kind: 'stage', stage: 'asked', from: null })
  })

  it('reads the install page', () => {
    expect(parseVerify({ next: 'install', redirect: 'https://github.com/apps/x/installations/new?state=s', from: 'setup' })).toEqual({
      kind: 'install',
      redirect: 'https://github.com/apps/x/installations/new?state=s',
      from: 'setup',
    })
  })

  it('refuses what it does not know', () => {
    expect(() => parseVerify({ stage: 'done' })).toThrow()
    expect(() => parseVerify({ next: 'elsewhere', redirect: 'x' })).toThrow()
    expect(() => parseVerify({ next: 'install' })).toThrow()
    expect(() => parseVerify(null)).toThrow()
  })
})

describe('parseRequest', () => {
  it('reads the accounts, never an avatar', () => {
    const view = parseRequest({
      stage: 'verified',
      from: 'setup',
      expires_at: '2026-12-13T22:00:00Z',
      accounts: [{ installation: HANDLE, login: 'example-org', all_repositories: false, avatar_url: 'https://avatars.githubusercontent.com/u/1' }],
      cut: false,
    })
    expect(view.accounts).toEqual([{ installation: HANDLE, login: 'example-org', allRepositories: false }])
    expect(JSON.stringify(view)).not.toContain('avatar')
  })

  it('refuses a stage, an end or an account it does not know', () => {
    const base = { stage: 'verified', from: 'setup', expires_at: '2026-12-13T22:00:00Z', accounts: [], cut: false }
    expect(() => parseRequest({ ...base, stage: 'paid' })).toThrow()
    expect(() => parseRequest({ ...base, expires_at: 'soon' })).toThrow()
    expect(() => parseRequest({ ...base, accounts: [{ installation: HANDLE }] })).toThrow()
    expect(() => parseRequest({ ...base, cut: 'no' })).toThrow()
  })

  it('reads the App the server is configured with, in every stage, and none when it answers none or is older than the field', () => {
    const base = { stage: 'sent', from: 'settings', expires_at: '2026-12-13T22:00:00Z', accounts: [], cut: false }
    expect(parseRequest({ ...base, app_url: 'https://github.com/apps/pulse-analytics-test' }).appUrl).toBe('https://github.com/apps/pulse-analytics-test')
    expect(parseRequest({ ...base, stage: 'verified', app_url: 'https://github.com/apps/pulse-analytics-app' }).appUrl).toBe('https://github.com/apps/pulse-analytics-app')
    expect(parseRequest({ ...base, app_url: null }).appUrl).toBeNull()
    expect(parseRequest(base)).toEqual({ stage: 'sent', from: 'settings', expiresAt: '2026-12-13T22:00:00Z', accounts: [], cut: false, appUrl: null })
  })

  it.each([
    'https://attacker.test/apps/pulse-analytics-app',
    'http://github.com/apps/pulse-analytics-app',
    'https://github.com/apps/',
    'https://github.com/apps/Pulse_Analytics',
    'https://github.com/apps/pulse-analytics-app/installations/new',
    'https://github.com/apps/-pulse',
    'javascript:alert(1)//https://github.com/apps/x',
    `https://github.com/apps/${'a'.repeat(65)}`,
    '',
    42,
  ])('refuses an App address that is not an App page on github.com: %s', (appUrl) => {
    const base = { stage: 'verified', from: 'setup', expires_at: '2026-12-13T22:00:00Z', accounts: [], cut: false }
    expect(() => parseRequest({ ...base, app_url: appUrl })).toThrow()
    expect(() => parseLink({ state: 'none', number: null, url: null, checked_at: null, app_url: appUrl })).toThrow()
  })
})

describe('parseRepositories', () => {
  it('reads each repository and the count of those the person can only read', () => {
    expect(
      parseRepositories({ repositories: [{ repository: HANDLE, name: 'o/r', private: true, archived: false }], more: true, without_push: 2, cut: false }),
    ).toEqual({ repositories: [{ repository: HANDLE, name: 'o/r', private: true, archived: false }], more: true, withoutPush: 2, cut: false })
  })

  it('refuses a page without its count, or a row without its name', () => {
    expect(() => parseRepositories({ repositories: [], more: false, cut: false })).toThrow()
    expect(() => parseRepositories({ repositories: [{ repository: HANDLE, private: true, archived: false }], more: false, without_push: 0, cut: false })).toThrow()
    expect(() => parseRepositories({ repositories: [], more: false, without_push: -1, cut: false })).toThrow()
  })
})

describe('parsePlan', () => {
  it('reads a ready plan, and leaves the pull request\'s words where they are (the server\'s own)', () => {
    const plan = parsePlan(ready())
    expect(plan).toMatchObject({ outcome: 'ready', platform: 'nextjs', version: '16.0.3', directory: '', base: { branch: 'main', sha: SHA } })
    expect(plan.file).toEqual({ path: 'src/instrumentation-client.js', text: '// This file adds Pulse to example.com.\n' })
    expect(plan).not.toHaveProperty('pull_request')
  })

  it('reads every outcome the server answers, each with what its screen needs', () => {
    expect(parsePlan({ outcome: 'archived', directories: [], directory: '' }).outcome).toBe('archived')
    expect(parsePlan({ outcome: 'empty', directories: [], directory: '' }).outcome).toBe('empty')
    expect(parsePlan({ outcome: 'choose_directory', directories: ['apps/web', 'apps/docs'], directory: '', base: { branch: 'main', sha: SHA } }).directories).toEqual(['apps/web', 'apps/docs'])
    expect(parsePlan({ outcome: 'unsupported', directories: [], directory: '', base: { branch: 'main', sha: SHA } }).outcome).toBe('unsupported')
    expect(parsePlan({ outcome: 'too_old', platform: 'nextjs', version: '14.2.5', floor: '15.3', directories: [], directory: '', base: { branch: 'main', sha: SHA } })).toMatchObject({ version: '14.2.5', floor: '15.3' })
    expect(parsePlan({ outcome: 'file_exists', platform: 'nextjs', directories: [], directory: '', path: 'src/instrumentation-client.ts', base: { branch: 'main', sha: SHA } }).path).toBe('src/instrumentation-client.ts')
    expect(parsePlan({ outcome: 'open_already', platform: 'nextjs', directories: [], directory: '', number: 12, url: 'https://github.com/o/r/pull/12' })).toMatchObject({ number: 12, url: 'https://github.com/o/r/pull/12' })
    // An unread version is null, never an empty string the title would print.
    expect(parsePlan(ready({ version: undefined })).version).toBeNull()
  })

  it('refuses an outcome without what its screen needs, or a base that is not a commit', () => {
    expect(() => parsePlan(ready({ file: undefined }))).toThrow()
    expect(() => parsePlan({ outcome: 'choose_directory', directories: ['apps/web'], directory: '' })).toThrow()
    expect(() => parsePlan({ outcome: 'file_exists', directories: [], directory: '' })).toThrow()
    expect(() => parsePlan({ outcome: 'too_old', platform: 'nextjs', directories: [], directory: '' })).toThrow()
    expect(() => parsePlan(ready({ base: { branch: 'main', sha: 'abc' } }))).toThrow()
    expect(() => parsePlan(ready({ outcome: 'merge' }))).toThrow()
    expect(() => parsePlan(ready({ directories: [1] }))).toThrow()
  })
})

describe('parseLink', () => {
  const APP = 'https://github.com/apps/pulse-analytics-test'

  it('keeps only GitHub\'s own address of a pull request; any other text reads as none (F4)', () => {
    const at = (url: unknown) => parseLink({ state: 'open', number: 7, url, checked_at: null }).url
    expect(at('https://github.com/ciphera-net/site/pull/7')).toBe('https://github.com/ciphera-net/site/pull/7')
    for (const url of [
      'https://example.com/ciphera-net/site/pull/7',
      'https://github.com.example.com/ciphera-net/site/pull/7',
      'http://github.com/ciphera-net/site/pull/7',
      'https://github.com/ciphera-net/site/pull/7/files',
      'https://github.com/ciphera-net/site/issues/7',
      'javascript:alert(1)//https://github.com/o/r/pull/7',
    ]) {
      expect(at(url)).toBeNull()
    }
    expect(() => at(7)).toThrow()
  })

  it('reads every state 5.7 answers, and a site with none, from answers older than the branch, date and App fields', () => {
    // As the server wrote them before pulse-backend#1562: each new field reads as null, nothing is refused.
    expect(parseLink({ state: 'none', number: null, url: null, checked_at: null })).toEqual({
      state: 'none',
      number: null,
      url: null,
      branch: null,
      checkedAt: null,
      createdAt: null,
      appUrl: null,
    })
    for (const state of ['open', 'merged', 'closed', 'gone', 'repository_gone']) {
      expect(parseLink({ state, number: 7, url: null, checked_at: '2026-12-13T21:00:00Z' })).toEqual({
        state,
        number: 7,
        url: null,
        branch: null,
        checkedAt: '2026-12-13T21:00:00Z',
        createdAt: null,
        appUrl: null,
      })
    }
  })

  it('reads 5.7 live: the branch GitHub gave, the day Pulse opened it and the App', () => {
    expect(
      parseLink({
        state: 'open',
        number: 7,
        url: 'https://github.com/o/r/pull/7',
        branch: 'pulse/add-analytics-3',
        checked_at: '2026-12-13T21:00:00Z',
        created_at: '2026-12-12T09:41:00.123456Z',
        app_url: APP,
      }),
    ).toEqual({
      state: 'open',
      number: 7,
      url: 'https://github.com/o/r/pull/7',
      branch: 'pulse/add-analytics-3',
      checkedAt: '2026-12-13T21:00:00Z',
      createdAt: '2026-12-12T09:41:00.123456Z',
      appUrl: APP,
    })
  })

  it('reads 5.7 inside its minute, a stored state: no address and no branch, the date and the App all the same', () => {
    expect(
      parseLink({ state: 'merged', number: 7, url: null, branch: null, checked_at: '2026-12-13T21:00:00Z', created_at: '2026-12-12T09:41:00Z', app_url: APP }),
    ).toMatchObject({ url: null, branch: null, createdAt: '2026-12-12T09:41:00Z', appUrl: APP })
  })

  it('reads a site with none as having no branch and no date, and the App the server holds', () => {
    expect(parseLink({ state: 'none', number: null, url: null, branch: null, checked_at: null, created_at: null, app_url: APP })).toEqual({
      state: 'none',
      number: null,
      url: null,
      branch: null,
      checkedAt: null,
      createdAt: null,
      appUrl: APP,
    })
    expect(parseLink({ state: 'none', number: null, url: null, branch: null, checked_at: null, created_at: null, app_url: null }).appUrl).toBeNull()
  })

  it('refuses a state it does not know, and a link without its pull request', () => {
    expect(() => parseLink({ state: 'draft', number: 1, url: null })).toThrow()
    expect(() => parseLink({ state: 'open', number: null, url: null })).toThrow()
    expect(() => parseLink({ state: 'open', number: 1, url: 7 })).toThrow()
  })

  it('refuses a branch that is not text and an opening time that is not a date', () => {
    expect(() => parseLink({ state: 'open', number: 1, url: null, branch: 7 })).toThrow()
    expect(() => parseLink({ state: 'open', number: 1, url: null, branch: '' })).toThrow()
    expect(() => parseLink({ state: 'open', number: 1, url: null, created_at: 'yesterday' })).toThrow()
    expect(() => parseLink({ state: 'open', number: 1, url: null, created_at: 1765532460 })).toThrow()
  })
})

describe('gitHubFailure', () => {
  const failure = (status: number, data?: Record<string, unknown>) => gitHubFailure(new ApiError('x', status, data))

  it('reads each refusal by its status and its code', () => {
    expect(failure(404, { error: 'request_expired' })).toEqual({ kind: 'expired' })
    expect(failure(403, { error: 'no_permission' })).toEqual({ kind: 'no_permission' })
    expect(failure(403, { error: 'no_repository_access' })).toEqual({ kind: 'no_access' })
    expect(failure(503, { error: 'paused' })).toEqual({ kind: 'paused' })
    expect(failure(503, { error: 'unavailable', message: 'Pulse could not answer just now. Try again in a moment.' })).toEqual({ kind: 'unavailable' })
    expect(failure(502, { error: 'github_failed' })).toEqual({ kind: 'github_failed' })
    expect(failure(429, { error: 'rate_limited' })).toEqual({ kind: 'limited' })
    for (const code of ['blocked', 'path_taken', 'branch_taken', 'open_in_progress', 'pull_request_exists']) expect(failure(409, { error: code })).toEqual({ kind: code })
  })

  it('reads a branch Pulse left (502 branch_left) with its name, and a name Pulse does not make as Pulse not answering', () => {
    expect(failure(502, { error: 'branch_left', branch: 'pulse/add-analytics' })).toEqual({ kind: 'branch_left', branch: 'pulse/add-analytics' })
    expect(failure(502, { error: 'branch_left', branch: 'pulse/add-analytics-5' })).toEqual({ kind: 'branch_left', branch: 'pulse/add-analytics-5' })
    for (const branch of ['main', 'pulse/add-analytics-6', '<b>x</b>', 7, undefined]) expect(failure(502, { error: 'branch_left', branch })).toEqual({ kind: 'unavailable' })
    expect(failure(502, {})).toEqual({ kind: 'github_failed' })
  })

  it('reads the router\'s own 404, which a gated route answers while the switch is engaged, as paused (5.9)', () => {
    expect(failure(404, {})).toEqual({ kind: 'paused' })
  })

  it('carries the fresh plan of a plan that changed', () => {
    const f = failure(409, { error: 'plan_changed', plan: ready({ version: '16.1.0' }) })
    expect(f.kind).toBe('plan_changed')
    if (f.kind === 'plan_changed') expect(f.plan.version).toBe('16.1.0')
    expect(failure(409, { error: 'plan_changed', plan: { outcome: 'nope' } })).toEqual({ kind: 'unavailable' })
  })

  it('reads anything else, a network failure included, as Pulse not answering', () => {
    expect(failure(0)).toEqual({ kind: 'unavailable' })
    expect(failure(400, { error: 'invalid_request' })).toEqual({ kind: 'unavailable' })
    expect(gitHubFailure(new Error('boom'))).toEqual({ kind: 'unavailable' })
  })
})
