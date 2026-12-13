// T24 (security review S20; design section 13): the dashboard's side of the GitHub App connection.
//   1. GitHub's values leave the address before the first paint: the head script moves the `#github=` fragment into
//      the page's memory, synchronously, before the body and before any other script (Pulse's own tracking tag sends
//      `location.href`, fragment included), and the page reads it from there once.
//   2. No request goes to a GitHub host: the screens ask Pulse only, and load no picture or script from GitHub.
//   3. A `redirect` outside `https://github.com/` is not followed.
// Every request is a stand-in, and fetch fails the test if anything reaches it.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { SWRConfig } from 'swr'

const h = vi.hoisted(() => ({ api: vi.fn() }))
vi.mock('@/lib/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  default: (...a: unknown[]) => h.api(...a),
}))
vi.mock('@/lib/features', () => ({ useFeature: () => true, useSettledFeature: () => true }))
vi.mock('@/lib/auth/permissions', () => ({ useCan: () => true }))

import { GITHUB_RETURN_SLOT, githubReturnBootScript, peekGitHubReturn } from '@/lib/github-return'
import { parseReturnFragment, takeGitHubReturn } from '../return'
import { browser, followGitHub, isGitHubAddress } from '../redirect'
import { Flow } from '../Flow'
import { GitHubWayIn } from '../setup'
import { holdReturnValues, resetGitHubFlowsForTest, useGitHubFlow, type GitHubFlowEntry } from '../store'

const SITE = '0a000000-0000-4000-8000-000000000001'
const RID = 'abcdefghijklmnopqrstuvwxyz'
const HANDLE = 'a'.repeat(64)
const REPO = 'b'.repeat(64)
const SHA = 'f'.repeat(40)

const assign = vi.fn()
const realAssign = browser.assign
const fetchSpy = vi.fn(() => Promise.reject(new Error('a request reached fetch')))

beforeEach(() => {
  resetGitHubFlowsForTest()
  h.api.mockReset()
  assign.mockReset()
  browser.assign = assign
  vi.stubGlobal('fetch', fetchSpy)
  fetchSpy.mockClear()
  window.history.replaceState(null, '', '/')
  delete (window as unknown as Record<string, unknown>)[GITHUB_RETURN_SLOT]
})

afterEach(() => {
  cleanup()
  browser.assign = realAssign
  vi.unstubAllGlobals()
})

describe('1. the fragment leaves the address before the first paint', () => {
  it('the head script moves it into the page\'s memory and leaves the address clean', () => {
    window.history.replaceState(null, '', `/sites/${SITE}?route=self#github=${RID}&code=c0de_x-1&installation_id=192500524&setup_action=install`)
    expect(window.location.hash).not.toBe('')
    new Function(githubReturnBootScript())()
    expect(window.location.hash).toBe('')
    expect(window.location.href).not.toContain('c0de')
    expect(`${window.location.pathname}${window.location.search}`).toBe(`/sites/${SITE}?route=self`)
    expect(peekGitHubReturn()).toEqual({ path: `/sites/${SITE}`, fragment: `github=${RID}&code=c0de_x-1&installation_id=192500524&setup_action=install` })
  })

  it('touches no other fragment, and no address without one', () => {
    window.history.replaceState(null, '', `/sites/${SITE}#main-content`)
    new Function(githubReturnBootScript())()
    expect(window.location.hash).toBe('#main-content')
    expect(peekGitHubReturn()).toBeNull()
    window.history.replaceState(null, '', '/sites')
    new Function(githubReturnBootScript())()
    expect(peekGitHubReturn()).toBeNull()
  })

  it('runs in the root layout\'s head, before the body and before every other script', () => {
    const layout = readFileSync(join(process.cwd(), 'app/layout.tsx'), 'utf8')
    const head = layout.slice(layout.indexOf('<head>'), layout.indexOf('</head>'))
    const scripts = [...head.matchAll(/<script dangerouslySetInnerHTML=\{\{ __html: (\w+)\(\) \}\} \/>/g)].map((m) => m[1])
    expect(scripts[0]).toBe('githubReturnBootScript')
    expect(layout.indexOf('githubReturnBootScript()')).toBeLessThan(layout.indexOf('<body'))
    expect(layout.indexOf('githubReturnBootScript()')).toBeLessThan(layout.indexOf('<PulseOwnTracker />'))
  })

  it('the page reads the values once, for its own site only, by the callback\'s shapes', () => {
    window.history.replaceState(null, '', `/sites/${SITE}#github=${RID}&code=c0de&error=access_denied`)
    new Function(githubReturnBootScript())()
    expect(takeGitHubReturn('0a000000-0000-4000-8000-000000000999')).toBeNull()
    expect(peekGitHubReturn()).not.toBeNull()
    expect(takeGitHubReturn(SITE)).toEqual({ rid: RID, values: { code: 'c0de', error: 'access_denied', installation_id: undefined, setup_action: undefined } })
    expect(takeGitHubReturn(SITE)).toBeNull()
    expect(peekGitHubReturn()).toBeNull()
  })

  it('takes no value outside its shape, and no key given twice', () => {
    expect(parseReturnFragment(`github=${RID}&code=ok`)).not.toBeNull()
    expect(parseReturnFragment('code=ok')).toBeNull()
    expect(parseReturnFragment(`github=${RID.toUpperCase()}`)).toBeNull()
    expect(parseReturnFragment(`github=${RID}&code=a%20b`)).toBeNull()
    expect(parseReturnFragment(`github=${RID}&code=a&code=b`)).toBeNull()
    expect(parseReturnFragment(`github=${RID}&setup_action=delete`)).toBeNull()
    expect(parseReturnFragment(`github=${RID}&installation_id=1234567890123`)).toBeNull()
    expect(parseReturnFragment(`github=${RID}&${'x'.repeat(2048)}`)).toBeNull()
    // GitHub's own extra values (`iss`) are passed over, as the callback passes them over.
    expect(parseReturnFragment(`github=${RID}&code=ok&iss=https%3A%2F%2Fgithub.com`)?.values.code).toBe('ok')
  })
})

describe('3. a redirect outside https://github.com/ is not followed', () => {
  it.each([
    'https://github.com/login/oauth/authorize?client_id=x&state=y',
    'https://github.com/apps/pulse-analytics-app/installations/new?state=y',
  ])('follows %s', (address) => {
    expect(isGitHubAddress(address)).toBe(true)
    expect(followGitHub(address)).toBe(true)
    expect(assign).toHaveBeenCalledWith(address)
  })

  it.each([
    'http://github.com/login/oauth/authorize',
    'https://github.com.attacker.test/',
    'https://github.com@attacker.test/',
    'https://GITHUB.com/login',
    'https://api.github.com/',
    '//github.com/login',
    'javascript:alert(1)//https://github.com/',
    ' https://github.com/login',
    'https://github.com/\nlogin',
    'https://github.com\\@attacker.test/',
    'https://attacker.test/https://github.com/',
    '',
    null,
    42,
  ])('refuses %s', (address) => {
    expect(isGitHubAddress(address)).toBe(false)
    expect(followGitHub(address)).toBe(false)
    expect(assign).not.toHaveBeenCalled()
  })

  it('"Continue to GitHub" with an address that is not GitHub\'s goes nowhere, and says Pulse could not answer', async () => {
    h.api.mockImplementation(async (path: string) => {
      if (path.endsWith('/github/start')) return { redirect: 'https://attacker.test/login' }
      throw new Error(`unexpected ${path}`)
    })
    render(
      <>
        <GitHubWayIn site={{ id: SITE, domain: 'example.com' }} />
        <Probe />
      </>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Open a pull request' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Continue to GitHub' }))
    })
    expect(assign).not.toHaveBeenCalled()
    expect(screen.getByTestId('probe').textContent).toBe('unavailable')
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('the install page a verification answers is followed only when it is GitHub\'s', async () => {
    holdReturnValues(RID, { code: 'c0de' })
    h.api.mockImplementation(async (path: string) => {
      if (path.endsWith('/verify')) return { next: 'install', redirect: 'https://attacker.test/apps/x/installations/new', from: 'setup' }
      throw new Error(`unexpected ${path}`)
    })
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <FlowFor entry={{ siteId: SITE, place: 'setup', rid: RID, from: 'setup', outcome: null, opened: null, at: Date.now() }} />
      </SWRConfig>,
    )
    await screen.findByText('Pulse could not answer just now')
    expect(assign).not.toHaveBeenCalled()
  })
})

describe('2. no request goes to a GitHub host', () => {
  it('a whole pull request, from GitHub\'s return to the pull request\'s state, asks Pulse only and loads nothing of GitHub\'s', async () => {
    holdReturnValues(RID, { code: 'c0de', installation_id: '42', setup_action: 'install' })
    h.api.mockImplementation(async (path: string, init?: { method?: string; body?: string }) => {
      if (path.endsWith('/verify')) return { stage: 'verified', from: 'setup' }
      if (path.endsWith(`/requests/${RID}`)) {
        return { stage: 'verified', from: 'setup', expires_at: '2026-12-13T23:00:00Z', accounts: [{ installation: HANDLE, login: 'example-org', all_repositories: false }], cut: false }
      }
      if (path.includes('/repositories?')) return { repositories: [{ repository: REPO, name: 'example-org/website', private: true, archived: false }], more: false, without_push: 0, cut: false }
      if (path.endsWith('/plan')) {
        return {
          outcome: 'ready',
          platform: 'nextjs',
          version: '16.0.3',
          directories: [],
          directory: '',
          base: { branch: 'main', sha: SHA },
          file: { path: 'src/instrumentation-client.js', text: '// This file adds Pulse to example.com.\n' },
          pull_request: { title: 'Add Pulse Analytics', body: 'x' },
        }
      }
      if (path.endsWith('/open')) {
        expect(init?.method).toBe('POST')
        return { state: 'open', number: 12, url: 'https://github.com/example-org/website/pull/12' }
      }
      if (path === `/sites/${SITE}/github`) return { state: 'open', number: 12, url: null, checked_at: '2026-12-13T22:00:00Z' }
      throw new Error(`unexpected ${path}`)
    })
    const { container } = render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <FlowFor entry={{ siteId: SITE, place: 'setup', rid: RID, from: 'setup', outcome: null, opened: null, at: Date.now() }} />
      </SWRConfig>,
    )
    fireEvent.click(await screen.findByRole('button', { name: /example-org\/website/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Open pull request' }))
    await screen.findByText('Pull request #12 is open')

    // Every call went to Pulse's own client, none to fetch, and none named a GitHub host.
    expect(fetchSpy).not.toHaveBeenCalled()
    for (const [path] of h.api.mock.calls) expect(String(path)).toMatch(new RegExp(`^/sites/${SITE}/github`))
    // Nothing on the page loads from GitHub: no picture, script, frame or style, and no avatar.
    for (const el of container.querySelectorAll('img, script, iframe, link, source, video, audio')) {
      expect(el.getAttribute('src') ?? el.getAttribute('href') ?? '').not.toMatch(/github(usercontent)?\.com/)
    }
    // The way to the pull request leaves with no referrer, in a tab of its own (S20.3).
    const link = screen.getByRole('link', { name: /View the pull request on GitHub/ })
    expect(link.getAttribute('href')).toBe('https://github.com/example-org/website/pull/12')
    expect(link.getAttribute('rel')).toBe('noreferrer')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(assign).not.toHaveBeenCalled()
  })
})

/** The site's entry as the store holds it, for the assertions. */
function Probe() {
  const entry = useGitHubFlow(SITE)
  return <span data-testid="probe">{entry?.outcome ?? entry?.rid ?? ''}</span>
}

/** The screens for the entry the store holds, as the setup draws them. */
function FlowFor({ entry }: { entry: GitHubFlowEntry }) {
  const held = useGitHubFlow(SITE)
  return <Flow site={{ id: SITE, domain: 'example.com' }} entry={held ?? entry} onFile={vi.fn()} onLayout={vi.fn()} />
}
