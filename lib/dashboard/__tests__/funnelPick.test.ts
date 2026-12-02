import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { readFunnelPick, writeFunnelPick, useFunnelPick } from '../funnelPick'

// The dashboard's Funnels block keeps the funnel a person picked, per site, in this browser (R157). What this pins:
//   - a pick is stored under its own site and read back; another site has none of its own until it is picked there;
//   - the hook starts from the stored pick, and a pick is both shown at once and stored;
//   - storage that refuses (a private window, blocked site data) costs the memory only: a pick still holds for the
//     visit and nothing throws.

beforeEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('readFunnelPick / writeFunnelPick', () => {
  it('stores a pick under its site and reads it back; another site has none', () => {
    expect(readFunnelPick('site-a')).toBeNull()
    writeFunnelPick('site-a', 'f-2')
    expect(readFunnelPick('site-a')).toBe('f-2')
    expect(readFunnelPick('site-b')).toBeNull()
    writeFunnelPick('site-b', 'f-9')
    expect(readFunnelPick('site-a')).toBe('f-2')
    expect(readFunnelPick('site-b')).toBe('f-9')
  })

  it('reads and writes nothing without a site', () => {
    writeFunnelPick('', 'f-2')
    expect(localStorage.length).toBe(0)
    expect(readFunnelPick('')).toBeNull()
  })

  it('survives storage that refuses', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    expect(() => writeFunnelPick('site-a', 'f-2')).not.toThrow()
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    expect(readFunnelPick('site-a')).toBeNull()
  })
})

describe('useFunnelPick', () => {
  it('starts from the stored pick, and a pick shows at once and is stored', () => {
    writeFunnelPick('site-a', 'f-2')
    const { result } = renderHook(() => useFunnelPick('site-a'))
    expect(result.current[0]).toBe('f-2')
    act(() => result.current[1]('f-3'))
    expect(result.current[0]).toBe('f-3')
    expect(readFunnelPick('site-a')).toBe('f-3')
  })

  it('follows the site: each site shows its own pick, and none where none was made', () => {
    writeFunnelPick('site-a', 'f-2')
    const { result, rerender } = renderHook(({ site }) => useFunnelPick(site), { initialProps: { site: 'site-a' } })
    expect(result.current[0]).toBe('f-2')
    rerender({ site: 'site-b' })
    expect(result.current[0]).toBeNull()
    act(() => result.current[1]('f-7'))
    expect(result.current[0]).toBe('f-7')
    rerender({ site: 'site-a' })
    expect(result.current[0]).toBe('f-2')
    expect(readFunnelPick('site-b')).toBe('f-7')
  })

  it('a new mount brings the pick back, as coming back to the dashboard does', () => {
    const first = renderHook(() => useFunnelPick('site-a'))
    act(() => first.result.current[1]('f-4'))
    first.unmount()
    const again = renderHook(() => useFunnelPick('site-a'))
    expect(again.result.current[0]).toBe('f-4')
  })

  it('with storage refused, a pick still holds for the visit', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    const { result } = renderHook(() => useFunnelPick('site-a'))
    expect(result.current[0]).toBeNull()
    act(() => result.current[1]('f-5'))
    expect(result.current[0]).toBe('f-5')
  })
})
