// What a new question does not change is held across the wait for its answer, for one subject only (useLastDefined).
import { describe, expect, it } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useLastDefined } from '../useLastDefined'

describe('useLastDefined', () => {
  it('gives the value while there is one, and the last one while it is missing', () => {
    const { result, rerender } = renderHook(({ v }: { v: number | undefined }) => useLastDefined(v, 'site-1'), { initialProps: { v: 3 } as { v: number | undefined } })
    expect(result.current).toBe(3)
    rerender({ v: undefined })
    expect(result.current).toBe(3)
    rerender({ v: 0 })
    expect(result.current).toBe(0)
    rerender({ v: undefined })
    expect(result.current).toBe(0)
  })

  it('has nothing before the first value', () => {
    const { result } = renderHook(() => useLastDefined<number>(undefined, 'site-1'))
    expect(result.current).toBeUndefined()
  })

  it('carries nothing over to another subject', () => {
    const { result, rerender } = renderHook(({ v, of }: { v: number | undefined; of: string }) => useLastDefined(v, of), {
      initialProps: { v: 7, of: 'site-1' } as { v: number | undefined; of: string },
    })
    expect(result.current).toBe(7)
    rerender({ v: undefined, of: 'site-2' })
    expect(result.current).toBeUndefined()
    rerender({ v: 2, of: 'site-2' })
    expect(result.current).toBe(2)
  })
})
