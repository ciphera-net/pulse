import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

// pulse#758: the event-step suggestion list was clipped to the step's box
// because the step's animation wrapper carried a permanent overflow-hidden.
// The wrapper may clip only while its height animates.

// framer-motion, with the animation props forwarded as data attributes so the
// clip contract (initial/exit hidden, animate ends visible) is assertable.
// ⚠️ The module object must not expose a callable `then` (a bare Proxy hangs
// vitest's dynamic import as a never-resolving thenable) — hence the guard.
vi.mock('framer-motion', () => ({
  motion: new Proxy(
    {},
    {
      get: (_t, prop) => {
        if (prop === 'then') return undefined
        return ({ children, className, initial, animate, exit }: any) => (
          <div
            className={className}
            data-motion="wrapper"
            data-initial={JSON.stringify(initial ?? null)}
            data-animate={JSON.stringify(animate ?? null)}
            data-exit={JSON.stringify(exit ?? null)}
          >
            {children}
          </div>
        )
      },
    },
  ),
  AnimatePresence: ({ children }: any) => <>{children}</>,
}))
vi.mock('@/components/ui/dialog', () => ({
  Dialog: ({ children }: any) => <div data-testid="dialog">{children}</div>,
  DialogContent: ({ children }: any) => <div data-testid="dialog-content">{children}</div>,
  DialogTitle: ({ children }: any) => <h2>{children}</h2>,
}))
vi.mock('@/components/dashboard/MetricInfoTip', () => ({ TermInfoTip: () => null }))
vi.mock('@/lib/api/stats', () => ({
  getTopPages: vi.fn(async () => []),
  getGoalStats: vi.fn(async () => [
    { event_name: 'pulse_click', display_name: null, count: 2374 },
    { event_name: 'signup', display_name: 'Signup', count: 12 },
  ]),
}))
vi.mock('@/lib/api/funnels', () => ({ previewFunnel: vi.fn(async () => null) }))

import FunnelModal from '@/components/funnels/FunnelModal'
import { getTopPages, getGoalStats } from '@/lib/api/stats'

describe('funnel step suggestion list', () => {
  it('is not clipped by the step wrapper, which clips only while its height animates', { timeout: 20_000 }, async () => {
    render(
      <FunnelModal
        isOpen
        onClose={() => {}}
        onSubmit={async () => {}}
        siteId="site-1"
        prefill={{ name: 'f', steps: [
          { name: 'Step 1', value: '/', type: 'exact' },
          { name: 'Step 2', value: '', type: 'exact', category: 'event' },
        ] } as any}
      />,
    )

    // Wait for the step rows themselves (the facet segmented control's layout
    // effects run first); a fixed sleep flaked under full-suite load.
    await screen.findByRole('radiogroup', { name: 'Step 2 type' }, { timeout: 10_000 })
    const input = await screen.findByLabelText('Step 2 event', {}, { timeout: 10_000 })
    fireEvent.focus(input)
    // The same 10 s as the waits above: the default 1 s failed under full-suite load.
    const list = await screen.findByRole('listbox', { name: 'Step 2 event suggestions' }, { timeout: 10_000 })
    await waitFor(() => expect(screen.getByRole('option', { name: /pulse_click/ })).toBeTruthy(), { timeout: 10_000 })
    // Suggestions come from the per-card routes (/pages, /goals/stats), 50 rows over 30 days.
    expect(getTopPages).toHaveBeenCalledWith('site-1', expect.any(String), expect.any(String), 50)
    expect(getGoalStats).toHaveBeenCalledWith('site-1', expect.any(String), expect.any(String), 50)

    // No ancestor between the list and the dialog content clips it.
    const content = screen.getByTestId('dialog-content')
    for (let el = list.parentElement; el && el !== content; el = el.parentElement) {
      expect(el.className.split(/\s+/)).not.toContain('overflow-hidden')
      expect(el.style.overflow).not.toBe('hidden')
    }

    // The step's animation wrapper clips during enter/exit and ends visible.
    const wrapper = list.closest('[data-motion="wrapper"]') as HTMLElement
    expect(wrapper).toBeTruthy()
    expect(JSON.parse(wrapper.dataset.initial!)).toMatchObject({ height: 0, overflow: 'hidden' })
    expect(JSON.parse(wrapper.dataset.exit!)).toMatchObject({ height: 0, overflow: 'hidden' })
    expect(JSON.parse(wrapper.dataset.animate!)).toMatchObject({ height: 'auto', transitionEnd: { overflow: 'visible' } })
  })
})
