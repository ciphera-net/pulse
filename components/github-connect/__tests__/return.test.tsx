// Back from GitHub: where a request's screens stand (R309), the sites page's line for a return with no request
// (screen 9, S18), and the entry a tab keeps. Every request is a stand-in, and fetch fails the test if anything
// reaches it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const h = vi.hoisted(() => ({
  api: vi.fn(),
  push: vi.fn(),
  beta: true as boolean | null,
  status: 'never_installed' as string | undefined,
  window: null as { from: string } | null | undefined,
}))
vi.mock('@/lib/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  default: (...a: unknown[]) => h.api(...a),
}))
vi.mock('@/lib/features', () => ({
  useFeature: (flag: string) => (flag === 'github-connect' ? h.beta : false),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: h.push, replace: vi.fn() }) }))
vi.mock('@/lib/swr/dashboard', () => ({
  useSite: () => ({ data: undefined }),
  useInstallStatus: () => ({ data: h.status ? { install_status: h.status } : undefined }),
  useDataWindowRead: () => ({ window: h.window, failed: false }),
}))

import { GITHUB_RETURN_SLOT, githubReturnBootScript, peekGitHubReturn } from '@/lib/github-return'
import { GitHubReturnHandler, placeFor } from '../GitHubReturn'
import { GitHubSitesNotice, sitesReturnOf } from '../SitesNotice'
import { hasReturnValues, parseEntry, resetGitHubFlowsForTest, useGitHubFlow } from '../store'
import { WORDS } from '../words'
import { PATHS, RID, SITE, answerFor, on, refuse, resetAnswers } from './harness'

const fetchSpy = vi.fn(() => Promise.reject(new Error('a request reached fetch')))

beforeEach(() => {
  resetGitHubFlowsForTest()
  resetAnswers()
  h.api.mockReset()
  h.api.mockImplementation(answerFor)
  h.push.mockReset()
  h.beta = true
  h.status = 'never_installed'
  h.window = null
  sessionStorage.clear()
  vi.stubGlobal('fetch', fetchSpy)
  window.history.replaceState(null, '', '/')
  delete (window as unknown as Record<string, unknown>)[GITHUB_RETURN_SLOT]
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  expect(fetchSpy).not.toHaveBeenCalled()
})

/** GitHub's callback sent the browser here: the head script has run. */
function arrive(fragment = `github=${RID}&code=c0de&installation_id=42&setup_action=install`) {
  window.history.replaceState(null, '', `/sites/${SITE}#${fragment}`)
  new Function(githubReturnBootScript())()
}

function Entry() {
  const entry = useGitHubFlow(SITE)
  return <span data-testid="entry">{entry ? `${entry.place}:${entry.rid}:${entry.from}` : ''}</span>
}

const request = (from: string) => () => ({ stage: 'sent', from, expires_at: '2026-12-13T23:30:00Z', accounts: [], cut: false })

describe('where the screens stand (R309)', () => {
  it.each([
    ['settings', true, 'settings'],
    ['settings', false, 'settings'],
    ['setup', true, 'setup'],
    ['setup', false, 'settings'],
    [null, true, 'setup'],
    [null, false, 'settings'],
  ] as const)('started from %s, the setup on the page %s: %s', (from, shown, place) => {
    expect(placeFor(from, shown)).toBe(place)
  })

  it('a request started in Site settings goes back there, with its values held for the verification', async () => {
    arrive()
    on(PATHS.read, request('settings'))
    render(
      <>
        <GitHubReturnHandler siteId={SITE} />
        <Entry />
      </>,
    )
    await waitFor(() => expect(h.push).toHaveBeenCalledWith('/settings/site/general'))
    expect(sessionStorage.getItem('pulse_active_site')).toBe(SITE)
    expect(screen.getByTestId('entry').textContent).toBe(`settings:${RID}:settings`)
    expect(hasReturnValues(RID)).toBe(true)
    // The code went nowhere yet: only the request's own read, which needs no code.
    expect(h.api.mock.calls.map(([p]) => String(p))).toEqual([`/sites/${SITE}/github/requests/${RID}`])
    expect(peekGitHubReturn()).toBeNull()
  })

  it('a request started in the setup stays on this page while the setup is here', async () => {
    arrive()
    on(PATHS.read, request('setup'))
    render(
      <>
        <GitHubReturnHandler siteId={SITE} />
        <Entry />
      </>,
    )
    await waitFor(() => expect(screen.getByTestId('entry').textContent).toBe(`setup:${RID}:setup`))
    expect(h.push).not.toHaveBeenCalled()
  })

  it('a site whose first visit came meanwhile has no setup here any more: Site settings', async () => {
    arrive()
    h.status = 'active'
    h.window = { from: '2026-12-13' }
    on(PATHS.read, request('setup'))
    render(<GitHubReturnHandler siteId={SITE} />)
    await waitFor(() => expect(h.push).toHaveBeenCalledWith('/settings/site/general'))
  })

  it('waits for the page to know whether the setup is here before it decides', async () => {
    arrive()
    // The data window still on its way: whether the site has had a visit is not known yet.
    h.window = undefined
    on(PATHS.read, request('setup'))
    const { rerender } = render(<GitHubReturnHandler siteId={SITE} />)
    await act(async () => {})
    expect(h.api).not.toHaveBeenCalled()
    h.window = null
    rerender(<GitHubReturnHandler siteId={SITE} />)
    await waitFor(() => expect(h.api).toHaveBeenCalledTimes(1))
  })

  it('a request that cannot be read is placed by the page: the screens then say what became of it', async () => {
    arrive()
    on(PATHS.read, refuse(404, 'request_expired'))
    render(
      <>
        <GitHubReturnHandler siteId={SITE} />
        <Entry />
      </>,
    )
    await waitFor(() => expect(screen.getByTestId('entry').textContent).toBe(`setup:${RID}:null`))
  })

  it('without the beta, the values are dropped and nothing is asked', async () => {
    arrive()
    h.beta = false
    render(<GitHubReturnHandler siteId={SITE} />)
    await act(async () => {})
    expect(peekGitHubReturn()).toBeNull()
    expect(h.api).not.toHaveBeenCalled()
    expect(hasReturnValues(RID)).toBe(false)
  })

  it('values for another site, or outside the callback\'s shapes, are no return', async () => {
    arrive(`github=${RID}&code=has space`)
    render(<GitHubReturnHandler siteId={SITE} />)
    await act(async () => {})
    expect(h.api).not.toHaveBeenCalled()
    expect(hasReturnValues(RID)).toBe(false)
  })
})

describe('the sites page, back with no request (screen 9)', () => {
  it.each([
    ['installed', WORDS.sites.installed],
    ['expired', WORDS.sites.expired],
    ['unavailable', WORDS.sites.unavailable],
  ] as const)('?github=%s: one line with a dot, no link, and "Got it" puts it away', (kind, words) => {
    window.history.replaceState(null, '', `/sites?github=${kind}&tab=x`)
    const { container } = render(<GitHubSitesNotice />)
    const notice = container.querySelector(`[data-github-notice="${kind}"]`) as HTMLElement
    expect(notice.textContent).toBe(`${words.title}${words.line}${WORDS.sites.gotIt}`)
    expect(notice.querySelector('a')).toBeNull()
    expect(notice.querySelector(kind === 'installed' ? '.bg-brand-orange' : '.bg-neutral-400')).not.toBeNull()
    // The address loses its github at once, and keeps the rest.
    expect(window.location.search).toBe('?tab=x')
    fireEvent.click(screen.getByRole('button', { name: WORDS.sites.gotIt }))
    expect(container.querySelector('[data-github-notice]')).toBeNull()
  })

  it('a value the callback never sends, and the beta off, show nothing', () => {
    expect(sitesReturnOf('bogus')).toBeNull()
    window.history.replaceState(null, '', '/sites?github=bogus')
    const first = render(<GitHubSitesNotice />)
    expect(first.container.textContent).toBe('')
    expect(window.location.search).toBe('')
    first.unmount()
    h.beta = false
    window.history.replaceState(null, '', '/sites?github=installed')
    const { container } = render(<GitHubSitesNotice />)
    expect(container.textContent).toBe('')
  })
})

describe('the entry a tab keeps', () => {
  const at = 1_765_000_000_000
  const raw = (over: Record<string, unknown> = {}) => JSON.stringify({ siteId: SITE, place: 'setup', rid: RID, from: 'setup', outcome: null, opened: null, at, ...over })

  it('reads back only what it wrote, for its own site', () => {
    expect(parseEntry(raw(), SITE, at)).toMatchObject({ place: 'setup', rid: RID })
    expect(parseEntry(raw(), '0a000000-0000-4000-8000-000000000999', at)).toBeNull()
    expect(parseEntry(raw({ place: 'dashboard' }), SITE, at)).toBeNull()
    expect(parseEntry(raw({ rid: 'NOT-A-REQUEST' }), SITE, at)).toBeNull()
    expect(parseEntry(raw({ rid: null, outcome: 'paused' }), SITE, at)?.outcome).toBe('paused')
    expect(parseEntry(raw({ rid: null, opened: { number: 12, url: 'https://github.com/o/r/pull/12', path: 'a.js' } }), SITE, at)?.opened?.number).toBe(12)
    expect(parseEntry('{', SITE, at)).toBeNull()
  })

  it('keeps the branch the open named, and reads an entry written before it as having none', () => {
    const opened = { number: 12, url: 'https://github.com/o/r/pull/12', path: 'a.js' }
    expect(parseEntry(raw({ rid: null, opened: { ...opened, branch: 'pulse/add-analytics-2' } }), SITE, at)?.opened).toEqual({ ...opened, branch: 'pulse/add-analytics-2' })
    expect(parseEntry(raw({ rid: null, opened }), SITE, at)?.opened).toEqual({ ...opened, branch: null })
    expect(parseEntry(raw({ rid: null, opened: { ...opened, branch: 7 } }), SITE, at)?.opened?.branch).toBeNull()
  })

  it('reads back only GitHub\'s own address of the pull request: an edited entry gives none (F4)', () => {
    const opened = { number: 12, path: 'a.js', branch: null }
    expect(parseEntry(raw({ rid: null, opened: { ...opened, url: 'https://github.com/o/r/pull/12' } }), SITE, at)?.opened?.url).toBe('https://github.com/o/r/pull/12')
    for (const url of ['https://example.com/o/r/pull/12', 'javascript:alert(1)', 12]) {
      expect(parseEntry(raw({ rid: null, opened: { ...opened, url } }), SITE, at)?.opened).toEqual({ ...opened, url: null })
    }
  })

  it('keeps a paused outcome for a minute only, so a reload after the switch is lifted asks again', () => {
    expect(parseEntry(raw({ rid: null, outcome: 'paused' }), SITE, at + 59_000)?.outcome).toBe('paused')
    expect(parseEntry(raw({ rid: null, outcome: 'paused' }), SITE, at + 61_000)).toBeNull()
    expect(parseEntry(raw({ rid: null, outcome: 'no_permission' }), SITE, at + 61_000)?.outcome).toBe('no_permission')
  })

  it('forgets an entry from hours ago', () => {
    expect(parseEntry(raw(), SITE, at + 7 * 60 * 60 * 1000)).toBeNull()
  })
})
