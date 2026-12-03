import { describe, it, expect, vi } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import ScriptSetupBlock from '@/components/sites/ScriptSetupBlock'

/**
 * The platform pick is reported to the parent on every pick, saved or not. The
 * setup install step renders this block without a site id (so nothing is saved
 * there) and counts the pick; before `onPlatformPick` the only callback was
 * `onFrameworkPersisted`, which a block without a site id never reaches.
 */
vi.mock('@/lib/swr/dashboard', () => ({
  useInstallStatus: () => ({ data: undefined, isLoading: false }),
}))
const setSiteFramework = vi.fn().mockResolvedValue(undefined)
vi.mock('@/lib/api/sites', () => ({
  setSiteFramework: (...args: unknown[]) => setSiteFramework(...args),
}))

function tiles(container: HTMLElement): HTMLButtonElement[] {
  return Array.from(container.querySelectorAll<HTMLButtonElement>('[data-platform-picker] button[aria-pressed]'))
}

describe('ScriptSetupBlock platform pick', () => {
  it('reports the picked platform without a site id, and saves nothing', () => {
    const onPlatformPick = vi.fn()
    const { container } = render(<ScriptSetupBlock site={{ domain: 'example.com' }} onPlatformPick={onPlatformPick} />)

    const all = tiles(container)
    // Non-vacuous: the picker is on screen with platforms to pick from.
    expect(all.length).toBeGreaterThan(3)
    fireEvent.click(all[0])

    expect(onPlatformPick).toHaveBeenCalledTimes(1)
    const picked = onPlatformPick.mock.calls[0][0] as string
    // A registry id: lowercase, no spaces, never the tile's display name or free text.
    expect(picked).toMatch(/^[a-z0-9-]+$/)
    expect(setSiteFramework).not.toHaveBeenCalled()
  })
})
