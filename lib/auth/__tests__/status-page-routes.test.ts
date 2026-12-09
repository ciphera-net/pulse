import { describe, expect, it } from 'vitest'
import { isAuthedAppRoute, isExemptFromOnboardingWall, isExemptFromWorkspaceProvisioning, isStatusPageRoute } from '@/lib/auth/appRoutes'

// A site's public status page (/status/<domain>, the Uptime module's phase 6) is read by the site's visitors, who have
// no Pulse account, and a signed-in member opening it must see what they see: never the setup, a new workspace or the
// session takeover.
describe('/status routing', () => {
  it('is a status page route, with its feed and badge, and nothing else that starts with /status is', () => {
    for (const p of ['/status/haldencycles.example', '/status/haldencycles.example/feed.xml', '/status/x.example/badge.svg']) expect(isStatusPageRoute(p), p).toBe(true)
    for (const p of ['/status', '/statuses', '/settings/status', '/', null, undefined]) expect(isStatusPageRoute(p), String(p)).toBe(false)
  })

  it('is exempt from the onboarding wall and from background workspace provisioning, and is no app route', () => {
    expect(isExemptFromOnboardingWall('/status/haldencycles.example')).toBe(true)
    expect(isExemptFromWorkspaceProvisioning('/status/haldencycles.example')).toBe(true)
    expect(isAuthedAppRoute('/status/haldencycles.example')).toBe(false)
  })
})
