import { describe, expect, it } from 'vitest'
import type { DashboardData } from '@/lib/api/stats'
import { VIEWS } from '../compact'
import type { FrameCtx } from '../registry'

// A dashboard block at a widget's smaller sizes (components/dashboard/widgets/compact.tsx) names its values as the block
// itself does (lib/dimensions/valueName), and its entry and exit rows filter by their page, as the Pages block's do.

const ctx = (dashboard: Partial<DashboardData>) => ({ dashboard, site: {} }) as unknown as FrameCtx
const view = (block: string, value: string) => {
  const found = VIEWS[block].find((v) => v.value === value)
  if (!found) throw new Error(`no view ${block}/${value}`)
  return found
}
const names = (block: string, value: string, dashboard: Partial<DashboardData>) => view(block, value).rows(ctx(dashboard), []).map((r) => r.name)

describe('a block at its smaller sizes', () => {
  it('names places as the Locations block does: a pseudo-country, a region with its country, a language with its region', () => {
    expect(names('locations', 'countries', { countries: [{ country: 'BE', visitors: 4 }, { country: 'T1', visitors: 2 }] } as never)).toEqual(['Belgium', 'Tor Network'])
    expect(names('locations', 'regions', { regions: [{ region: 'Oregon', country: 'US', visitors: 2 }, { region: 'XX', country: 'T1', visitors: 1 }] } as never)).toEqual(['Oregon', 'Tor Network'])
    expect(names('locations', 'cities', { cities: [{ city: 'A1', country: 'A1', visitors: 1 }] } as never)).toEqual(['Anonymous Proxy'])
    expect(names('locations', 'languages', { languages: [{ language: 'en-US', visitors: 4 }] } as never)).toEqual(['English (United States)'])
  })

  it('names technology as the Technology block does, a name\'s own casing kept', () => {
    expect(names('technology', 'devices', { devices: [{ device: 'mobile', visitors: 2 }] } as never)).toEqual(['Mobile'])
    expect(names('technology', 'browsers', { browsers: [{ browser: 'firefox', visitors: 2 }] } as never)).toEqual(['Firefox'])
    expect(names('technology', 'os', { os: [{ os: 'iOS', visitors: 1 }] } as never)).toEqual(['iOS'])
  })

  it('filters an entry or an exit row by its page, as the Pages block\'s Entries and Exits tabs do', () => {
    expect(view('pages', 'entries').dimension).toBe('page')
    expect(view('pages', 'exits').dimension).toBe('page')
  })
})
