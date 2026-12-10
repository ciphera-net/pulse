import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, act, fireEvent } from '@testing-library/react'
import { SiteCard, siteCardState, sevenDayFigures } from '@/components/sites/SiteCard'
import { deletionWords } from '@/components/sites/DeletedSitesList'
import { oneSiteTarget } from '@/components/sites/oneSite'
import type { Site, SiteOverview } from '@/lib/api/sites'
import { DOCS_ORIGIN, docsUrl } from '@/lib/docs'

// The Your Sites card (24-11-2026, R125 to R127). The capture layer is not under test: no picture, so the card
// draws its plate deterministically. The ids it asks for are kept: a team switch must not ask for another team's.
const previewAsks: string[] = []
vi.mock('@/lib/swr/dashboard', () => ({
  usePagePreview: (id: string) => {
    previewAsks.push(id)
    return { data: null }
  },
}))
// The team every request names (X-Pulse-Team); null = not resolved yet.
let activeTeam: string | null = null
vi.mock('@/lib/hooks/useActiveTeam', () => ({ useActiveTeam: () => activeTeam }))
let canEdit = true
vi.mock('@/lib/auth/permissions', () => ({ useCan: () => canEdit }))
// The team's betas as /me lists them: the setup flow's, or none (null while /me has not answered).
let setupFlow: boolean | null = false
vi.mock('@/lib/features', () => ({ useFeature: (flag: string) => (flag === 'setup-flow' ? setupFlow : false) }))

const site: Site = {
  id: 'site-1',
  user_id: 'u',
  domain: 'ciphera.net',
  name: 'Ciphera',
  uptime_enabled: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

function overview(o: Partial<SiteOverview> = {}): SiteOverview {
  return {
    site_id: 'site-1',
    today: '2026-11-24',
    visitors_today: 22,
    daily: [13, 11, 33, 27, 9, 26, 22].map((visitors, i) => ({ date: `2026-11-${18 + i}`, visitors })),
    visitors_7d: 141,
    visitors_prev_7d: 100,
    install_status: 'active',
    last_event_at: '2026-11-24T16:00:00Z',
    uptime_status: 'up',
    ...o,
  }
}

beforeEach(() => {
  canEdit = true
  setupFlow = false
  previewAsks.length = 0
  activeTeam = null
  sessionStorage.clear()
})

describe('SiteCard', () => {
  it('shows visitors over the last 7 days, the change against the 7 before on the same line, and no state', () => {
    const { container } = render(<SiteCard site={site} overview={overview()} overviewError={false} />)
    expect(screen.getByText('Ciphera')).toBeTruthy()
    expect(screen.getByText('ciphera.net')).toBeTruthy()
    expect(screen.getByText('141')).toBeTruthy()
    expect(screen.getByText('visitors, last 7 days')).toBeTruthy()
    // R127: the change sits on the number's line (one row holds both), not in a column of its own.
    const change = screen.getByText(/↑/)
    expect(change.textContent?.replace(/\s+/g, '')).toBe('↑41%')
    expect(change.closest('div')?.textContent).toContain('141')
    expect(screen.queryByText('visitors today')).toBeNull()
    expect(container.querySelector('svg[preserveAspectRatio="none"]')).toBeTruthy()
    for (const word of ['Down', 'Degraded', 'Waiting for the first event']) expect(screen.queryByText(word)).toBeNull()
  })

  it('draws its band solid in the dark ground\'s colour, hairline on top, and its gear on touch screens', () => {
    const { container } = render(<SiteCard site={site} overview={overview()} overviewError={false} />)
    const band = container.querySelector('[data-site-band]')!
    // The toolbar band's recipe, solid (R54), on the dark ground's own colour (the class follows the page's theme; the
    // card does not).
    const classes = band.className.split(/\s+/)
    for (const c of ['dark-ground', 'bg-neutral-950', 'border-t', 'border-white/[0.08]']) expect(classes).toContain(c)
    expect(band.className).not.toContain('glass-band')
    expect(band.className).not.toMatch(/backdrop-|bg-neutral-950\//)
    const gear = screen.getByTitle('Site settings')
    expect(gear.className).toContain('[@media(hover:none)]:opacity-100')
  })

  it('a steady week is a grey 0% in the band\'s own grey, with no arrow (29-11-2026)', () => {
    // 31 against 31, and a rise under half a percent: both used to read as a red fall ("↓ 0%").
    for (const [now, before] of [[31, 31], [1003, 1000]]) {
      const { unmount } = render(<SiteCard site={site} overview={overview({ visitors_7d: now, visitors_prev_7d: before })} overviewError={false} />)
      expect(screen.queryByText(/↑|↓/)).toBeNull()
      const zero = screen.getByText('0%')
      expect(zero.className).toContain('text-neutral-400')
      expect(zero.className).not.toMatch(/text-(green|red)-/)
      expect(zero.closest('div')?.textContent?.replace(/\D/g, '')).toBe(`0${now}`)
      unmount()
    }
  })

  it('without the two server fields, counts the 7 days from daily and shows no change', () => {
    render(<SiteCard site={site} overview={overview({ visitors_7d: undefined, visitors_prev_7d: undefined })} overviewError={false} />)
    expect(screen.getByText('141')).toBeTruthy()
    expect(screen.queryByText(/↑|↓/)).toBeNull()
  })

  it('a site that never sent an event says so on its plate, with the way to set it up', () => {
    render(<SiteCard site={site} overview={overview({ install_status: 'never_installed', visitors_7d: 0 })} overviewError={false} />)
    expect(screen.getByText('Waiting for the first event')).toBeTruthy()
    expect(screen.getByText('Add the tracking script to the site and its visitors show here.')).toBeTruthy()
    expect(screen.getByText('Set it up').getAttribute('href')).toBe('/settings/site/general')
    expect(screen.queryByText('visitors, last 7 days')).toBeNull()
  })

  it('"Read the docs" opens the install guide, as the dashboard banner\'s does (one label, one place)', () => {
    render(<SiteCard site={site} overview={overview({ install_status: 'never_installed' })} overviewError={false} />)
    const docs = screen.getByText('Read the docs')
    expect(docs.getAttribute('href')).toBe(docsUrl('script-installation'))
    expect(docs.getAttribute('href')).not.toBe(DOCS_ORIGIN)
    expect(docs.getAttribute('target')).toBe('_blank')
  })

  it('with the setup flow\'s beta, "Set it up" opens the site\'s dashboard, which is the setup (R156)', () => {
    setupFlow = true
    render(<SiteCard site={site} overview={overview({ install_status: 'never_installed' })} overviewError={false} />)
    const setUp = screen.getByText('Set it up')
    expect(setUp.getAttribute('href')).toBe('/sites/site-1')
    // A site is in the address, so nothing needs remembering first.
    fireEvent.click(setUp)
    expect(sessionStorage.getItem('pulse_active_site')).toBeNull()
    // The gear still opens the site's settings: it is not an "add the script" pointer.
    expect(screen.getByTitle('Site settings').getAttribute('href')).toBe('/settings/site/general')
  })

  it('keeps today\'s target while the beta is off or not known yet', () => {
    for (const answer of [false, null]) {
      setupFlow = answer
      const { unmount } = render(<SiteCard site={site} overview={overview({ install_status: 'never_installed' })} overviewError={false} />)
      expect(screen.getByText('Set it up').getAttribute('href')).toBe('/settings/site/general')
      unmount()
    }
  })

  it('without the right to edit the site there is no gear and no Set it up', () => {
    canEdit = false
    render(<SiteCard site={site} overview={overview({ install_status: 'never_installed' })} overviewError={false} />)
    expect(screen.queryByTitle('Site settings')).toBeNull()
    expect(screen.queryByText('Set it up')).toBeNull()
    expect(screen.getByText('Read the docs')).toBeTruthy()
  })

  it('a failed overview read says so in words, never as a number', () => {
    render(<SiteCard site={site} overview={null} overviewError={true} />)
    expect(screen.getByText("Couldn't load")).toBeTruthy()
  })
})

describe('SiteCard, its picture during a team switch (01-12-2026)', () => {
  // A switch names the new team on every request at once, while the list still shows the previous team's sites
  // until the cache is cleared. A card coming into view in that moment asked for its picture under the new team,
  // and the server refused it (403).
  const teamASite: Site = { ...site, organization_id: 'team-a' }
  // No IntersectionObserver in jsdom, so useInView reports the card in view right after mount: only the team can
  // hold the request back.
  const mount = async (s: Site) => {
    const view = render(<SiteCard site={s} overview={overview()} overviewError={false} />)
    await act(async () => {})
    return view
  }

  it('asks for the picture of a site of the team the requests name', async () => {
    activeTeam = 'team-a'
    await mount(teamASite)
    expect(previewAsks).toContain('site-1')
  })

  it('asks nothing for a site of another team, and asks once the requests name its team again', async () => {
    activeTeam = 'team-b'
    const { rerender } = await mount(teamASite)
    expect(previewAsks.length).toBeGreaterThan(0)
    expect(previewAsks.filter((id) => id !== '')).toEqual([])
    // The control: the same card, in view, asks as soon as the teams agree.
    activeTeam = 'team-a'
    rerender(<SiteCard site={teamASite} overview={overview()} overviewError={false} />)
    expect(previewAsks).toContain('site-1')
  })

  it('asks as before when either side does not know the team', async () => {
    activeTeam = null
    const first = await mount(teamASite)
    expect(previewAsks).toContain('site-1')
    first.unmount()
    previewAsks.length = 0
    activeTeam = 'team-b'
    await mount(site) // an answer without organization_id
    expect(previewAsks).toContain('site-1')
  })
})

describe('siteCardState', () => {
  const now = Date.parse('2026-11-24T12:00:00Z')
  it('names Down before Degraded before a stall, and nothing when all is well', () => {
    expect(siteCardState(overview({ uptime_status: 'down', install_status: 'stalled' }), now)).toBe('Down')
    expect(siteCardState(overview({ uptime_status: 'degraded', install_status: 'stalled' }), now)).toBe('Degraded')
    expect(siteCardState(overview({ install_status: 'stalled', last_event_at: '2026-11-21T10:00:00Z' }), now)).toBe('No events for 3 days')
    expect(siteCardState(overview({ install_status: 'stalled', last_event_at: '2026-11-23T10:00:00Z' }), now)).toBe('No events for 1 day')
    expect(siteCardState(overview(), now)).toBeNull()
  })
  it('carries no word for inconclusive or unknown uptime, nor for a site the plate already speaks for', () => {
    expect(siteCardState(overview({ uptime_status: 'inconclusive' }), now)).toBeNull()
    expect(siteCardState(overview({ uptime_status: 'unknown' }), now)).toBeNull()
    expect(siteCardState(overview({ install_status: 'never_installed', uptime_status: 'down' }), now)).toBeNull()
    expect(siteCardState(null, now)).toBeNull()
  })
})

describe('sevenDayFigures', () => {
  it('takes both figures from the server', () => {
    expect(sevenDayFigures(overview({ visitors_7d: 582, visitors_prev_7d: 1984 }))).toEqual({ visitors: 582, previous: 1984 })
  })
})

describe('deletionWords', () => {
  const now = Date.parse('2026-11-24T12:00:00Z')
  it('says the days left before a deleted site goes for good', () => {
    expect(deletionWords('2026-11-24T12:00:00Z', now)).toBe('Deleted in 7 days')
    expect(deletionWords('2026-11-18T11:00:00Z', now)).toBe('Deleted in 1 day')
    expect(deletionWords('2026-11-10T00:00:00Z', now)).toBe('Deleted within a day')
    expect(deletionWords(null, now)).toBe('Waiting to be deleted')
  })
})

describe('oneSiteTarget (R124)', () => {
  it('sends a team with one site to it, unless a site waits to be deleted', () => {
    expect(oneSiteTarget(['a'], 0)).toBe('a')
    expect(oneSiteTarget(['a'], 1)).toBeNull()
    expect(oneSiteTarget(['a', 'b'], 0)).toBeNull()
    expect(oneSiteTarget([], 0)).toBeNull()
  })
})
