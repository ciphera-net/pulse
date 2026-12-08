import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { UptimeCheck, UptimeMaintenanceWindow } from '@/lib/api/uptime'
import { checkListRows } from '../Blocks'
import { MAINT_INK } from '../maintenance'
import { Maintenance, MaintenanceList, maintenanceRows, type MaintenanceCtx } from '../MaintenanceList'
import type { CheckModel } from '../model'
import { INK, checkCause, checkInk } from '../status'

// The check's Maintenance tab (beta uptime-module, phase 5; round 8). What this pins:
//   - work going on says Now and until when; a coming window its day, and how it repeats with its times; every time in
//     the site's zone, as the popup takes it;
//   - a window still to come or going on opens its popup for a member who may change it; a window done for good, or
//     any window for a member who may not, opens nothing;
//   - an empty list says nothing is planned and offers Plan maintenance only to a member who may plan; a failed read
//     says so; a read on its way draws the list's skeleton, never "nothing planned".

const TZ = 'Europe/Brussels'
function win(over: Partial<UptimeMaintenanceWindow>): UptimeMaintenanceWindow {
  return {
    id: 'w1', site_id: 'site-1', name: 'Database upgrade', starts_at: '2026-12-08T05:00:00Z', ends_at: '2026-12-08T05:15:00Z',
    repeats: 'once', monitor_ids: ['m1'], notice_on: false, notice_look: 'top', notice_text: '', notice_link: false,
    ended_occurrence: null, ended_early_at: null, created_at: '', updated_at: '',
    now: null, next: null, last: null, occurrences: [], ...over,
  }
}

describe('the Maintenance tab\'s rows', () => {
  const going = win({ id: 'going', name: 'Server move', now: { start: '2026-12-09T11:00:00Z', end: '2026-12-09T12:00:00Z' } })
  const weekly = win({ id: 'weekly', name: 'Weekly deploy', repeats: 'weekly', next: { start: '2026-12-15T05:00:00Z', end: '2026-12-15T05:15:00Z' } })
  const done = win({ id: 'done', name: 'Payment provider switch', last: { start: '2026-11-27T00:00:00Z', end: '2026-11-27T01:00:00Z' } })

  it('says the work going on, then what is coming, then what is done, each in the site\'s time', () => {
    const rows = maintenanceRows([done, weekly, going], 'm1', TZ, vi.fn())
    expect(rows.map((r) => [r.name, ...r.shown, r.change])).toEqual([
      ['Server move', 'Now', '60 m', 'until 13:00'],
      ['Weekly deploy', '15/12', '15 m', 'Tuesdays, 06:00 to 06:15'],
      ['Payment provider switch', '27/11', '60 m', '01:00 to 02:00'],
    ])
  })

  it('opens a window still to come or going on for a member who may change it, and nothing else', () => {
    const open = vi.fn()
    const rows = maintenanceRows([going, weekly, done], 'm1', TZ, open)
    expect(rows.map((r) => !!r.onPress)).toEqual([true, true, false])
    rows[1].onPress?.()
    expect(open).toHaveBeenCalledWith('weekly')
    expect(maintenanceRows([going, weekly], 'm1', TZ, null).map((r) => !!r.onPress)).toEqual([false, false])
  })
})

describe('a check kept as planned work', () => {
  it('is neither up nor down: its own dot, and its cause said as during planned work', () => {
    expect(checkInk('maintenance')).toBe(MAINT_INK.now)
    expect([checkInk('up'), checkInk('down'), checkInk('inconclusive')]).toEqual([INK.up, INK.down, INK.unseen])
    expect(checkCause('maintenance', 'Timed out after 30 s')).toBe('Timed out after 30 s, during planned work')
    expect(checkCause('maintenance', null)).toBe('During planned work')
    expect(checkCause('down', 'Connection refused')).toBe('Connection refused')
  })

  it('reads so in the Checks tab', () => {
    const check = (id: string, status: UptimeCheck['status'], effective: UptimeCheck['effective_status'], error: string | null): UptimeCheck => ({
      id, monitor_id: 'm1', status, effective_status: effective, response_time_ms: 120, status_code: status === 'up' ? 200 : 503, error_message: error, checked_at: '2026-12-08T11:00:00Z',
    })
    const model = { monitor: { timeout_seconds: 30 }, checks: [check('c1', 'down', 'maintenance', 'HTTP 503'), check('c2', 'up', 'up', null)] } as unknown as CheckModel
    const rows = checkListRows(model, TZ)
    expect(rows[0].change).toMatch(/, during planned work$/)
    expect(rows[1].change).toBeUndefined()
  })
})

describe('the Maintenance tab\'s states', () => {
  const show = (ctx: Partial<MaintenanceCtx>) => render(
    <Maintenance.Provider value={{ windows: [], failed: false, tz: TZ, open: null, plan: null, ...ctx }}>
      <MaintenanceList head={<span>tabs</span>} checkId="m1" />
    </Maintenance.Provider>,
  )

  it('says nothing is planned, and offers Plan maintenance only to a member who may plan', () => {
    const plan = vi.fn()
    const { unmount } = show({ plan })
    expect(screen.getByText('Nothing is planned for this check.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Plan maintenance' }))
    expect(plan).toHaveBeenCalled()
    unmount()
    show({ plan: null })
    expect(screen.getByText('Nothing is planned for this check.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Plan maintenance' })).toBeNull()
  })

  it('says a failed read failed, and draws a read on its way as the list\'s skeleton', () => {
    const { unmount } = show({ windows: undefined, failed: true })
    expect(screen.getByText("Couldn't load the planned work. Try again in a moment.")).toBeTruthy()
    unmount()
    show({ windows: undefined, failed: false })
    expect(screen.queryByText('Nothing is planned for this check.')).toBeNull()
    expect(screen.queryByText("Couldn't load the planned work. Try again in a moment.")).toBeNull()
  })

  it('draws a window covering the check as a row, and leaves out one that does not', () => {
    show({ windows: [win({ id: 'mine', next: { start: '2026-12-15T05:00:00Z', end: '2026-12-15T05:15:00Z' } }), win({ id: 'other', monitor_ids: ['m2'], next: { start: '2026-12-15T05:00:00Z', end: '2026-12-15T05:15:00Z' } })] })
    expect(document.querySelector('[data-uptime-row="mine"]')).toBeTruthy()
    expect(document.querySelector('[data-uptime-row="other"]')).toBeNull()
  })
})
