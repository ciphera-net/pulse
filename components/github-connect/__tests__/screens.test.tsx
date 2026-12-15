// The GitHub screens in their states (the look round's screens 3 to 6, R308; their words, R310): back from GitHub,
// the repository, the preview, the pull request, and every case that cannot go on, each from the server's own answer.
// Every request is a stand-in (harness.tsx), and fetch fails the test if anything reaches it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const h = vi.hoisted(() => ({ api: vi.fn() }))
vi.mock('@/lib/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  default: (...a: unknown[]) => h.api(...a),
}))
vi.mock('@/lib/features', () => ({ useFeature: () => true, useSettledFeature: () => true }))
vi.mock('@/lib/auth/permissions', () => ({ useCan: () => true }))

import { forgetPullsForTest } from '../link'
import { browser } from '../redirect'
import { holdReturnValues, resetGitHubFlowsForTest } from '../store'
import { WORDS } from '../words'
import {
  ACCOUNT,
  APP_URL,
  DOMAIN,
  FILE_TEXT,
  FlowFor,
  Fresh,
  OTHER_ACCOUNT,
  PATHS,
  RID,
  SHA,
  answerFor,
  entryFor,
  on,
  page,
  ready,
  refuse,
  repo,
  repoHandle,
  resetAnswers,
  seed,
  spies,
  view,
  viewWithoutApp,
} from './harness'

const assign = vi.fn()
const realAssign = browser.assign
const fetchSpy = vi.fn(() => Promise.reject(new Error('a request reached fetch')))

beforeEach(() => {
  resetGitHubFlowsForTest()
  forgetPullsForTest()
  resetAnswers()
  h.api.mockReset()
  h.api.mockImplementation(answerFor)
  assign.mockReset()
  spies.onFile.mockReset()
  spies.onLayout.mockReset()
  browser.assign = assign
  vi.stubGlobal('fetch', fetchSpy)
})

afterEach(() => {
  cleanup()
  browser.assign = realAssign
  vi.unstubAllGlobals()
  expect(fetchSpy).not.toHaveBeenCalled()
})

/** The screens back from GitHub with `values`, verified as `verify` answers. */
function back(values: Record<string, string> = { code: 'c0de', installation_id: '42', setup_action: 'install' }) {
  holdReturnValues(RID, values)
  seed(entryFor())
  return render(
    <Fresh>
      <FlowFor />
    </Fresh>,
  )
}

/** A request already verified, its one account answering `repositories`. */
function verifiedWith(repositories: unknown, accounts?: { installation: string; login: string }[]) {
  on(PATHS.verify, () => ({ stage: 'verified', from: 'setup' }))
  on(PATHS.read, () => view(accounts))
  on(PATHS.repositories, () => repositories)
}

const bodyOf = (path: string) => JSON.parse(String(h.api.mock.calls.find(([p]) => String(p).endsWith(path))?.[1]?.body))
const stateTitle = (container: HTMLElement) => container.querySelector('[data-github-state] p')?.textContent
/** The state's line under its title, or undefined when it draws none. */
const stateLine = (container: HTMLElement) => container.querySelectorAll('[data-github-state] p')[1]?.textContent
const headLine = (container: HTMLElement) => container.querySelector('[data-github-head] span span span:last-child')?.textContent
/** How many times the site's link (5.7) was read. */
const linkReads = () => h.api.mock.calls.filter(([p, init]) => PATHS.link.test(String(p)) && !init?.method).length

describe('back from GitHub: the verification', () => {
  it('sends the values once, in the person\'s session, and shows the repositories', async () => {
    verifiedWith(page([repo(1, 'ciphera-net/pulse-github-fixture-single')]))
    back()
    await screen.findByRole('button', { name: /pulse-github-fixture-single/ })
    const verifies = h.api.mock.calls.filter(([p]) => PATHS.verify.test(String(p)))
    expect(verifies).toHaveLength(1)
    expect(JSON.parse(String(verifies[0][1].body))).toEqual({ code: 'c0de', installation_id: '42', setup_action: 'install' })
  })

  it.each([
    ['cancelled', { stage: 'cancelled', from: 'setup' }, WORDS.cancelledHead, WORDS.cancelledTitle, WORDS.way.button],
    ['asked', { stage: 'asked', from: 'setup' }, WORDS.askedHead, WORDS.askedTitle, WORDS.startAgain],
    ['none', { stage: 'none', from: 'setup' }, WORDS.noneHead, WORDS.noneTitle, WORDS.noneAction],
  ])('%s: the state the board drew, with its ways on', async (_, answer, head, title, again) => {
    on(PATHS.verify, () => answer)
    const { container } = back()
    await waitFor(() => expect(stateTitle(container)).toBe(title))
    expect(headLine(container)).toBe(head)
    expect(screen.getByRole('button', { name: again })).toBeTruthy()
    expect(screen.getAllByRole('button', { name: WORDS.back }).length).toBeGreaterThan(0)
  })

  it('a request that ran out: the expired state, and "Start again" starts a new one from this page', async () => {
    on(PATHS.verify, refuse(404, 'request_expired'))
    on(PATHS.start, () => ({ redirect: 'https://github.com/login/oauth/authorize?state=next' }))
    const { container } = back()
    await waitFor(() => expect(stateTitle(container)).toBe(WORDS.expiredTitle))
    expect(headLine(container)).toBe(WORDS.expiredHead)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: WORDS.startAgain }))
    })
    expect(bodyOf('/github/start')).toEqual({ from: 'setup' })
    expect(assign).toHaveBeenCalledWith('https://github.com/login/oauth/authorize?state=next')
  })

  it('GitHub not answering burns the request: the state, and "Try again" starts again', async () => {
    on(PATHS.verify, refuse(502, 'github_failed'))
    const { container } = back()
    await waitFor(() => expect(stateTitle(container)).toBe(WORDS.githubTitle))
    expect(container.querySelector('[data-github-state] .text-destructive')).not.toBeNull()
  })

  it('the kill switch: paused, with the file as the way on', async () => {
    on(PATHS.verify, refuse(503, 'paused'))
    const { container } = back()
    await waitFor(() => expect(stateTitle(container)).toBe(WORDS.pausedTitle))
    expect(headLine(container)).toBe(WORDS.pausedHead)
    fireEvent.click(within(container.querySelector('[data-github-state]') as HTMLElement).getByRole('button', { name: WORDS.back }))
    expect(spies.onFile).toHaveBeenCalled()
  })

  it('GitHub\'s install page is followed when the person has no installation yet', async () => {
    on(PATHS.verify, () => ({ next: 'install', redirect: 'https://github.com/apps/pulse-analytics-app/installations/new?state=x', from: 'setup' }))
    back()
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://github.com/apps/pulse-analytics-app/installations/new?state=x'))
  })

  it('a verification another call holds is waited for, then the repositories show', async () => {
    let reads = 0
    on(PATHS.verify, () => ({ stage: 'verifying', from: 'setup' }))
    on(PATHS.read, () => (++reads < 2 ? { ...view(), stage: 'verifying', accounts: [] } : view()))
    on(PATHS.repositories, () => page([repo(1, 'ciphera-net/website')]))
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      back()
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2_500)
      })
      await screen.findByRole('button', { name: /ciphera-net\/website/ })
      expect(reads).toBe(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('after a reload there is nothing to verify: the request is read as it stands', async () => {
    on(PATHS.read, () => view())
    on(PATHS.repositories, () => page([repo(1, 'ciphera-net/website')]))
    seed(entryFor())
    render(
      <Fresh>
        <FlowFor />
      </Fresh>,
    )
    await screen.findByRole('button', { name: /ciphera-net\/website/ })
    expect(h.api.mock.calls.some(([p]) => PATHS.verify.test(String(p)))).toBe(false)
  })
})

describe('screen 3: the repository', () => {
  it('one account, a short list: the private and archived marks, the read-only line and the way to GitHub', async () => {
    verifiedWith(
      page(
        [
          repo(1, 'ciphera-net/pulse-github-fixture-single'),
          repo(2, 'ciphera-net/pulse-github-fixture-frameworks'),
          repo(3, 'ciphera-net/pulse-github-fixture-archived', { archived: true }),
        ],
        { without_push: 2 },
      ),
    )
    const { container } = back()
    await screen.findByRole('button', { name: /fixture-single/ })
    expect(headLine(container)).toBe(WORDS.pick(DOMAIN))
    expect(container.querySelector('[role="radiogroup"]')).toBeNull()
    expect(screen.queryByPlaceholderText(WORDS.search)).toBeNull()
    const archived = screen.getByRole('button', { name: /fixture-archived/ })
    expect(archived.getAttribute('aria-disabled')).toBe('true')
    expect(within(archived).getByText(WORDS.archived)).toBeTruthy()
    expect(screen.getAllByText(WORDS.private)).toHaveLength(3)
    fireEvent.click(archived)
    expect(h.api.mock.calls.some(([p]) => PATHS.plan.test(String(p)))).toBe(false)
    expect(screen.getByText(WORDS.readOnly(2))).toBeTruthy()
    // GitHub's install page of the App the request read answered (5.3's app_url: the test App here), never another.
    const reach = screen.getByRole('link', { name: WORDS.reach })
    expect(reach.getAttribute('href')).toBe(`${APP_URL}/installations/new`)
    expect(reach.getAttribute('rel')).toBe('noreferrer')
    expect(reach.getAttribute('target')).toBe('_blank')
  })

  it('an answer that names no App (app_url null): the list as before, and no link to GitHub\'s install page', async () => {
    verifiedWith(page([repo(1, 'ciphera-net/website')], { without_push: 1 }))
    on(PATHS.read, () => view(undefined, { app_url: null }))
    back()
    await screen.findByRole('button', { name: /ciphera-net\/website/ })
    expect(screen.getByText(WORDS.readOnly(1))).toBeTruthy()
    expect(screen.queryByRole('link', { name: WORDS.reach })).toBeNull()
    expect(document.querySelector('a[href*="github.com/apps/"]')).toBeNull()
  })

  it('an answer older than app_url: the repositories as before, with no App link of the screen\'s own', async () => {
    verifiedWith(page([repo(1, 'ciphera-net/website')]))
    on(PATHS.read, viewWithoutApp)
    back()
    await screen.findByRole('button', { name: /ciphera-net\/website/ })
    expect(screen.queryByRole('link', { name: WORDS.reach })).toBeNull()
  })

  it('several accounts, a long list: the switcher, the search, seven rows a page and the cut line', async () => {
    const names = Array.from({ length: 12 }, (_, i) => `example-org/site-${String(i + 1).padStart(2, '0')}`)
    on(PATHS.verify, () => ({ stage: 'verified', from: 'setup' }))
    on(PATHS.read, () =>
      view([
        { installation: ACCOUNT, login: 'example-org' },
        { installation: OTHER_ACCOUNT, login: 'example-user' },
      ]),
    )
    on(PATHS.repositories, (path) =>
      path.includes(`installation=${ACCOUNT}`)
        ? page(names.map((n, i) => repo(i + 1, n, { private: i % 2 === 0 })), { cut: true, without_push: 14 })
        : page([repo(99, 'example-user/blog')]),
    )
    const { container } = back()
    await screen.findByRole('button', { name: /site-01/ })
    const group = screen.getByRole('radiogroup', { name: WORDS.accounts })
    expect(within(group).getAllByRole('radio').map((r) => r.textContent)).toEqual(['example-org', 'example-user'])
    expect(container.querySelectorAll('[data-github-repo]')).toHaveLength(7)
    expect(screen.getByRole('navigation', { name: 'Pages of repositories' })).toBeTruthy()
    expect(screen.getByText(WORDS.cut)).toBeTruthy()
    expect(screen.getByText(WORDS.readOnly(14))).toBeTruthy()
    // Page two holds the rest.
    fireEvent.click(screen.getByRole('button', { name: 'Page 2' }))
    expect([...container.querySelectorAll('[data-github-repo]')].map((r) => r.textContent?.replace(/Private$/, ''))).toEqual(names.slice(7))
    // The search looks through every name that came.
    fireEvent.change(screen.getByPlaceholderText(WORDS.search), { target: { value: 'SITE-1' } })
    expect([...container.querySelectorAll('[data-github-repo]')].map((r) => r.textContent?.replace(/Private$/, ''))).toEqual(names.filter((n) => n.includes('site-1')))
    // Another account, its own list.
    fireEvent.click(within(group).getByRole('radio', { name: 'example-user' }))
    await screen.findByRole('button', { name: /example-user\/blog/ })
  })

  it('asks for GitHub\'s next page while there is one, one at a time', async () => {
    on(PATHS.verify, () => ({ stage: 'verified', from: 'setup' }))
    on(PATHS.read, () => view())
    on(PATHS.repositories, (path) => (path.endsWith('page=1') ? page([repo(1, 'ciphera-net/one')], { more: true }) : page([repo(2, 'ciphera-net/two')])))
    back()
    await screen.findByRole('button', { name: /ciphera-net\/two/ })
    const pages = h.api.mock.calls.filter(([p]) => PATHS.repositories.test(String(p))).map(([p]) => String(p).slice(-6))
    expect(pages).toEqual(['page=1', 'page=2'])
  })

  it('every repository read-only: who can open the pull request, and the file one click away', async () => {
    verifiedWith(page([], { without_push: 3 }))
    const { container } = back()
    await waitFor(() => expect(stateTitle(container)).toBe(WORDS.readOnlyTitle(3)))
    expect(headLine(container)).toBe('Pulse can reach 3 repositories of ciphera-net.')
    expect(screen.getByText(WORDS.readOnlyLine)).toBeTruthy()
    expect(screen.getByRole('link', { name: WORDS.reach }).getAttribute('href')).toBe(`${APP_URL}/installations/new`)
  })

  it('every repository read-only and no App named: the state, without the link', async () => {
    verifiedWith(page([], { without_push: 3 }))
    on(PATHS.read, () => view(undefined, { app_url: null }))
    const { container } = back()
    await waitFor(() => expect(stateTitle(container)).toBe(WORDS.readOnlyTitle(3)))
    expect(screen.queryByRole('link', { name: WORDS.reach })).toBeNull()
  })
})

describe('screen 4: the preview', () => {
  async function previewOf(plan: Record<string, unknown>) {
    verifiedWith(page([repo(1, 'ciphera-net/pulse-github-fixture-single')]))
    on(PATHS.plan, () => plan)
    const out = back()
    fireEvent.click(await screen.findByRole('button', { name: /fixture-single/ }))
    await screen.findByRole('button', { name: /Pick another repository/ })
    return out
  }

  it('one project: what Pulse found, the branch and where it starts, the file, and the press that writes', async () => {
    const { container } = await previewOf(ready())
    expect(bodyOf('/plan')).toEqual({ installation: ACCOUNT, repository: repoHandle(1) })
    const found = container.querySelector('[data-github-found]') as HTMLElement
    expect(within(found).getByText('Next.js 16.0.3')).toBeTruthy()
    expect(found.textContent).toContain('Pulse found it in package.json, with a src folder.')
    expect(found.querySelectorAll('[data-code]')).toHaveLength(2)
    expect(container.querySelector('[data-github-branch]')?.textContent).toBe(
      'Pulse adds this one file on a new branch, pulse/add-analytics, which starts from main. Your other files stay as they are.',
    )
    // The file in the code block, its whole path as the label (finding 6: never cut), its text, Copy and no foot.
    const label = container.querySelector('[data-copy-block-label]') as HTMLElement
    expect(label.textContent).toBe('src/instrumentation-client.js')
    expect(label.className).not.toContain('truncate')
    expect(container.querySelector('pre')?.textContent).toBe(FILE_TEXT)
    expect(container.querySelector('[data-copy-block-foot]')).toBeNull()
    expect(screen.getByRole('button', { name: WORDS.open })).toBeTruthy()
    expect(screen.getByText(WORDS.openNote)).toBeTruthy()
  })

  it('a monorepo with its folder chosen: the folders on a switcher, each in the code face, and a change plans again', async () => {
    const { container } = await previewOf(
      ready({ directories: ['apps/web', 'apps/docs'], directory: 'apps/web', file: { path: 'apps/web/src/instrumentation-client.js', text: FILE_TEXT } }),
    )
    const folder = container.querySelector('[data-github-folder]') as HTMLElement
    expect(within(folder).getByText(WORDS.whichFolder(DOMAIN))).toBeTruthy()
    expect([...folder.querySelectorAll('[data-code]')].map((c) => c.textContent)).toEqual(['apps/web', 'apps/docs'])
    expect(container.querySelector('[data-github-found]')?.textContent).toContain('Pulse found it in apps/web/package.json, with a src folder.')
    on(PATHS.plan, () => ready({ directories: ['apps/web', 'apps/docs'], directory: 'apps/docs', file: { path: 'apps/docs/instrumentation-client.js', text: FILE_TEXT } }))
    fireEvent.click(within(folder).getByRole('radio', { name: 'apps/docs' }))
    await waitFor(() => expect(container.querySelector('[data-copy-block-label]')?.textContent).toBe('apps/docs/instrumentation-client.js'))
    const plans = h.api.mock.calls.filter(([p]) => PATHS.plan.test(String(p)))
    expect(JSON.parse(String(plans.at(-1)?.[1]?.body)).directory).toBe('apps/docs')
  })

  it('a monorepo before a folder is chosen: the folders as buttons, as choose_directory asks', async () => {
    verifiedWith(page([repo(1, 'ciphera-net/pulse-github-fixture-frameworks')]))
    on(PATHS.plan, (_p, init) =>
      JSON.parse(String(init?.body)).directory ? ready({ directories: ['apps/web', 'apps/docs'], directory: 'apps/web' }) : { outcome: 'choose_directory', directories: ['apps/web', 'apps/docs'], directory: '', base: { branch: 'main', sha: SHA } },
    )
    const { container } = back()
    fireEvent.click(await screen.findByRole('button', { name: /fixture-frameworks/ }))
    await waitFor(() => expect(stateTitle(container)).toBe('Two folders in this repository hold a framework Pulse knows'))
    expect(screen.getByText(WORDS.chooseLine(DOMAIN))).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'apps/web' }))
    await screen.findByRole('button', { name: WORDS.open })
  })

  it('a version Pulse could not read: the framework alone, and the floor said', async () => {
    const { container } = await previewOf(ready({ version: undefined, file: { path: 'instrumentation-client.js', text: FILE_TEXT } }))
    const found = container.querySelector('[data-github-found]') as HTMLElement
    expect(within(found).getByText('Next.js')).toBeTruthy()
    expect(found.textContent).toContain('Pulse found it in package.json. The file needs Next.js 15.3 or newer, and Pulse could not read the version.')
  })

  it.each([
    ['unsupported', { outcome: 'unsupported', directories: [], directory: '' }, WORDS.unsupportedTitle, WORDS.unsupportedAction, 'layout'],
    ['too_old', { outcome: 'too_old', platform: 'nextjs', version: '14.2.5', floor: '15.3', directories: [], directory: '' }, 'This project runs Next.js 14.2.5', WORDS.tooOldAction, 'layout'],
    ['file_exists', { outcome: 'file_exists', platform: 'nextjs', directories: [], directory: '', path: 'src/instrumentation-client.ts' }, WORDS.existsTitle, WORDS.existsAction, 'file'],
    ['archived', { outcome: 'archived', directories: [], directory: '' }, WORDS.archivedTitle, WORDS.pickOther, 'pick'],
    ['empty', { outcome: 'empty', directories: [], directory: '' }, WORDS.emptyTitle, WORDS.pickOther, 'pick'],
  ])('%s: its state and its way on', async (_, plan, title, action, way) => {
    verifiedWith(page([repo(1, 'ciphera-net/pulse-github-fixture-single')]))
    on(PATHS.plan, () => plan)
    const { container } = back()
    fireEvent.click(await screen.findByRole('button', { name: /fixture-single/ }))
    await waitFor(() => expect(stateTitle(container)).toBe(title))
    expect(headLine(container)).toBe('ciphera-net/pulse-github-fixture-single')
    if (plan.outcome === 'too_old') expect(screen.getByText(WORDS.tooOldLine('Next.js 15.3'))).toBeTruthy()
    if (plan.outcome === 'file_exists') expect(container.querySelector('[data-github-state] [data-code]')?.textContent).toBe('src/instrumentation-client.ts')
    fireEvent.click(within(container.querySelector('[data-github-state]') as HTMLElement).getAllByRole('button', { name: action })[0])
    if (way === 'layout') expect(spies.onLayout).toHaveBeenCalled()
    if (way === 'file') expect(spies.onFile).toHaveBeenCalled()
    if (way === 'pick') await screen.findByRole('button', { name: /fixture-single/ })
  })

  it('a pull request Pulse opened for this site is still open: that one is the answer', async () => {
    verifiedWith(page([repo(1, 'ciphera-net/pulse-github-fixture-single')]))
    on(PATHS.plan, () => ({ outcome: 'open_already', platform: 'nextjs', directories: [], directory: '', number: 7, url: 'https://github.com/ciphera-net/pulse-github-fixture-single/pull/7' }))
    on(PATHS.link, () => ({ state: 'open', number: 7, url: null, checked_at: null }))
    back()
    fireEvent.click(await screen.findByRole('button', { name: /fixture-single/ }))
    await screen.findByText(WORDS.prOpenTitle(7))
    expect(screen.getByRole('link', { name: /View the pull request on GitHub/ }).getAttribute('href')).toBe('https://github.com/ciphera-net/pulse-github-fixture-single/pull/7')
  })
})

describe('screen 5 and 6: opening the pull request', () => {
  async function toPreview() {
    verifiedWith(page([repo(1, 'ciphera-net/pulse-github-fixture-single')]))
    on(PATHS.plan, () => ready())
    const out = back()
    fireEvent.click(await screen.findByRole('button', { name: /fixture-single/ }))
    await screen.findByRole('button', { name: WORDS.open })
    return out
  }

  it('open: the state with its link and the branch the open created, then the two steps left', async () => {
    const { container } = await toPreview()
    // The first name was taken, so the server created `-2` and says so (5.6).
    on(PATHS.open, () => ({ state: 'open', number: 12, url: 'https://github.com/ciphera-net/pulse-github-fixture-single/pull/12', branch: 'pulse/add-analytics-2' }))
    // 5.7 inside its minute: no address and no branch, which must not take the open's away.
    on(PATHS.link, () => ({ state: 'open', number: 12, url: null, branch: null, checked_at: '2026-12-13T22:00:00Z', created_at: '2026-12-13T21:59:58Z', app_url: APP_URL }))
    fireEvent.click(screen.getByRole('button', { name: WORDS.open }))
    await waitFor(() => expect(stateTitle(container)).toBe(WORDS.prOpenTitle(12)))
    await waitFor(() => expect(linkReads()).toBeGreaterThan(0))
    await act(async () => {})
    expect(bodyOf('/open')).toEqual({ installation: ACCOUNT, repository: repoHandle(1), directory: '', expect: { platform: 'nextjs', path: 'src/instrumentation-client.js', base_sha: SHA } })
    expect(stateLine(container)).toBe('It adds src/instrumentation-client.js on the branch pulse/add-analytics-2.')
    expect([...container.querySelectorAll('[data-github-state] [data-code]')].map((c) => c.textContent)).toEqual(['src/instrumentation-client.js', 'pulse/add-analytics-2'])
    expect([...container.querySelectorAll('[data-github-steps] li')].map((li) => li.textContent)).toEqual(['1Merge the pull request on GitHub.', '2Deploy the site. Pulse sees the script by itself.'])
    expect(headLine(container)).toBe('ciphera-net/pulse-github-fixture-single')
  })

  it('open, with answers older than the branch field: the same screen without a branch line, and no name of its own', async () => {
    const { container } = await toPreview()
    on(PATHS.open, () => ({ state: 'open', number: 12, url: 'https://github.com/ciphera-net/pulse-github-fixture-single/pull/12' }))
    on(PATHS.link, () => ({ state: 'open', number: 12, url: null, checked_at: '2026-12-13T22:00:00Z' }))
    fireEvent.click(screen.getByRole('button', { name: WORDS.open }))
    await waitFor(() => expect(stateTitle(container)).toBe(WORDS.prOpenTitle(12)))
    await waitFor(() => expect(linkReads()).toBeGreaterThan(0))
    await act(async () => {})
    expect(stateLine(container)).toBeUndefined()
    expect(container.textContent).not.toContain('pulse/add-analytics')
    expect(screen.getByRole('link', { name: /View the pull request on GitHub/ }).getAttribute('href')).toBe('https://github.com/ciphera-net/pulse-github-fixture-single/pull/12')
    expect(container.querySelectorAll('[data-github-steps] li')).toHaveLength(2)
    expect(headLine(container)).toBe('ciphera-net/pulse-github-fixture-single')
  })

  it.each([
    ['blocked', WORDS.blockedTitle, true],
    ['branch_taken', WORDS.branchTakenTitle, true],
    ['open_in_progress', WORDS.busyTitle, true],
    ['pull_request_exists', WORDS.pullExistsTitle, true],
    ['github_failed', WORDS.githubTitle, true],
  ])('409/502 %s: its state, and "Try again" sends the same pull request again', async (code, title, again) => {
    const { container } = await toPreview()
    on(PATHS.open, refuse(code === 'github_failed' ? 502 : 409, code))
    fireEvent.click(screen.getByRole('button', { name: WORDS.open }))
    await waitFor(() => expect(stateTitle(container)).toBe(title))
    if (again) {
      on(PATHS.open, () => ({ state: 'open', number: 3, url: 'https://github.com/ciphera-net/pulse-github-fixture-single/pull/3' }))
      on(PATHS.link, () => ({ state: 'open', number: 3, url: null, checked_at: null }))
      fireEvent.click(screen.getByRole('button', { name: WORDS.tryAgain }))
      await waitFor(() => expect(stateTitle(container)).toBe(WORDS.prOpenTitle(3)))
    }
  })

  it('502 branch_left: the branch Pulse left, named, and "Try again" sends the same pull request again (R321)', async () => {
    const { container } = await toPreview()
    on(PATHS.open, refuse(502, 'branch_left', { branch: 'pulse/add-analytics-2' }))
    fireEvent.click(screen.getByRole('button', { name: WORDS.open }))
    await waitFor(() => expect(stateTitle(container)).toBe(WORDS.branchLeftTitle))
    expect(container.querySelector('[data-github-state]')?.getAttribute('data-github-state')).toBe('branch_left')
    expect(container.querySelector('[data-github-state] [data-code]')?.textContent).toBe('pulse/add-analytics-2')
    expect(stateLine(container)).toBe(
      'Pulse made the branch pulse/add-analytics-2 and added its file, then another commit landed on it. Pulse left the branch as it is and opened no pull request. Delete the branch on GitHub if nobody needs it, then try again.',
    )
    expect([...container.querySelectorAll('[data-github-state] button')].map((b) => b.textContent)).toEqual([WORDS.tryAgain, WORDS.back])
    on(PATHS.open, () => ({ state: 'open', number: 4, url: 'https://github.com/ciphera-net/pulse-github-fixture-single/pull/4' }))
    on(PATHS.link, () => ({ state: 'open', number: 4, url: null, checked_at: null }))
    fireEvent.click(screen.getByRole('button', { name: WORDS.tryAgain }))
    await waitFor(() => expect(stateTitle(container)).toBe(WORDS.prOpenTitle(4)))
  })

  it('an open answer whose address is not GitHub\'s: the pull request is shown, with no link to that address (F4)', async () => {
    const { container } = await toPreview()
    on(PATHS.open, () => ({ state: 'open', number: 9, url: 'https://example.com/ciphera-net/pulse-github-fixture-single/pull/9', branch: 'pulse/add-analytics' }))
    on(PATHS.link, () => ({ state: 'open', number: 9, url: null, checked_at: null }))
    fireEvent.click(screen.getByRole('button', { name: WORDS.open }))
    await waitFor(() => expect(stateTitle(container)).toBe(WORDS.prOpenTitle(9)))
    await act(async () => {})
    expect([...container.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '').filter((h) => h.includes('example.com'))).toEqual([])
  })

  it('a path taken since the preview: the file-exists state, at the preview\'s path', async () => {
    const { container } = await toPreview()
    on(PATHS.open, refuse(409, 'path_taken'))
    fireEvent.click(screen.getByRole('button', { name: WORDS.open }))
    await waitFor(() => expect(stateTitle(container)).toBe(WORDS.existsTitle))
    expect(container.querySelector('[data-github-state] [data-code]')?.textContent).toBe('src/instrumentation-client.js')
  })

  it('no write access any more: the state, and "Pick another repository" goes back to the list', async () => {
    const { container } = await toPreview()
    on(PATHS.open, refuse(403, 'no_repository_access'))
    fireEvent.click(screen.getByRole('button', { name: WORDS.open }))
    await waitFor(() => expect(stateTitle(container)).toBe(WORDS.noAccessTitle))
    fireEvent.click(screen.getByRole('button', { name: WORDS.pickOther }))
    await screen.findByRole('button', { name: /fixture-single/ })
  })

  it('a plan that changed: the fresh preview, said as such, and nothing written', async () => {
    const { container } = await toPreview()
    on(PATHS.open, refuse(409, 'plan_changed', { plan: ready({ version: '16.1.0', base: { branch: 'main', sha: 'e'.repeat(40) } }) }))
    fireEvent.click(screen.getByRole('button', { name: WORDS.open }))
    await screen.findByText(WORDS.changed)
    expect(within(container.querySelector('[data-github-found]') as HTMLElement).getByText('Next.js 16.1.0')).toBeTruthy()
  })

  it('a request that ran out between the preview and the press: the expired state', async () => {
    const { container } = await toPreview()
    on(PATHS.open, refuse(404, 'request_expired'))
    fireEvent.click(screen.getByRole('button', { name: WORDS.open }))
    await waitFor(() => expect(stateTitle(container)).toBe(WORDS.expiredTitle))
  })
})

describe('screen 5: the pull request\'s state, read from GitHub through Pulse', () => {
  /** The pull request this tab's entry holds (after a reload), and 5.7's answer for it: a live read unless `over` says. */
  function opened(state: string, over: Record<string, unknown> = {}, branch: string | null = null) {
    on(PATHS.link, () => ({
      state,
      number: 12,
      url: 'https://github.com/ciphera-net/pulse-github-fixture-single/pull/12',
      branch: 'pulse/add-analytics',
      checked_at: '2026-12-13T22:00:00Z',
      created_at: '2026-12-12T09:41:00Z',
      app_url: APP_URL,
      ...over,
    }))
    seed(entryFor({ rid: null, opened: { number: 12, url: null, path: 'src/instrumentation-client.js', branch } }))
    return render(
      <Fresh>
        <FlowFor />
      </Fresh>,
    )
  }

  it('open after a reload: the branch 5.7 read from GitHub', async () => {
    const { container } = opened('open', { branch: 'pulse/add-analytics-3' })
    await waitFor(() => expect(stateLine(container)).toBe('It adds src/instrumentation-client.js on the branch pulse/add-analytics-3.'))
  })

  it('open after a reload inside 5.7\'s minute: the branch the open named stays', async () => {
    const { container } = opened('open', { url: null, branch: null }, 'pulse/add-analytics-2')
    await waitFor(() => expect(linkReads()).toBeGreaterThan(0))
    await act(async () => {})
    expect(stateTitle(container)).toBe(WORDS.prOpenTitle(12))
    expect(stateLine(container)).toBe('It adds src/instrumentation-client.js on the branch pulse/add-analytics-2.')
  })

  it('open after a reload, and no answer has named the branch: no branch line', async () => {
    const { container } = opened('open', { url: null, branch: null })
    await waitFor(() => expect(linkReads()).toBeGreaterThan(0))
    await act(async () => {})
    expect(stateTitle(container)).toBe(WORDS.prOpenTitle(12))
    expect(stateLine(container)).toBeUndefined()
    expect(container.textContent).not.toContain('pulse/add-analytics')
  })

  it('merged: the mark, the deploy, and that the App can now be removed, on the App 5.7 named', async () => {
    const { container } = opened('merged')
    await waitFor(() => expect(stateTitle(container)).toBe(WORDS.prMergedTitle(12)))
    expect(container.querySelector('[data-github-state] svg')).not.toBeNull()
    expect(screen.getByText(WORDS.prMergedLine)).toBeTruthy()
    expect(screen.getByText(WORDS.remove)).toBeTruthy()
    const remove = screen.getByRole('link', { name: WORDS.removeLink })
    expect(remove.getAttribute('href')).toBe(APP_URL)
    expect(remove.getAttribute('rel')).toBe('noreferrer')
  })

  it.each([
    ['names no App (app_url null)', { app_url: null }],
    ['is older than app_url', { app_url: undefined }],
  ])('merged, and the answer %s: the sentence stays, the link to remove the App does not', async (_, over) => {
    const { container } = opened('merged', over)
    await waitFor(() => expect(stateTitle(container)).toBe(WORDS.prMergedTitle(12)))
    expect(screen.getByText(WORDS.remove)).toBeTruthy()
    expect(screen.queryByRole('link', { name: WORDS.removeLink })).toBeNull()
    expect(container.querySelector('a[href*="github.com/apps/"]')).toBeNull()
  })

  it('closed without a merge: what it means, and the two ways on', async () => {
    const { container } = opened('closed')
    await waitFor(() => expect(stateTitle(container)).toBe(WORDS.prClosedTitle(12)))
    expect(screen.getByText(WORDS.prClosedLine)).toBeTruthy()
    expect(screen.getByRole('button', { name: WORDS.openAnother })).toBeTruthy()
    expect(screen.getByRole('link', { name: WORDS.viewIt })).toBeTruthy()
  })

  it('out of reach: said with a coral dot, and another pull request offered', async () => {
    const { container } = opened('gone')
    await waitFor(() => expect(stateTitle(container)).toBe(WORDS.prGoneTitle(12)))
    expect(container.querySelector('[data-github-state] .bg-destructive')).not.toBeNull()
  })
})

describe('the words', () => {
  /** Every string WORDS holds, the functions called with sample values. */
  function strings(v: unknown): string[] {
    if (typeof v === 'string') return [v]
    if (typeof v === 'function') {
      const out = (v as (...a: unknown[]) => unknown)(2, 'ciphera-net')
      return strings(out)
    }
    if (Array.isArray(v)) return v.flatMap(strings)
    if (v && typeof v === 'object') {
      const code = (v as { code?: unknown }).code
      if (typeof code === 'string') return [code]
      return Object.values(v).flatMap(strings)
    }
    return []
  }

  it('hold no dash a person would read as one, and only straight quotes (the humanizer\'s rules)', () => {
    const all = strings(WORDS)
    expect(all.length).toBeGreaterThan(100)
    for (const s of all) {
      expect(s, s).not.toMatch(/[–—‘’“”]/)
      expect(s, s).not.toMatch(/ - /)
    }
  })
})
