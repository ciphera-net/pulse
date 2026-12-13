// The setup's "I add it myself" with the GitHub App connection's beta (R306, R307; screens 1 and 2): a row of its
// own above the file block for a code project, which opens in place into what the person reads before GitHub; nothing
// for a platform without a file; and back from GitHub the screens in the route body's place, with the body one click
// away. The real SelfRoute. Every request is a stand-in, and fetch fails the test if anything reaches it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const h = vi.hoisted(() => ({ api: vi.fn(), beta: true, canManage: true }))
vi.mock('@/lib/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  default: (...a: unknown[]) => h.api(...a),
}))
vi.mock('@/lib/features', () => ({ useFeature: (flag: string) => (flag === 'github-connect' ? h.beta : true), useSettledFeature: () => h.beta }))
vi.mock('@/lib/auth/permissions', () => ({ useCan: (perm: string) => (perm === 'integrations.manage' ? h.canManage : true) }))
vi.mock('@/lib/api/site-address', () => ({ changeSiteAddress: vi.fn() }))

import { getIntegration } from '@/lib/integrations'
import { SelfRoute } from '@/components/setup-flow/routes'
import type { SetupFlow } from '@/components/setup-flow/state'
import { browser } from '../redirect'
import { resetGitHubFlowsForTest } from '../store'
import { WORDS } from '../words'
import { Fresh, PATHS, SITE, answerFor, entryFor, on, refuse, resetAnswers, seed } from './harness'

const KEY = '0123456789abcdef'
const assign = vi.fn()
const realAssign = browser.assign
const fetchSpy = vi.fn(() => Promise.reject(new Error('a request reached fetch')))

beforeEach(() => {
  resetGitHubFlowsForTest()
  resetAnswers()
  h.api.mockReset()
  h.api.mockImplementation(answerFor)
  h.beta = true
  h.canManage = true
  assign.mockReset()
  browser.assign = assign
  sessionStorage.clear()
  vi.stubGlobal('fetch', fetchSpy)
  // The site has no pull request: the setup shows its own body.
  on(PATHS.link, () => ({ state: 'none', number: null, url: null, checked_at: null }))
})

afterEach(() => {
  cleanup()
  browser.assign = realAssign
  vi.unstubAllGlobals()
  expect(fetchSpy).not.toHaveBeenCalled()
})

function flowFor(platformId: string | null): SetupFlow {
  const platform = platformId ? getIntegration(platformId)! : null
  return {
    route: 'self',
    setRoute: vi.fn(),
    platform,
    detected: platform,
    setPlatform: vi.fn(),
    check: undefined,
    checking: false,
    look: vi.fn(),
    asked: false,
    nextLook: 42,
    limit: null,
    live: false,
    seen: { local: false, other: null },
  } as unknown as SetupFlow
}

function draw(platformId: string | null) {
  return render(
    <Fresh>
      <SelfRoute site={{ id: SITE, domain: 'look-test.ciphera.net', name: 'Look test', siteKey: KEY }} flow={flowFor(platformId)} />
    </Fresh>,
  )
}

describe('the way in (R306)', () => {
  it('a code project: the row is the file block\'s first part, with the board\'s words, and the file stays the other way', () => {
    const { container } = draw('nextjs')
    const file = container.querySelector('[data-install-file]') as HTMLElement
    const way = file.firstElementChild as HTMLElement
    expect(way.getAttribute('data-github-way')).toBe('row')
    expect(within(way).getByText(WORDS.way.title)).toBeTruthy()
    expect(within(way).getByText(WORDS.way.line)).toBeTruthy()
    expect(within(way).getByRole('button', { name: WORDS.way.button })).toBeTruthy()
    expect(within(way).getByText(WORDS.way.or)).toBeTruthy()
    // The rest of the block as it is today: the floor, the question, the file and its two actions.
    expect(file.querySelector('[data-install-file-floor]')).not.toBeNull()
    expect(file.querySelector('[data-copy-block-foot]')?.textContent).toContain('Download as a patch')
  })

  it('a platform without a file says nothing about GitHub', () => {
    const { container } = draw('hugo')
    expect(container.textContent).not.toContain('GitHub')
    expect(container.querySelector('[data-github-way]')).toBeNull()
  })

  it('without the beta, the route is today\'s', () => {
    h.beta = false
    const { container } = draw('nextjs')
    expect(container.textContent).not.toContain('GitHub')
  })

  it('opens in place before GitHub (R307): the four facts, "Continue to GitHub" and "Not now"', async () => {
    on(PATHS.start, () => ({ redirect: 'https://github.com/login/oauth/authorize?state=s' }))
    const { container } = draw('nextjs')
    fireEvent.click(screen.getByRole('button', { name: WORDS.way.button }))
    const panel = container.querySelector('[data-github-way="before"]') as HTMLElement
    expect(within(panel).getByText(WORDS.before.title)).toBeTruthy()
    expect(within(panel).getByText(WORDS.before.line)).toBeTruthy()
    for (const f of WORDS.facts) {
      expect(within(panel).getByText(f.title)).toBeTruthy()
      expect(within(panel).getByText(f.line)).toBeTruthy()
    }
    // No sheet: the panel stands in the row's place, in the page.
    expect(screen.queryByRole('dialog')).toBeNull()
    await act(async () => {
      fireEvent.click(within(panel).getByRole('button', { name: WORDS.before.continue }))
    })
    expect(JSON.parse(String(h.api.mock.calls.find(([p]) => PATHS.start.test(String(p)))?.[1]?.body))).toEqual({ from: 'setup' })
    expect(assign).toHaveBeenCalledWith('https://github.com/login/oauth/authorize?state=s')
  })

  it('"Not now" closes it, and the button has the focus again', () => {
    draw('nextjs')
    fireEvent.click(screen.getByRole('button', { name: WORDS.way.button }))
    fireEvent.click(screen.getByRole('button', { name: WORDS.before.notNow }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: WORDS.way.button }))
  })

  it.each([
    ['paused', refuse(503, 'paused'), WORDS.pausedTitle, WORDS.pausedHead],
    ['no_permission', refuse(403, 'no_permission'), WORDS.noPermissionTitle, WORDS.noPermissionHead],
    ['limited', refuse(429, 'rate_limited'), WORDS.limitedTitle, WORDS.cancelledHead],
  ])('a start answered %s: its screen in the route body\'s place', async (_, answer, title, head) => {
    on(PATHS.start, answer)
    const { container } = draw('nextjs')
    fireEvent.click(screen.getByRole('button', { name: WORDS.way.button }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: WORDS.before.continue }))
    })
    await waitFor(() => expect(container.querySelector('[data-github-state] p')?.textContent).toBe(title))
    expect(container.querySelector('[data-github-head]')?.textContent).toContain(head)
    expect(container.querySelector('[data-platform-row]')).toBeNull()
    expect(assign).not.toHaveBeenCalled()
  })

  it('a role without the permission is told so at once, and nothing is asked (finding 4, drawn)', () => {
    h.canManage = false
    const { container } = draw('nextjs')
    fireEvent.click(screen.getByRole('button', { name: WORDS.way.button }))
    expect(container.querySelector('[data-github-state="no_permission"]')).not.toBeNull()
    expect(h.api.mock.calls.some(([p]) => PATHS.start.test(String(p)))).toBe(false)
  })
})

describe('back from GitHub, in the setup', () => {
  it('the screens stand in the body\'s place; "Add the file yourself" brings the body back', async () => {
    seed(entryFor({ rid: null, outcome: 'cancelled' }))
    const { container } = draw('nextjs')
    expect(container.querySelector('[data-github-screen]')).not.toBeNull()
    expect(container.querySelector('[data-platform-row]')).toBeNull()
    fireEvent.click(within(container.querySelector('[data-github-head]') as HTMLElement).getByRole('button', { name: WORDS.back }))
    await waitFor(() => expect(container.querySelector('[data-platform-row]')).not.toBeNull())
    expect(container.querySelector('[data-install-file]')).not.toBeNull()
  })

  it('a pull request Pulse opened for the site shows in the setup, until the person asks for the file', async () => {
    on(PATHS.link, () => ({ state: 'open', number: 12, url: 'https://github.com/ciphera-net/website/pull/12', checked_at: null }))
    const { container } = draw('nextjs')
    await screen.findByText(WORDS.prOpenTitle(12))
    expect(container.querySelector('[data-platform-row]')).toBeNull()
    fireEvent.click(within(container.querySelector('[data-github-head]') as HTMLElement).getByRole('button', { name: WORDS.back }))
    await waitFor(() => expect(container.querySelector('[data-platform-row]')).not.toBeNull())
    expect(sessionStorage.getItem(`pulse_github_set_aside:${SITE}`)).toBe('12')
  })
})
