// Site settings (the look round's screen 7, R309): the way in on Tracking script, a request that came back there with
// its screens in the file's place, and the GitHub row in Connections in each of its states, the disconnect included.
// Every request is a stand-in (harness.tsx), and fetch fails the test if anything reaches it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const h = vi.hoisted(() => ({ api: vi.fn(), canManage: true }))
vi.mock('@/lib/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/client')>()),
  default: (...a: unknown[]) => h.api(...a),
}))
vi.mock('@/lib/features', () => ({ useFeature: () => true, useSettledFeature: () => true }))
vi.mock('@/lib/auth/permissions', () => ({ useCan: (perm: string) => (perm === 'integrations.manage' ? h.canManage : true) }))
vi.mock('@/lib/api/install-check', () => ({ getInstallCheck: vi.fn().mockResolvedValue({ status: 'none' }), startInstallCheck: vi.fn() }))
vi.mock('@/lib/swr/dashboard', () => ({
  useInstallStatus: () => ({ data: { install_status: 'never_installed' }, error: undefined, mutate: vi.fn() }),
  useIngestHealth: () => ({ data: undefined }),
}))
vi.mock('@/lib/api/sites', () => ({ setSiteFramework: vi.fn() }))
vi.mock('@/components/sites/PlatformPicker', () => ({ PlatformPicker: () => null }))
vi.mock('@/lib/hooks/useDisplayZone', () => ({ useDisplayZone: (timezone?: string | null) => ({ zone: timezone ?? 'UTC' }) }))
vi.mock('@ciphera-net/facet-hold', async () => (await import('@/lib/hold/__tests__/facetHoldStandIn')).facetHoldStandIn())

import { TrackingScriptSection } from '@/components/settings/pages/general/TrackingScriptSection'
import { ConnectionsSection } from '@/components/settings/pages/general/ConnectionsSection'
import { commitLast, resetDeferred, undoLast } from '@/lib/hold/__tests__/facetHoldStandIn'
import { useGitHubConnectionRow } from '../ConnectionRow'
import { forgetPullsForTest } from '../link'
import { browser } from '../redirect'
import { resetGitHubFlowsForTest } from '../store'
import { WORDS } from '../words'
import { APP_URL, Fresh, PATHS, SITE, answerFor, entryFor, on, refuse, resetAnswers, seed } from './harness'

const KEY = '0123456789abcdef'
const assign = vi.fn()
const realAssign = browser.assign
const fetchSpy = vi.fn(() => Promise.reject(new Error('a request reached fetch')))

beforeEach(() => {
  resetGitHubFlowsForTest()
  forgetPullsForTest()
  resetAnswers()
  resetDeferred()
  h.canManage = true
  h.api.mockReset()
  h.api.mockImplementation(answerFor)
  assign.mockReset()
  browser.assign = assign
  vi.stubGlobal('fetch', fetchSpy)
})

afterEach(() => {
  cleanup()
  browser.assign = realAssign
  vi.unstubAllGlobals()
  expect(fetchSpy).not.toHaveBeenCalled()
})

function tracking(github: boolean) {
  return render(
    <Fresh>
      <TrackingScriptSection siteId={SITE} domain="example.com" siteKey={KEY} framework="nextjs" onFrameworkSaved={() => {}} fileSteps github={github} />
    </Fresh>,
  )
}

const rowLabels = (container: HTMLElement) => [...container.querySelectorAll('[data-kit-row]')].map((r) => r.querySelector('span.font-medium')?.textContent)

describe('Tracking script: the way in (screen 7a)', () => {
  it('a row of its own above the file, in the board\'s words', () => {
    const { container } = tracking(true)
    const labels = rowLabels(container)
    expect(labels.indexOf(WORDS.settingsWay.title)).toBe(labels.indexOf('Script on Next.js') + 1)
    const row = [...container.querySelectorAll('[data-kit-row]')].find((r) => r.textContent?.includes(WORDS.settingsWay.title)) as HTMLElement
    expect(within(row).getByText(WORDS.settingsWay.line)).toBeTruthy()
    expect(row.querySelector('[data-kit-icon="logo"] svg')).not.toBeNull()
    // The file stays, under the row.
    const file = container.querySelector('[data-install-file]') as HTMLElement
    expect(row.compareDocumentPosition(file) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('opens in place with the four facts, and "Continue to GitHub" goes to GitHub from Settings', async () => {
    on(PATHS.start, () => ({ redirect: 'https://github.com/login/oauth/authorize?state=s' }))
    const { container } = tracking(true)
    fireEvent.click(screen.getByRole('button', { name: WORDS.settingsWay.button }))
    const panel = container.querySelector('[data-github-way="before"]') as HTMLElement
    expect([...panel.querySelectorAll('[data-github-facts] span.block')].map((s) => s.textContent)).toEqual(WORDS.facts.map((f) => f.title))
    for (const f of WORDS.facts) expect(within(panel).getByText(f.line)).toBeTruthy()
    await act(async () => {
      fireEvent.click(within(panel).getByRole('button', { name: WORDS.before.continue }))
    })
    expect(JSON.parse(String(h.api.mock.calls[0][1].body))).toEqual({ from: 'settings' })
    expect(assign).toHaveBeenCalledWith('https://github.com/login/oauth/authorize?state=s')
  })

  it('"Not now" closes it again', () => {
    const { container } = tracking(true)
    fireEvent.click(screen.getByRole('button', { name: WORDS.settingsWay.button }))
    fireEvent.click(screen.getByRole('button', { name: WORDS.before.notNow }))
    expect(container.querySelector('[data-github-way="before"]')).toBeNull()
    expect(screen.getByRole('button', { name: WORDS.settingsWay.button })).toBeTruthy()
  })

  it('a role without the permission is told so, and asks nothing', () => {
    h.canManage = false
    const { container } = tracking(true)
    fireEvent.click(screen.getByRole('button', { name: WORDS.settingsWay.button }))
    expect(container.querySelector('[data-github-state="no_permission"]')?.textContent).toContain(WORDS.noPermissionTitle)
    expect(h.api).not.toHaveBeenCalled()
  })

  it('without the beta, nothing about GitHub', () => {
    const { container } = tracking(false)
    expect(container.textContent).not.toContain('GitHub')
  })

  it('a request that came back here: its screens in the file\'s place, and "Add the file yourself" brings the file back', async () => {
    on(PATHS.start, refuse(503, 'paused'))
    seed(entryFor({ place: 'settings', rid: null, outcome: 'paused' }))
    const { container } = tracking(true)
    expect(container.querySelector('[data-github-screen]')).not.toBeNull()
    expect(container.querySelector('[data-install-file]')).toBeNull()
    expect(screen.queryByRole('button', { name: WORDS.settingsWay.button })).toBeNull()
    fireEvent.click(within(container.querySelector('[data-github-state]') as HTMLElement).getByRole('button', { name: WORDS.back }))
    await waitFor(() => expect(container.querySelector('[data-install-file]')).not.toBeNull())
    expect(container.querySelector('[data-github-screen]')).toBeNull()
  })
})

/** Connections as the page draws it: no plugin connected, and the site's GitHub row. */
function Connections({ enabled = true, plugin = false, timezone }: { enabled?: boolean; plugin?: boolean; timezone?: string }) {
  const github = useGitHubConnectionRow(SITE, enabled, timezone)
  const list = plugin
    ? { status: 'ready' as const, connections: [{ id: 'c1', platform: 'wordpress' as const, host: 'example.com', created_at: '2026-12-08T09:41:00Z', last_used_at: null, plugin_version: null }] }
    : { status: 'ready' as const, connections: [] }
  return <ConnectionsSection siteId={SITE} timezone={timezone} read={{ list, reload: async () => {} }} github={github} />
}

const PR = 'https://github.com/ciphera-net/pulse-github-fixture-single/pull/12'
/** This year's 12 December, so the date reads "12 Dec" whenever the suite runs (settings add a year only to another year's date). */
const YEAR = new Date().getUTCFullYear()
const CREATED = `${YEAR}-12-12T09:41:00Z`

/** 5.7's answer for the site, as pulse-backend#1562 writes it; `legacy` drops the three fields older servers lack. */
function linkAnswer(state: string, opts: { url?: string | null; number?: number; createdAt?: string; appUrl?: string | null; legacy?: boolean } = {}) {
  const answer: Record<string, unknown> = {
    state,
    number: state === 'none' ? null : (opts.number ?? 12),
    url: opts.url === undefined ? PR : opts.url,
    branch: state === 'none' ? null : 'pulse/add-analytics',
    checked_at: '2026-12-13T22:00:00Z',
    created_at: state === 'none' ? null : (opts.createdAt ?? CREATED),
    app_url: opts.appUrl === undefined ? APP_URL : opts.appUrl,
  }
  if (opts.legacy) for (const k of ['branch', 'created_at', 'app_url']) delete answer[k]
  return answer
}

function connections(state: string, opts: Parameters<typeof linkAnswer>[1] & { plugin?: boolean; timezone?: string } = {}) {
  on(PATHS.link, () => linkAnswer(state, opts))
  return render(
    <Fresh>
      <Connections plugin={opts.plugin} timezone={opts.timezone} />
    </Fresh>,
  )
}

const ghRow = (container: HTMLElement) => [...container.querySelectorAll('[data-kit-row]')].find((r) => r.textContent?.includes(WORDS.connections.label)) as HTMLElement | undefined

describe('Connections: the GitHub row (screens 7b to 7f)', () => {
  it('open: the state first, the pull request and its repository, the day it was opened, "View on GitHub" and "Disconnect"', async () => {
    const { container } = connections('open')
    await screen.findByText(WORDS.connections.label)
    const section = container.querySelector('[data-kit-section="Connections"]') as HTMLElement
    expect(within(section).getByText(WORDS.connections.line)).toBeTruthy()
    const row = ghRow(container)!
    // The board's caption, its date from 5.7's created_at in settings' one date format.
    expect(row.querySelector('p')?.textContent).toBe('Open · #12 in ciphera-net/pulse-github-fixture-single · opened on 12 Dec')
    expect(row.querySelector('[data-kit-status="live"]')?.textContent).toBe('Open')
    const view = within(row).getByRole('link', { name: WORDS.connections.view })
    expect(view.getAttribute('href')).toBe(PR)
    expect(view.getAttribute('rel')).toBe('noreferrer')
    expect(within(row).getByRole('button', { name: WORDS.connections.disconnectName }).textContent).toBe(WORDS.connections.disconnect)
  })

  it('open, the day in the zone the person shows times in', async () => {
    // 23:30 UTC on 12 December is 13 December in Tokyo.
    const tokyoYear = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tokyo', year: 'numeric' }).format(new Date())
    const { container } = connections('open', { createdAt: `${tokyoYear}-12-12T23:30:00Z`, timezone: 'Asia/Tokyo' })
    await screen.findByText(WORDS.connections.label)
    expect(ghRow(container)!.querySelector('p')?.textContent).toBe('Open · #12 in ciphera-net/pulse-github-fixture-single · opened on 13 Dec')
  })

  it('open, from an answer older than the date field: the caption as before, with no date', async () => {
    const { container } = connections('open', { legacy: true })
    await screen.findByText(WORDS.connections.label)
    expect(ghRow(container)!.querySelector('p')?.textContent).toBe('Open · #12 in ciphera-net/pulse-github-fixture-single')
    expect(within(ghRow(container)!).getByRole('link', { name: WORDS.connections.view }).getAttribute('href')).toBe(PR)
  })

  // The board dates the open row only: the others carry their own tail, or none.
  it.each([
    ['merged', 'off', 'Merged · #12 in ciphera-net/pulse-github-fixture-single · you can remove Pulse Analytics App on GitHub now', true],
    ['closed', 'off', 'Closed without a merge · #12 in ciphera-net/pulse-github-fixture-single', true],
    ['gone', 'broken', 'Out of reach · GitHub no longer lets Pulse see this repository', false],
    ['repository_gone', 'broken', 'Out of reach · GitHub no longer lets Pulse see this repository', false],
  ])('%s: its caption, its dot, and its buttons', async (state, tone, caption, view) => {
    const { container } = connections(state)
    await screen.findByText(WORDS.connections.label)
    const row = ghRow(container)!
    expect(row.querySelector('p')?.textContent).toBe(caption)
    expect(row.querySelector(`[data-kit-status="${tone}"]`)).not.toBeNull()
    expect(Boolean(within(row).queryByRole('link', { name: WORDS.connections.view }))).toBe(view)
    expect(within(row).getByRole('button', { name: WORDS.connections.disconnectName })).toBeTruthy()
  })

  it('an answer that did not ask GitHub names no repository and offers no link', async () => {
    // A pull request this page was never given an address for (the page keeps the last one it was given).
    const { container } = connections('open', { url: null, number: 40 })
    await screen.findByText(WORDS.connections.label)
    expect(ghRow(container)!.querySelector('p')?.textContent).toBe('Open · #40 · opened on 12 Dec')
    expect(within(ghRow(container)!).queryByRole('link')).toBeNull()
  })

  it('no link: no row, and no section', async () => {
    const { container } = connections('none')
    await waitFor(() => expect(h.api).toHaveBeenCalled())
    await act(async () => {})
    expect(container.querySelector('[data-kit-section]')).toBeNull()
  })

  it('beside the plugin\'s row, one section with the board\'s line for both', async () => {
    const { container } = connections('open', { plugin: true })
    await screen.findByText(WORDS.connections.label)
    const section = container.querySelector('[data-kit-section="Connections"]') as HTMLElement
    expect(section.querySelectorAll('[data-kit-row]')).toHaveLength(2)
    expect(within(section).getByText(WORDS.connections.line)).toBeTruthy()
  })

  it('a read that failed is said, with the way to ask again', async () => {
    on(PATHS.link, refuse(503, 'unavailable'))
    render(
      <Fresh>
        <Connections />
      </Fresh>,
    )
    expect(await screen.findByText(WORDS.connections.loadFailed)).toBeTruthy()
  })

  it('a person who may not manage integrations: nothing asked, nothing drawn', async () => {
    const { container } = render(
      <Fresh>
        <Connections enabled={false} />
      </Fresh>,
    )
    await act(async () => {})
    expect(h.api).not.toHaveBeenCalled()
    expect(container.querySelector('[data-kit-section]')).toBeNull()
  })

  it('Disconnect: the hold dialog, then the row stays, grey, and says where to remove the App, on the App the server named', async () => {
    on(PATHS.link, (_p, init) => (init?.method === 'DELETE' ? { state: 'none', manage_url: APP_URL } : linkAnswer('open')))
    const { container } = render(
      <Fresh>
        <Connections />
      </Fresh>,
    )
    fireEvent.click(await screen.findByRole('button', { name: WORDS.connections.disconnectName }))
    const dialog = screen.getByRole('dialog', { name: WORDS.connections.dialogTitle })
    expect(within(dialog).getByText(WORDS.connections.dialogText)).toBeTruthy()
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: WORDS.connections.holdLabel }))
    })
    // Behind the Undo bar: already grey, nothing sent yet, and the App's page is the one 5.7 answered (the test App).
    const waiting = ghRow(container)!
    expect(waiting.querySelector('[data-kit-status="off"]')?.textContent).toBe(WORDS.connections.disconnected)
    expect(within(waiting).getByRole('link', { name: 'github.com/apps/pulse-analytics-test' }).getAttribute('href')).toBe(APP_URL)
    expect(h.api.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false)
    await act(async () => {
      await commitLast()
    })
    expect(h.api.mock.calls.find(([, init]) => init?.method === 'DELETE')?.[0]).toBe(`/sites/${SITE}/github`)
    const row = ghRow(container)!
    expect(row.querySelector('p')?.textContent).toBe(`Disconnected · ${WORDS.connections.after}`)
    const manage = within(row).getByRole('link', { name: 'github.com/apps/pulse-analytics-test' })
    expect(manage.getAttribute('href')).toBe(APP_URL)
    expect(manage.getAttribute('rel')).toBe('noreferrer')
    expect(within(container.querySelector('[data-kit-section="Connections"]') as HTMLElement).getByText(WORDS.connections.line)).toBeTruthy()
  })

  it('Disconnect with no App named (app_url and manage_url null): the grey row says the same, and links nowhere', async () => {
    on(PATHS.link, (_p, init) => (init?.method === 'DELETE' ? { state: 'none', manage_url: null } : linkAnswer('open', { appUrl: null })))
    const { container } = render(
      <Fresh>
        <Connections />
      </Fresh>,
    )
    fireEvent.click(await screen.findByRole('button', { name: WORDS.connections.disconnectName }))
    await act(async () => {
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: WORDS.connections.holdLabel }))
    })
    expect(ghRow(container)!.querySelector('[data-kit-status="off"]')?.textContent).toBe(WORDS.connections.disconnected)
    expect(within(ghRow(container)!).queryByRole('link')).toBeNull()
    await act(async () => {
      await commitLast()
    })
    const row = ghRow(container)!
    expect(row.querySelector('p')?.textContent).toBe(`Disconnected · ${WORDS.connections.after}`)
    expect(within(row).queryByRole('link')).toBeNull()
  })

  it('Undo puts the row back as it was, and sends nothing', async () => {
    const { container } = connections('open')
    fireEvent.click(await screen.findByRole('button', { name: WORDS.connections.disconnectName }))
    await act(async () => {
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: WORDS.connections.holdLabel }))
    })
    act(() => undoLast())
    expect(ghRow(container)!.querySelector('[data-kit-status="live"]')?.textContent).toBe('Open')
    expect(h.api.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false)
  })
})
