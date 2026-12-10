import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

import { GEO_CREDIT as CLOUD_CREDIT } from '@/lib/edition'
import { GEO_CREDIT as COMMUNITY_CREDIT } from '../../../community/lib/edition'

afterEach(() => {
  cleanup()
  vi.resetModules()
  vi.doUnmock('@/lib/edition')
})

// * GeoCredit reads GEO_CREDIT from whichever edition file the build loads; each case loads it with one of them.
async function renderWith(credit: typeof COMMUNITY_CREDIT, inFrame: boolean) {
  vi.doMock('@/lib/edition', async (load) => ({ ...(await load<typeof import('@/lib/edition')>()), GEO_CREDIT: credit }))
  const { GeoCredit } = await import('../GeoCredit')
  const { DashboardFrameProvider } = await import('@/lib/dashboard/frame')
  return render(inFrame ? <DashboardFrameProvider><GeoCredit /></DashboardFrameProvider> : <GeoCredit />)
}

describe('GEO_CREDIT', () => {
  it('is none in Cloud', () => {
    expect(CLOUD_CREDIT).toBeNull()
  })

  it("is DB-IP's own snippet in the Community Edition, whose image carries DB-IP's database", () => {
    expect(COMMUNITY_CREDIT).toEqual({ label: 'IP Geolocation by DB-IP', href: 'https://db-ip.com' })
  })
})

describe('GeoCredit', () => {
  it('draws nothing where no credit is owed', async () => {
    const { container } = await renderWith(null, true)
    expect(container.innerHTML).toBe('')
  })

  it('links to the source, in a new tab, with its own words', async () => {
    await renderWith(COMMUNITY_CREDIT, true)
    const link = screen.getByRole('link', { name: 'IP Geolocation by DB-IP' })
    expect(link.getAttribute('href')).toBe('https://db-ip.com')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
  })

  it("sits at the right end of a block's footer row inside the frame, and on a line of its own outside it", async () => {
    await renderWith(COMMUNITY_CREDIT, true)
    expect(screen.getByTestId('geo-credit').className).toContain('sm:absolute sm:inset-y-0 sm:right-0')
    cleanup()
    vi.resetModules()
    await renderWith(COMMUNITY_CREDIT, false)
    const line = screen.getByTestId('geo-credit').className
    expect(line).toContain('block text-right')
    expect(line).not.toContain('absolute')
    expect(line).not.toContain('sm:')
  })
})
