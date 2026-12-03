import { describe, it, expect } from 'vitest'
import type { ReactElement } from 'react'
import { render } from '@testing-library/react'
import { RailDelta } from '@/components/funnels/FunnelRail'

// The app's change mark (29-11-2026): a change that rounds to nothing is a grey 0 with no arrow, in the surface's quiet
// tone. A real move keeps its arrow (the number's direction) and its colour (good or bad).
const mark = (ui: ReactElement) => render(ui).container.firstElementChild as HTMLElement | null

describe('RailDelta', () => {
  it('draws a change that rounds to nothing as a grey 0%, with no arrow', () => {
    const zero = mark(<RailDelta change={{ type: 'pct', value: 0 }} />)!
    expect(zero.textContent).toBe('0%')
    expect(zero.className).toContain('text-neutral-500')
    expect(zero.className).not.toMatch(/text-(green|red)-/)
    expect(zero.hasAttribute('data-change-zero')).toBe(true)
  })

  it('draws a rate that held steady as a grey 0pp, whatever invert says', () => {
    const zero = mark(<RailDelta change={{ type: 'pp', value: 0 }} invert />)!
    expect(zero.textContent).toBe('0pp')
    expect(zero.className).toContain('text-neutral-500')
    expect(zero.className).not.toMatch(/text-(green|red)-/)
  })

  it("takes the surface's own grey for a 0 drawn on a scrim", () => {
    const zero = mark(<RailDelta change={{ type: 'pct', value: 0 }} zeroTone="text-neutral-400" />)!
    expect(zero.className).toContain('text-neutral-400')
    expect(zero.className).not.toContain('text-neutral-500')
  })

  it('keeps the arrow and the colour for a real move, and invert flips only the colour', () => {
    const up = mark(<RailDelta change={{ type: 'pct', value: 9 }} />)!
    expect(up.textContent?.replace(/\s+/g, '')).toBe('↑9%')
    expect(up.className).toContain('text-green-400')
    const down = mark(<RailDelta change={{ type: 'pct', value: -4 }} />)!
    expect(down.textContent?.replace(/\s+/g, '')).toBe('↓4%')
    expect(down.className).toContain('text-red-400')
    // Bounce rate up two points: the arrow says up, the colour says bad.
    const bounce = mark(<RailDelta change={{ type: 'pp', value: 2 }} invert />)!
    expect(bounce.textContent?.replace(/\s+/g, '')).toBe('↑2pp')
    expect(bounce.className).toContain('text-red-400')
  })

  it('draws nothing where there is nothing to compare, or the figure is new', () => {
    expect(mark(<RailDelta change={null} />)).toBeNull()
    expect(mark(<RailDelta change={{ type: 'new' }} />)).toBeNull()
  })
})
