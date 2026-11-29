import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, waitFor, act } from '@testing-library/react'
import { SWRConfig, type KeyedMutator } from 'swr'
import { useInstallStatus } from '@/lib/swr/dashboard'
import type { InstallStatusResponse } from '@/lib/api/sites'

/**
 * PUL-101. The sign-up funnel on Pulse's own site counts `site_first_data`. Every screen that waits
 * for a site's first event reads it through useInstallStatus (the setup screens, the dashboard's
 * install banner, Settings → General, the script setup block), so the hook is where the change is
 * seen. This drives the REAL swr through the hook, against a mocked install-status endpoint:
 *
 *  - a site answered with no event and then with one sends the event once, however often it is
 *    read after that;
 *  - a site that already had data when first read never sends it;
 *  - two screens holding the hook for one site still send it once.
 *
 * window.pulse is a mock: the real script refuses automated browsers (navigator.webdriver), which
 * is why this is a unit test. Each case uses its own site id, because the "already counted" memory
 * lives for the page, as it does in the app.
 */

const endpoint = vi.hoisted(() => ({ answer: null as InstallStatusResponse | null }))
vi.mock('@/lib/api/sites', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@/lib/api/sites')>()
  return { ...mod, getInstallStatus: async () => endpoint.answer }
})

const WAITING: InstallStatusResponse = { install_status: 'never_installed', first_event_at: null, last_event_at: null }
const FIRST_EVENT: InstallStatusResponse = {
  install_status: 'active',
  first_event_at: '2026-11-29T20:40:00Z',
  last_event_at: '2026-11-29T20:40:00Z',
}

const track = vi.fn()
const mutators: Array<KeyedMutator<InstallStatusResponse>> = []

function Screen({ siteId }: { siteId: string }) {
  const { data, mutate } = useInstallStatus(siteId, { poll: true })
  mutators.push(mutate)
  return <p data-testid={`status-${siteId}`}>{data?.install_status ?? 'unknown'}</p>
}

const isolated = (children: React.ReactNode) => (
  <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>
)

async function answer(next: InstallStatusResponse) {
  endpoint.answer = next
  await act(async () => {
    await mutators[mutators.length - 1]()
  })
}

beforeEach(() => {
  track.mockClear()
  mutators.length = 0
  ;(window as unknown as { pulse: unknown }).pulse = { track, cleanPath: () => '/' }
})

afterEach(() => {
  delete (window as unknown as { pulse?: unknown }).pulse
})

describe('useInstallStatus feeds the first-data event', () => {
  it('sends it once when a waiting site gets its first event', async () => {
    endpoint.answer = WAITING
    const { getByTestId, unmount } = render(isolated(<Screen siteId="pul101-waits" />))
    await waitFor(() => expect(getByTestId('status-pul101-waits').textContent).toBe('never_installed'))
    expect(track).not.toHaveBeenCalled()

    await answer(FIRST_EVENT)
    await waitFor(() => expect(getByTestId('status-pul101-waits').textContent).toBe('active'))
    expect(track).toHaveBeenCalledTimes(1)
    expect(track).toHaveBeenCalledWith('site_first_data', undefined, undefined)

    await answer({ ...FIRST_EVENT, last_event_at: '2026-11-29T20:41:00Z' })
    expect(track).toHaveBeenCalledTimes(1)
    unmount()
  })

  it('never sends it for a site that already had data', async () => {
    endpoint.answer = FIRST_EVENT
    const { getByTestId, unmount } = render(isolated(<Screen siteId="pul101-had-data" />))
    await waitFor(() => expect(getByTestId('status-pul101-had-data').textContent).toBe('active'))
    await answer({ ...FIRST_EVENT, last_event_at: '2026-11-29T20:42:00Z' })
    expect(track).not.toHaveBeenCalled()
    unmount()
  })

  it('sends it once when two screens hold the hook for the same site', async () => {
    endpoint.answer = WAITING
    const { unmount } = render(
      isolated(
        <>
          <Screen siteId="pul101-two-screens" />
          <Screen siteId="pul101-two-screens" />
        </>,
      ),
    )
    await waitFor(() =>
      expect(document.querySelectorAll('[data-testid="status-pul101-two-screens"]')[1].textContent).toBe(
        'never_installed',
      ),
    )
    await answer(FIRST_EVENT)
    await waitFor(() =>
      expect(document.querySelectorAll('[data-testid="status-pul101-two-screens"]')[0].textContent).toBe('active'),
    )
    expect(track).toHaveBeenCalledTimes(1)
    unmount()
  })
})
