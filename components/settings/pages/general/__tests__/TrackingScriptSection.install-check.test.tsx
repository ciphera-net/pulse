import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { InstallCheckState } from '@/lib/api/install-check'

const perm = vi.hoisted(() => ({ canEdit: true }))
const api = vi.hoisted(() => ({ get: vi.fn(), start: vi.fn() }))

vi.mock('@/lib/auth/permissions', () => ({ useCan: () => perm.canEdit }))
vi.mock('@/lib/api/install-check', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/install-check')>()),
  getInstallCheck: api.get,
  startInstallCheck: api.start,
}))
vi.mock('@/lib/swr/dashboard', () => ({
  useInstallStatus: () => ({ data: { install_status: 'active', last_event_at: new Date().toISOString() }, error: undefined, mutate: vi.fn() }),
  useIngestHealth: () => ({ data: undefined }),
}))
vi.mock('@/lib/api/sites', () => ({ setSiteFramework: vi.fn() }))
vi.mock('@/components/sites/PlatformPicker', () => ({ PlatformPicker: () => null }))
vi.mock('@/components/ui/CopyBlock', () => ({ CopyBlock: ({ code }: { code: string }) => <div data-testid="script-code">{code}</div> }))
vi.mock('@ciphera-net/facet', () => ({
  cn: (...a: unknown[]) => a.filter(Boolean).join(' '),
  Button: ({ children, onClick, disabled }: { children: React.ReactNode; onClick?: () => void; disabled?: boolean }) => (
    <button type="button" onClick={onClick} disabled={disabled}>
      {children}
    </button>
  ),
  toast: { success: vi.fn(), error: vi.fn() },
  // A code framework's file asks its question with a switcher (components/sites/InstallFile.tsx).
  Switcher: () => null,
}))

import { toast } from '@ciphera-net/facet'
import { ApiError } from '@/lib/api/client'
import { InstallCheckLimitError } from '@/lib/api/install-check'
import { TrackingScriptSection } from '../TrackingScriptSection'

function mount(props: { siteKey?: string; framework?: string } = {}) {
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <TrackingScriptSection
        siteId="s1"
        domain="example.com"
        siteKey={props.siteKey}
        framework={props.framework ?? 'nextjs'}
        onFrameworkSaved={() => {}}
      />
    </SWRConfig>,
  )
}

const csp: InstallCheckState = {
  status: 'done',
  finished_at: new Date().toISOString(),
  passed: false,
  steps: [
    { key: 'page', state: 'pass', status: 200, ms: 300 },
    { key: 'tag', state: 'pass' },
    { key: 'script', state: 'fail', cause: 'blocked_csp' },
    { key: 'visit', state: 'skipped' },
  ],
}

beforeEach(() => {
  perm.canEdit = true
  api.get.mockReset()
  api.start.mockReset()
})

describe('the install check on Tracking script', () => {
  it('offers no button to someone who cannot edit the site', async () => {
    perm.canEdit = false
    api.get.mockResolvedValue({ status: 'none' })
    mount()
    await act(async () => {})
    expect(screen.queryByRole('button', { name: 'Check now' })).toBeNull()
  })

  it('runs a check and shows its steps', async () => {
    api.get.mockResolvedValue({ status: 'none' })
    api.start.mockResolvedValue({ status: 'running', started_at: new Date().toISOString() })
    mount()
    const button = await screen.findByRole('button', { name: 'Check now' })
    fireEvent.click(button)
    expect(await screen.findByText('Opening example.com in a test browser. This takes about 20 seconds.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Checking…' })).toHaveProperty('disabled', true)
    expect(api.start).toHaveBeenCalledWith('s1')
  })

  it('shows a failed check and opens the script with its directives', async () => {
    api.get.mockResolvedValue(csp)
    mount()
    expect(await screen.findByText("Your site's Content Security Policy blocks js.ciphera.net. Add the two directives below to it.")).toBeTruthy()
    expect(screen.getByText('Not checked')).toBeTruthy()
    expect(screen.getByText('How to fix it')).toBeTruthy()
    await waitFor(() => expect(screen.getByTestId('script-code')).toBeTruthy())
    expect(document.querySelector('[data-install-check-step="script"]')?.getAttribute('data-tone')).toBe('fail')
  })
})

// R294 (12-12-2026): a site starts at most 30 checks an hour, counted on the server. Past it a start is refused with the
// time to wait, which is a wait, never a failure.
describe('the install check past its limit', () => {
  beforeEach(() => vi.mocked(toast.error).mockClear())

  it('keeps the latest check, holds "Check now" and says when it can run again, with no failure said', async () => {
    api.get.mockResolvedValue(csp)
    api.start.mockRejectedValue(new InstallCheckLimitError(1441))
    mount()
    fireEvent.click(await screen.findByRole('button', { name: 'Check now' }))
    expect(await screen.findByText('You can check again in 25 minutes.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Check now' })).toHaveProperty('disabled', true)
    // The latest check is still the one on screen.
    expect(screen.getByText("Your site's Content Security Policy blocks js.ciphera.net. Add the two directives below to it.")).toBeTruthy()
    expect(document.querySelector('[data-install-check-step="script"]')?.getAttribute('data-tone')).toBe('fail')
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('counts the wait down, and frees the button when it ends', async () => {
    vi.useFakeTimers()
    try {
      api.get.mockResolvedValue({ status: 'none' })
      api.start.mockRejectedValue(new InstallCheckLimitError(90))
      mount()
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0)
      })
      fireEvent.click(screen.getByRole('button', { name: 'Check now' }))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0)
      })
      // With no check run yet, the line stands alone.
      expect(screen.getByText('You can check again in 2 minutes.')).toBeTruthy()
      expect(screen.getByRole('button', { name: 'Check now' })).toHaveProperty('disabled', true)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(31_000)
      })
      expect(screen.getByText('You can check again in a minute.')).toBeTruthy()
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000)
      })
      expect(screen.queryByText(/You can check again/)).toBeNull()
      expect(screen.getByRole('button', { name: 'Check now' })).toHaveProperty('disabled', false)
    } finally {
      vi.useRealTimers()
    }
  })

  it("keeps today's answer to a 429 that is not the limit: the failure is said and the button stays free", async () => {
    api.get.mockResolvedValue({ status: 'none' })
    api.start.mockRejectedValue(new ApiError('Too many requests', 429, { error: 'rate_limited' }))
    mount()
    fireEvent.click(await screen.findByRole('button', { name: 'Check now' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Couldn't start the check. Try again."))
    expect(screen.queryByText(/You can check again/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Check now' })).toHaveProperty('disabled', false)
  })
})

// Tracker v1.12.0 (04-12-2026): the script shown here carries the site's own key, in the plain tag and in a
// platform's own wiring alike. A site whose key the page does not have gets the script without one.
describe("the site's key in the script shown on Tracking script", () => {
  const KEY = '90a89df27dc1d0fd'
  const shown = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Show script' }))
    return screen.getByTestId('script-code').textContent ?? ''
  }

  it('writes the key into the plain tag', async () => {
    api.get.mockResolvedValue({ status: 'none' })
    mount({ siteKey: KEY, framework: '' })
    expect(await shown()).toBe(
      '<script defer data-domain="example.com" data-site-key="90a89df27dc1d0fd" src="https://js.ciphera.net/script.js"></script>',
    )
  })

  it("writes the key once into a platform's own wiring", async () => {
    api.get.mockResolvedValue({ status: 'none' })
    mount({ siteKey: KEY, framework: 'nextjs' })
    fireEvent.click(await screen.findByRole('button', { name: 'Show script' }))
    // A code framework shows its file first (TrackingScriptSection.file.test.tsx); its own wiring is the layout steps.
    fireEvent.click(screen.getByRole('button', { name: 'Add the tag to your layout yourself' }))
    const text = screen.getByTestId('script-code').textContent ?? ''
    expect(text).not.toMatch(/^<script defer data-domain/)
    expect(text.split(KEY)).toHaveLength(2)
  })

  it('shows the script without a key when the page has none', async () => {
    api.get.mockResolvedValue({ status: 'none' })
    mount({ framework: '' })
    expect(await shown()).toBe('<script defer data-domain="example.com" src="https://js.ciphera.net/script.js"></script>')
  })
})
