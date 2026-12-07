import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'

// The Bots widget's beta, read once for the dashboard (components/dashboard/widgets/WidgetsFrame.tsx): a member's team
// answers from /me, while a share link and the demo answer `undefined`, so a widget the team placed is drawn and its read
// decides (the server answers it only while the team has the beta).

const feature = vi.fn<(flag: string) => boolean | null>()
const scope = vi.fn<() => { mode: 'member' | 'public' } | null>()
vi.mock('@/lib/features', () => ({ useFeature: (flag: string) => feature(flag) }))
vi.mock('@/lib/scope/SiteScope', () => ({ useOptionalSiteScope: () => scope() }))

const { BOTS_WIDGET_FLAG, useBotsWidgetBeta } = await import('../botsWidgetBeta')

beforeEach(() => {
  feature.mockReset()
  scope.mockReset()
})

describe('the Bots widget\'s beta', () => {
  it('is the flag pulse-backend evaluates', () => {
    expect(BOTS_WIDGET_FLAG).toBe('bots-widget')
  })

  it('answers for a member\'s team as /me does: on, off, or not known yet', () => {
    for (const on of [true, false, null]) {
      feature.mockReturnValue(on)
      scope.mockReturnValue({ mode: 'member' })
      expect(renderHook(() => useBotsWidgetBeta()).result.current).toBe(on)
      expect(feature).toHaveBeenLastCalledWith('bots-widget')
    }
    // A page with no site scope is a member's too.
    feature.mockReturnValue(true)
    scope.mockReturnValue(null)
    expect(renderHook(() => useBotsWidgetBeta()).result.current).toBe(true)
  })

  it('is on for a share link and the demo once the flag is released (lib/features RELEASED_FLAGS answers true)', () => {
    feature.mockReturnValue(true)
    scope.mockReturnValue({ mode: 'public' })
    expect(renderHook(() => useBotsWidgetBeta()).result.current).toBe(true)
  })

  it('otherwise leaves it to the read on a share link and the demo', () => {
    for (const on of [false, null]) {
      feature.mockReturnValue(on)
      scope.mockReturnValue({ mode: 'public' })
      expect(renderHook(() => useBotsWidgetBeta()).result.current).toBeUndefined()
    }
  })
})
