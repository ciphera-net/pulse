import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { LOOK_EVERY_S, MAX_LOOKS, seenFrom, useSetupFlow } from '../state'

// The setup flow's state (the flow plan, section 7.1). The router is a stand-in that records where the hook sends
// the page; the check is a counter, so a look is a call.
let search = new URLSearchParams()
const replace = vi.fn((to: string) => {
  search = new URLSearchParams(to.split('?')[1] ?? '')
})
vi.mock('next/navigation', () => ({
  useSearchParams: () => search,
  useRouter: () => ({ replace }),
  usePathname: () => '/setup/install',
}))

const waiting = { install_status: 'never_installed' as const, first_event_at: null, last_event_at: null, seen_on: [] }
const active = { ...waiting, install_status: 'active' as const }
// The dashboard's data window (R295): none yet, one with the site's own history, one from an import.
const refresh = () => Promise.resolve(undefined)
const noHistory = { window: null, failed: false, refresh }
const stored = { window: { from: '2026-12-12', through: '2026-12-12', from_reason: 'first_data' as const }, failed: false, refresh }

function setup(over: Partial<Parameters<typeof useSetupFlow>[0]> = {}) {
  const run = vi.fn()
  const props = { status: waiting, history: noHistory, check: undefined, checking: false, run, limit: null, detectedId: 'nextjs', canCheck: true, ...over }
  const hook = renderHook((p: typeof props) => useSetupFlow(p), { initialProps: props })
  return { run, hook, props }
}

beforeEach(() => {
  search = new URLSearchParams()
  replace.mockClear()
  vi.useFakeTimers()
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('seenFrom', () => {
  it('reads a local and another address', () => {
    expect(seenFrom([{ host: 'localhost', kind: 'local' }, { host: 'staging.example.org', kind: 'other' }])).toEqual({ local: true, other: 'staging.example.org' })
  })
  it('keeps the first other address, the latest by the server\'s order', () => {
    expect(seenFrom([{ host: 'a.example', kind: 'other' }, { host: 'b.example', kind: 'other' }])?.other).toBe('a.example')
  })
  it('says nothing was seen for an empty list, and unknown for null or another shape', () => {
    expect(seenFrom([])).toEqual({ local: false, other: null })
    expect(seenFrom(null)).toBeNull()
    expect(seenFrom(undefined)).toBeNull()
    expect(seenFrom({ host: 'x' })).toBeNull()
  })
  it('leaves out an entry that is not one', () => {
    expect(seenFrom([null, 'x', { host: 7, kind: 'other' }, { host: 'x.example', kind: 'nearby' }])).toEqual({ local: false, other: null })
  })
})

describe('the answer and the platform', () => {
  it('asks while the address names no answer, and keeps an answer in the address', () => {
    const { hook } = setup()
    expect(hook.result.current.route).toBeNull()
    act(() => hook.result.current.setRoute('assistant'))
    expect(replace).toHaveBeenLastCalledWith('/setup/install?route=assistant')
  })
  it('steps for what Pulse found, until another platform is picked; the found one leaves the address', () => {
    const { hook } = setup()
    expect(hook.result.current.platform?.id).toBe('nextjs')
    act(() => hook.result.current.setPlatform('wordpress'))
    expect(replace).toHaveBeenLastCalledWith('/setup/install?platform=wordpress')
    act(() => hook.result.current.setPlatform('nextjs'))
    expect(replace).toHaveBeenLastCalledWith('/setup/install')
  })
  it('has no platform when Pulse found none and none is picked', () => {
    const { hook } = setup({ detectedId: null })
    expect(hook.result.current.platform).toBeNull()
  })
  it('tells the caller which platform was picked, the found one included, and nothing for an empty pick', () => {
    const onPlatform = vi.fn()
    const { hook } = setup({ onPlatform })
    act(() => hook.result.current.setPlatform('wordpress'))
    act(() => hook.result.current.setPlatform('nextjs'))
    act(() => hook.result.current.setPlatform(''))
    expect(onPlatform.mock.calls).toEqual([['wordpress'], ['nextjs']])
  })
})

describe('the looks by itself', () => {
  it('look once on arrival at an answer, then once a minute', () => {
    search = new URLSearchParams('route=self')
    const { run } = setup()
    act(() => void vi.advanceTimersByTime(0))
    expect(run).toHaveBeenCalledTimes(1)
    act(() => void vi.advanceTimersByTime((LOOK_EVERY_S - 1) * 1000))
    expect(run).toHaveBeenCalledTimes(1)
    act(() => void vi.advanceTimersByTime(1000))
    expect(run).toHaveBeenCalledTimes(2)
  })
  it('do not look while the question is asked', () => {
    const { run } = setup()
    act(() => void vi.advanceTimersByTime(5 * LOOK_EVERY_S * 1000))
    expect(run).not.toHaveBeenCalled()
  })
  it('do not look while the tab is hidden', () => {
    search = new URLSearchParams('route=self')
    const { run } = setup()
    act(() => void vi.advanceTimersByTime(0))
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    act(() => void vi.advanceTimersByTime(5 * LOOK_EVERY_S * 1000))
    expect(run).toHaveBeenCalledTimes(1)
  })
  it(`stop after ${MAX_LOOKS}`, () => {
    search = new URLSearchParams('route=self')
    const { run, hook } = setup()
    act(() => void vi.advanceTimersByTime(0))
    act(() => void vi.advanceTimersByTime(3 * MAX_LOOKS * LOOK_EVERY_S * 1000))
    expect(run).toHaveBeenCalledTimes(MAX_LOOKS)
    expect(hook.result.current.nextLook).toBeNull()
    // And no timer is left running for the rest of the visit.
    expect(vi.getTimerCount()).toBe(0)
    // "Look now" still looks, and shows no countdown that nothing would count down.
    act(() => hook.result.current.look())
    expect(run).toHaveBeenCalledTimes(MAX_LOOKS + 1)
    expect(hook.result.current.nextLook).toBeNull()
  })
  it('stop once the first visit is in', () => {
    search = new URLSearchParams('route=self')
    const { run, hook, props } = setup()
    act(() => void vi.advanceTimersByTime(0))
    hook.rerender({ ...props, status: active, history: stored })
    expect(hook.result.current.live).toBe(true)
    act(() => void vi.advanceTimersByTime(5 * LOOK_EVERY_S * 1000))
    expect(run).toHaveBeenCalledTimes(1)
    expect(hook.result.current.nextLook).toBeNull()
  })
  it('never look for a person who may not start a check', () => {
    search = new URLSearchParams('route=self')
    const { run } = setup({ canCheck: false })
    act(() => void vi.advanceTimersByTime(5 * LOOK_EVERY_S * 1000))
    expect(run).not.toHaveBeenCalled()
  })
  it('do not start a look while a check runs', () => {
    search = new URLSearchParams('route=self')
    const { run } = setup({ checking: true })
    act(() => void vi.advanceTimersByTime(3 * LOOK_EVERY_S * 1000))
    expect(run).not.toHaveBeenCalled()
  })
  it('"Look now" looks at once, and the next look by itself is a full minute after it', () => {
    search = new URLSearchParams('route=self')
    const { run, hook } = setup()
    act(() => void vi.advanceTimersByTime(0))
    act(() => void vi.advanceTimersByTime(30 * 1000))
    act(() => hook.result.current.look())
    expect(run).toHaveBeenCalledTimes(2)
    expect(hook.result.current.nextLook).toBe(LOOK_EVERY_S)
    act(() => void vi.advanceTimersByTime((LOOK_EVERY_S - 1) * 1000))
    expect(run).toHaveBeenCalledTimes(2)
    act(() => void vi.advanceTimersByTime(1000))
    expect(run).toHaveBeenCalledTimes(3)
  })
  it('"Look now" starts nothing while a check runs', () => {
    search = new URLSearchParams('route=self')
    const { run, hook } = setup({ checking: true })
    act(() => hook.result.current.look())
    expect(run).not.toHaveBeenCalled()
    expect(hook.result.current.asked).toBe(false)
  })
  it('a look by itself is not one the person asked for; "Look now" is', () => {
    search = new URLSearchParams('route=self')
    const { hook } = setup()
    act(() => void vi.advanceTimersByTime(0))
    expect(hook.result.current.asked).toBe(false)
    act(() => hook.result.current.look())
    expect(hook.result.current.asked).toBe(true)
    act(() => void vi.advanceTimersByTime(LOOK_EVERY_S * 1000))
    expect(hook.result.current.asked).toBe(false)
  })
  it('counts down to the next look, one second at a time', () => {
    search = new URLSearchParams('route=self')
    const { hook } = setup()
    act(() => void vi.advanceTimersByTime(0))
    expect(hook.result.current.nextLook).toBe(LOOK_EVERY_S)
    act(() => void vi.advanceTimersByTime(3000))
    expect(hook.result.current.nextLook).toBe(LOOK_EVERY_S - 3)
  })
})

// R295 (12-12-2026): the install status turns `active` at the first visit's stamp, which the server writes before the
// visit is stored. A site without imported history has its first visit in once the dashboard's window shows it.
describe('the first visit', () => {
  it('is not in at the stamp alone: the looks go on until the window shows the visit', () => {
    search = new URLSearchParams('route=self')
    const { run, hook, props } = setup()
    act(() => void vi.advanceTimersByTime(0))
    hook.rerender({ ...props, status: active })
    expect(hook.result.current.live).toBe(false)
    act(() => void vi.advanceTimersByTime(LOOK_EVERY_S * 1000))
    expect(run).toHaveBeenCalledTimes(2)
    hook.rerender({ ...props, status: active, history: stored })
    expect(hook.result.current.live).toBe(true)
    act(() => void vi.advanceTimersByTime(5 * LOOK_EVERY_S * 1000))
    expect(run).toHaveBeenCalledTimes(2)
  })
  it('is not in while the window is still on its way', () => {
    const { hook } = setup({ status: active, history: { window: undefined, failed: false, refresh } })
    expect(hook.result.current.live).toBe(false)
  })
  it('is in at the status for a site with imported history, as before: its window is there before the visit is stored', () => {
    const imported = { window: { from: '2025-01-01', through: '2026-12-12', from_reason: 'from_import' as const }, failed: false, refresh }
    const { hook } = setup({ status: active, history: imported })
    expect(hook.result.current.live).toBe(true)
  })
  it('is in at the status when the window could not be read, as before: a failed read says nothing of the history', () => {
    const { hook } = setup({ status: active, history: { window: null, failed: true, refresh } })
    expect(hook.result.current.live).toBe(true)
  })
  it('is never in before the stamp, whatever the window holds', () => {
    const { hook } = setup({ status: waiting, history: stored })
    expect(hook.result.current.live).toBe(false)
  })
})

// R294 (12-12-2026): a site starts at most 30 checks an hour. Past that, no look starts until the limit ends.
describe('the looks past the limit', () => {
  it('start none, by themselves or on "Look now", and show no countdown, until the limit ends', () => {
    search = new URLSearchParams('route=self')
    const { run, hook, props } = setup()
    act(() => void vi.advanceTimersByTime(0))
    expect(run).toHaveBeenCalledTimes(1)
    hook.rerender({ ...props, limit: 600 })
    expect(hook.result.current.limit).toBe(600)
    expect(hook.result.current.nextLook).toBeNull()
    act(() => void vi.advanceTimersByTime(3 * LOOK_EVERY_S * 1000))
    act(() => hook.result.current.look())
    expect(run).toHaveBeenCalledTimes(1)
    expect(hook.result.current.asked).toBe(false)
    // The limit ends: the next look by itself goes out at the minute.
    hook.rerender({ ...props, limit: null })
    expect(hook.result.current.nextLook).not.toBeNull()
    act(() => void vi.advanceTimersByTime(LOOK_EVERY_S * 1000))
    expect(run).toHaveBeenCalledTimes(2)
  })
})
