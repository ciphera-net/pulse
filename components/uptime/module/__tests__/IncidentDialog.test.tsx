import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { UptimeCheck, UptimeCheckSeen } from '@/lib/api/uptime'
import { formatSiteDay } from '@/lib/utils/siteTime'

// The incident popup's two shapes (beta uptime-module). What this pins:
//   - a heartbeat's incident (phase 3, round 7) says what happened in one sentence, then what was expected of the job
//     and when it called: the last call before (the newest call in the interval and grace before it began), the next
//     call (when it ended) and the address its job calls; then the calls around it, each with how late it came after
//     the one before plus the interval, and each look that found none as "No call". None of a request's blocks.
//   - any other check's incident frames the picture of the page it got with its address, Geneva and the time.

vi.mock('@/components/ui/dialog', () => ({
  Dialog: ({ children, open }: { children: React.ReactNode; open: boolean }) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children }: { children: React.ReactNode }) => <div data-testid="dialog-content">{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
}))

const checks = { value: [] as UptimeCheck[] }
const seen = { value: undefined as UptimeCheckSeen | undefined }
vi.mock('@/components/uptime/module/reads', () => ({
  // The server's window read: the checks made from `from` up to `to`, oldest first.
  useChecksBetween: (_site: string, _monitor: string, from: string | null, to: string | null) => ({
    data: { checks: checks.value.filter((c) => Date.parse(c.checked_at) >= Date.parse(from ?? '') && Date.parse(c.checked_at) < Date.parse(to ?? '')), more: false },
    error: undefined,
  }),
  useCheckSeen: () => ({ data: seen.value }),
}))

import { IncidentDialog, type IncidentOf } from '../IncidentDialog'

const ZONE = 'Europe/Brussels'
const check = (id: string, at: string, status: 'up' | 'down', error: string | null = null): UptimeCheck => ({
  id, monitor_id: 'hb', status, response_time_ms: null, status_code: null, error_message: error, checked_at: at,
})
const MISSED = 'no ping: expected every 86400 s, at most 900 s late'

beforeEach(() => {
  checks.value = []
  seen.value = undefined
})

describe('a heartbeat\'s incident', () => {
  // A nightly job that called at 02:30 (Brussels) on 5, 6 and 7 December (the 7th three minutes late), missed the
  // 8th (the checker found it overdue at 02:48, the 7th's call plus a day and 15 minutes), then called at 04:10.
  beforeEach(() => {
    checks.value = [
      check('c5', '2026-12-05T01:30:00Z', 'up'),
      check('c6', '2026-12-06T01:30:40Z', 'up'),
      check('c7', '2026-12-07T01:33:40Z', 'up'),
      check('c8', '2026-12-08T01:48:40Z', 'down', MISSED),
      check('c9', '2026-12-08T03:10:00Z', 'up'),
    ]
  })
  const of: IncidentOf = {
    episode: { id: 'i1', kind: 'down', start: new Date('2026-12-08T01:48:40Z'), end: new Date('2026-12-08T03:10:00Z'), error: MISSED, code: null, checks: 1 },
    checkName: 'Nightly backup', checkKind: 'heartbeat', monitorId: 'hb', timeoutSeconds: 30, target: 'a call from your job',
    heartbeat: { every: 86400, grace: 900, address: 'https://pulse-api.test/heartbeat/0123456789abcdef0123456789abcdef' },
  }
  const fact = (k: string) => document.querySelector(`[data-heartbeat-fact="${k}"] dd`)?.textContent

  it('says what happened, then what was expected of the job and when it called', () => {
    render(<IncidentDialog siteId="site-1" of={of} zone={ZONE} now={Date.parse('2026-12-08T12:00:00Z')} onClose={() => {}} />)
    expect(screen.getByRole('heading', { name: 'No call came in time' })).toBeTruthy()
    expect(screen.getByText('What happened')).toBeTruthy()
    expect(document.querySelector('[data-seen-plain]')?.textContent).toBe('No call came in by 02:48, the end of the time it may be late by, so Pulse counted the job as down until the next call.')
    expect(fact('Expected')).toBe('A call every day')
    expect(fact('May be late by')).toBe('15 minutes')
    expect(fact('Last call before')).toBe(`${formatSiteDay('2026-12-07T01:33:40Z', ZONE)} at 02:33`)
    expect(fact('Next call')).toBe(`${formatSiteDay('2026-12-08T03:10:00Z', ZONE)} at 04:10`)
    expect(fact('Your job calls')).toBe('https://pulse-api.test/heartbeat/0123456789abcdef0123456789abcdef')
    // A request's blocks have nothing to show for a heartbeat.
    expect(document.querySelector('[data-uptime-block="minutes"]')).toBeNull()
    expect(screen.queryByText('What the checker saw')).toBeNull()
    expect(screen.queryByText('Checks during it')).toBeNull()
  })

  // MUST FAIL ON: lateness counted from the incident instead of the call before; a missed look shown as a call.
  it('lists the calls around it, how late each came, and the look that found none', () => {
    render(<IncidentDialog siteId="site-1" of={of} zone={ZONE} now={Date.parse('2026-12-08T12:00:00Z')} onClose={() => {}} />)
    expect(screen.getByText('Calls around it')).toBeTruthy()
    const rows = [...document.querySelectorAll('[data-uptime-row]')].map((r) => r.getAttribute('data-uptime-row'))
    expect(rows).toEqual(['c5', 'c6', 'c7', 'c8', 'c9'])
    const text = (id: string) => document.querySelector(`[data-uptime-row="${id}"]`)?.textContent ?? ''
    expect(text('c5')).toContain('02:30')
    expect(text('c5')).toContain('—')
    expect(text('c6')).toContain('On time')
    expect(text('c7')).toContain('3 m')
    expect(text('c8')).toContain('No call')
    expect(text('c9')).toContain('04:10')
    expect(text('c9')).toContain('1 h 36 m')
  })

  it('says the job counts as down, and no next call, while it goes on', () => {
    render(<IncidentDialog siteId="site-1" of={{ ...of, episode: { ...of.episode, end: null } }} zone={ZONE} now={Date.parse('2026-12-08T02:30:00Z')} onClose={() => {}} />)
    expect(document.querySelector('[data-seen-plain]')?.textContent).toContain('so Pulse counts the job as down until the next call.')
    expect(fact('Next call')).toBe('None yet')
  })
})

describe('a page check\'s incident', () => {
  it('frames the picture of the page it got with its address, Geneva and the time it began', () => {
    checks.value = [{ ...check('p1', '2026-12-08T13:02:00Z', 'down', 'unexpected status code: 502 (expected 200)'), status_code: 502 }]
    seen.value = {
      check_id: 'p1', steps: [{ step: 'wait', ms: 80 }], status_line: 'HTTP/1.1 502 Bad Gateway', headers: [], body: '', body_cut: false,
      picture: 'data:image/webp;base64,UklGRg==', picture_width: 1350, picture_height: 940,
    }
    const of: IncidentOf = {
      episode: { id: 'i2', kind: 'down', start: new Date('2026-12-08T13:02:00Z'), end: null, error: 'unexpected status code: 502 (expected 200)', code: 502, checks: 3 },
      checkName: 'Checkout', checkKind: 'page', monitorId: 'm1', timeoutSeconds: 30, target: 'https://example.com/checkout',
    }
    render(<IncidentDialog siteId="site-1" of={of} zone={ZONE} now={Date.parse('2026-12-08T13:30:00Z')} onClose={() => {}} />)
    expect(document.querySelector('[data-seen-picture] figcaption')?.textContent).toBe('https://example.com/checkoutGeneva, 14:02')
    expect(screen.queryByText('What happened')).toBeNull()
  })
})
