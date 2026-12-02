import { describe, it, expect } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { beginTeamSwitch, isTeamSwitchPending, useTeamSwitchPending } from '@/lib/auth/teamSwitchPending'

// The signal Your Sites reads so it makes no redirect from the team being left (02-12-2026,
// Pulse/docs/audits/01-12-2026-dashboard-error-after-team-switch.md, "02-12").
describe('teamSwitchPending', () => {
  it('is up from begin until the returned end, and ending twice lowers it once', () => {
    expect(isTeamSwitchPending()).toBe(false)
    const end = beginTeamSwitch()
    expect(isTeamSwitchPending()).toBe(true)
    end()
    expect(isTeamSwitchPending()).toBe(false)
    const other = beginTeamSwitch()
    end() // the first switch's end again: must not lower the second one
    expect(isTeamSwitchPending()).toBe(true)
    other()
    expect(isTeamSwitchPending()).toBe(false)
  })

  it('stays up while two switches overlap, until the last one ends', () => {
    const first = beginTeamSwitch()
    const second = beginTeamSwitch()
    first()
    expect(isTeamSwitchPending()).toBe(true)
    second()
    expect(isTeamSwitchPending()).toBe(false)
  })

  it('re-renders a reader when a switch starts and ends', () => {
    const { result } = renderHook(() => useTeamSwitchPending())
    expect(result.current).toBe(false)
    let end = () => {}
    act(() => { end = beginTeamSwitch() })
    expect(result.current).toBe(true)
    act(() => { end() })
    expect(result.current).toBe(false)
  })
})
