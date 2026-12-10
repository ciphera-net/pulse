// No site read keeps an old answer on screen while a new one loads (08-12-2026). A region filter on the Visitors page
// kept the unfiltered rows on screen, with nothing to say they were old, until the filtered rows came, and the filter
// looked broken. Since then a new filter, period, tab or page leaves `data` undefined until the new answer arrives, so
// every page shows its loading shapes; a refresh of the SAME question still keeps its answer while it refreshes.
//
// Two halves: the source guard (no hook asks SWR for its previous answer again), and the behaviour, against the REAL
// swr and the REAL client with only fetch stubbed, for a hook from each of the three hook modules.
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, waitFor } from '@testing-library/react'
import { useEffect } from 'react'
import { SWRConfig } from 'swr'
import { markTeamResolved, setAccessToken, setActiveTeam } from '@/lib/api/client'
import { useBunnyOverview, useFunnelListStats, usePerformanceHistory, useVisitorsList } from '@/lib/swr/dashboard'
import { useSearchOverviewV2 } from '@/lib/swr/searchV2'
import type { SearchQueryV2 } from '@/lib/api/searchV2'

vi.mock('@ciphera-net/facet', () => ({
  authMessageFromStatus: (status: number) => `Error ${status}`,
  AUTH_ERROR_MESSAGES: { NETWORK: 'Network error, please try again.' },
  toast: { error: vi.fn(), success: vi.fn() },
}))
vi.mock('@/lib/auth/context', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }))

const ROOT = path.join(__dirname, '..', '..', '..')
const KEEPS_OLD_ANSWER = /keepPreviousData\s*:\s*(true|!0)\b/

function sources(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name !== '__tests__') out.push(...sources(full))
    } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
      out.push(full)
    }
  }
  return out
}

describe('the site hooks (source guard)', () => {
  it('control: the pattern finds the option it is looking for', () => {
    expect(KEEPS_OLD_ANSWER.test('{ ...dashboardSWRConfig, keepPreviousData: true }')).toBe(true)
    expect(KEEPS_OLD_ANSWER.test('keepPreviousData: false')).toBe(false)
  })

  it('never ask SWR to keep the previous answer, in either edition', () => {
    const files = [...sources(path.join(ROOT, 'lib', 'swr')), ...sources(path.join(ROOT, 'community', 'lib', 'swr'))]
    expect(files.length).toBeGreaterThan(5)
    const offenders = files
      .filter((file) => KEEPS_OLD_ANSWER.test(readFileSync(file, 'utf8')))
      .map((file) => path.relative(ROOT, file))
    expect(offenders).toEqual([])
  })
})

// ---- behaviour

let fetchSpy: ReturnType<typeof vi.fn>
let held: (url: string) => boolean = () => false
let waiting: Array<() => void> = []
let seq = 0
const nextId = () => `no-old-answer-site-${++seq}`

const answer = () => new Response('{"visitors":[],"total":0}', { status: 200, headers: { 'content-type': 'application/json' } })

beforeEach(() => {
  held = () => false
  waiting = []
  fetchSpy = vi.fn().mockImplementation((url: string) =>
    held(url) ? new Promise<Response>((resolve) => waiting.push(() => resolve(answer()))) : Promise.resolve(answer()),
  )
  vi.stubGlobal('fetch', fetchSpy)
  markTeamResolved()
  setAccessToken('member-token')
  setActiveTeam('team-1')
})

afterEach(() => {
  // Nothing may outlive the file: answer what is still held, then tear down.
  for (const release of waiting) release()
  cleanup()
  setAccessToken(null)
  setActiveTeam(null)
  vi.unstubAllGlobals()
})

const fresh = (children: React.ReactNode) => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>
)

type Read = { data: unknown; isLoading: boolean }
const stateOf = (r: Read) => `${r.data === undefined ? 'nodata' : 'data'}/${r.isLoading ? 'loading' : 'idle'}`

// Each case: a hook asked one question, then another; MARK is in the second question's request only.
const CASES: Array<{ name: string; mark: string; use: (siteId: string, second: boolean) => Read }> = [
  {
    name: 'the Visitors list, on a new filter',
    mark: 'filters=',
    use: (siteId, second) =>
      useVisitorsList(siteId, { period: 'all' }, { sort: 'last_seen', order: 'desc', page: 1, pageSize: 25, filters: second ? 'v2:country|is|BE' : undefined }),
  },
  {
    name: 'the Visitors list, on a page flip',
    mark: 'page=2',
    use: (siteId, second) => useVisitorsList(siteId, { period: 'all' }, { sort: 'last_seen', order: 'desc', page: second ? 2 : 1, pageSize: 25 }),
  },
  {
    name: 'the Funnels counts, on a new range',
    mark: '2026-11-01',
    use: (siteId, second) => useFunnelListStats(siteId, second ? '2026-11-01' : '2026-12-01', second ? '2026-11-30' : '2026-12-07'),
  },
  {
    name: 'the CDN overview, on a new range',
    mark: '2026-11-01',
    use: (siteId, second) => useBunnyOverview(siteId, second ? '2026-11-01' : '2026-12-01', second ? '2026-11-30' : '2026-12-07'),
  },
  {
    name: 'the Performance history, on the other device',
    mark: 'desktop',
    use: (siteId, second) => usePerformanceHistory(siteId, second ? 'desktop' : 'mobile'),
  },
  {
    name: 'the Search overview, on a new range',
    mark: '2026-11-01',
    use: (siteId, second) =>
      useSearchOverviewV2(siteId, { start: second ? '2026-11-01' : '2026-12-01', end: second ? '2026-11-30' : '2026-12-07', type: 'web', filters: [] } satisfies SearchQueryV2),
  },
]

describe('a new question shows no old answer while it loads', () => {
  it.each(CASES)('$name', async ({ mark, use }) => {
    const id = nextId()
    function Probe({ second }: { second: boolean }) {
      const r = use(id, second)
      return <p data-testid="read">{stateOf(r)}</p>
    }
    const { getByTestId, rerender } = render(fresh(<Probe second={false} />))
    await waitFor(() => expect(getByTestId('read').textContent).toBe('data/idle'))

    // The second question's request is held: until it answers, there is no answer to show, the old one included.
    held = (url) => url.includes(mark)
    rerender(fresh(<Probe second />))
    await waitFor(() => expect(fetchSpy.mock.calls.some(([url]) => String(url).includes(mark))).toBe(true))
    expect(getByTestId('read').textContent).toBe('nodata/loading')

    for (const release of waiting.splice(0)) release()
    await waitFor(() => expect(getByTestId('read').textContent).toBe('data/idle'))
  })

  it('control: a refresh of the same question keeps its answer while it refreshes', async () => {
    const id = nextId()
    const renders: string[] = []
    function Probe() {
      const r = useFunnelListStats(id, '2026-12-01', '2026-12-07')
      const shown = r.data === undefined ? 'nodata' : 'data'
      useEffect(() => {
        renders.push(shown)
      })
      return <button type="button" data-testid="read" onClick={() => { void r.mutate() }}>{shown}</button>
    }
    const { getByTestId } = render(fresh(<Probe />))
    await waitFor(() => expect(getByTestId('read').textContent).toBe('data'))
    const from = renders.length
    // The client's 2 s micro-cache may answer this refresh without a request (lib/api/client.ts); either way SWR runs
    // a revalidation of the same key, and the block must hold its answer through it.
    await act(async () => {
      getByTestId('read').click()
      await new Promise((resolve) => setTimeout(resolve, 50))
    })
    // Every render from the refresh on still has the answer: a poll or a retry never blanks a block.
    expect(renders.slice(from)).not.toContain('nodata')
    expect(getByTestId('read').textContent).toBe('data')
  })
})
