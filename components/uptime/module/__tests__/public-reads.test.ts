import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// The Uptime module's page (beta uptime-module) is drawn for members only until its release, and then for the demo
// too, where every read goes to the public surface (GET /api/v1/public/sites/:id/<the member path>), which serves a
// CLOSED list of routes. This pins what the page reads, by what its sources import, as the page of today does
// (app/sites/[id]/uptime/__tests__/public-reads.test.ts): a read added here is a visible decision, with its public route
// named below, or it 404s on /demo the day the page is released while every member test stays green.

const DIR = join(process.cwd(), 'components', 'uptime', 'module')
const SOURCES = readdirSync(DIR).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => join(DIR, f))

/** Reads through the app's SWR hooks, each with the public route that answers it. */
const HOOK_READS: Record<string, string> = {
  useUptimeStatus: 'GET /public/sites/:id/uptime/status',
  useUptimeIncidents: 'GET /public/sites/:id/uptime/incidents',
}

/** What the page takes from lib/swr that is not a site read of its own. */
const NOT_READS: Record<string, string> = {
  dashboardSWRConfig: 'the hooks\' shared options',
  useSiteSWR: 'the site read helper: its reads are the fetchers listed in DIRECT_READS, each a demo-class route',
  useSubscription: 'the team\'s plan, a member-class read (no public route), never made under a public scope',
}

/**
 * Direct API calls that are reads, each with its public route (lib/api/uptime.ts, through useSiteSWR's 'demo' class in
 * reads.ts). The last three were member reads until the module's release (14-12-2026): on /demo the Maintenance tab then
 * waited for a read that was never made, so the demo got their routes (pulse-backend public_share_routes_paid.go).
 */
const DIRECT_READS: Record<string, string> = {
  getUptimeResponseTimes: 'GET /public/sites/:id/uptime/monitors/:monitorId/response-times',
  getMonitorChecks: 'GET /public/sites/:id/uptime/monitors/:monitorId/checks',
  getMonitorChecksBetween: 'GET /public/sites/:id/uptime/monitors/:monitorId/checks (with from and to)',
  getUptimeMaintenance: 'GET /public/sites/:id/uptime/maintenance, the Maintenance tab and the status line (phase 5)',
  getUptimeCheckSeen: 'GET /public/sites/:id/uptime/monitors/:monitorId/checks/:checkId/seen, what the checker saw (phase 2)',
  getUptimeDomain: 'GET /public/sites/:id/uptime/monitors/:monitorId/domain, a domain expiry check\'s registration (phase 3)',
}

/**
 * Member reads, each asked through useSiteSWR's 'member' class, which is never available under a public scope: the page
 * never asks them on /demo, where they have no route. None since the release; a new one is named here with its reason.
 */
const MEMBER_READS: Record<string, string> = {}

/** Writes, each only behind `canManage`, which a public scope never has. */
const WRITES: Record<string, string> = {
  createUptimeCheck: 'POST /sites/:id/uptime/monitors, from the add check popup',
  updateUptimeCheck: 'PATCH /sites/:id/uptime/monitors/:monitorId, from the edit and Pause',
  deleteUptimeCheck: 'DELETE /sites/:id/uptime/monitors/:monitorId, from the hold to delete',
  checkInputOf: 'a pure helper building a PATCH body',
  createUptimeMaintenance: 'POST /sites/:id/uptime/maintenance, from the maintenance popup',
  updateUptimeMaintenance: 'PATCH /sites/:id/uptime/maintenance/:windowId, from the maintenance popup',
  deleteUptimeMaintenance: 'DELETE /sites/:id/uptime/maintenance/:windowId, from the maintenance popup',
  endUptimeMaintenance: 'POST /sites/:id/uptime/maintenance/:windowId/end, "End the work now"',
}

/**
 * The public status page's settings (phase 6, lib/api/statusPage.ts): a member read asked through useSiteSWR's 'member'
 * class when its popup opens, and the popup's save, which only one who may manage uptime has (the popup is mounted behind
 * canManage). Its public page is a route of its own (app/status/[name]), never this page's.
 */
const STATUS_PAGE_CALLS: Record<string, string> = {
  getUptimeStatusPage: 'GET /sites/:id/uptime/status-page, member class, when the popup opens',
  saveUptimeStatusPage: 'PUT /sites/:id/uptime/status-page, from the popup behind canManage',
  checkUptimeStatusDomain: 'POST /sites/:id/uptime/status-page/domain-check, the own domain\'s Check now in the popup behind canManage',
  STATUS_DOMAIN_TARGET: 'a constant, the name a site\'s own domain points at, no request',
  isStatusBadgeTheme: 'a check that a saved value is one of the badge\'s two colours, no request',
}

/** Helpers that ask nothing of the server: a heartbeat's token, made in the browser, and the address its job calls. */
const HELPERS: Record<string, string> = {
  newHeartbeatToken: 'the add check popup: 128 random bits from the browser, no request',
  heartbeatAddress: 'the address a heartbeat\'s job calls, written from the API root, no request',
  UPTIME_ALERT_KINDS: 'the destinations a check\'s alerts post to, in the popup\'s order (phase 7), no request',
  UPTIME_ALERT_NAMES: 'each destination\'s name as the popup words it, no request',
  alertAddressRefusal: 'an address\'s refusal in R47\'s words, said before the save, no request',
  alertTestLine: 'a test\'s answer as R47 words it, no request',
  alertsOffLine: 'R47\'s switched-off line on the actions line, from the status read\'s alerts_off, no request',
}

/**
 * A check's alerts (phase 7): read when the add check popup opens on a check, saved from it, and tested from it. The popup
 * is mounted behind canManage, which a public scope never has, so none of these is ever asked on /demo.
 */
const ALERTS_CALLS: Record<string, string> = {
  getUptimeAlerts: 'GET /sites/:id/uptime/monitors/:monitorId/alerts, when the popup opens on a check (behind canManage)',
  saveUptimeAlerts: 'PUT /sites/:id/uptime/monitors/:monitorId/alerts, from the popup\'s save',
  testUptimeAlert: 'POST /sites/:id/uptime/monitors/:monitorId/alerts/test, the popup\'s Send a test',
}

/** The names a file imports as VALUES (not `import type`, not `type X`) from modules matching `from`. */
function valueImports(src: string, from: RegExp): string[] {
  const names: string[] = []
  for (const m of src.matchAll(/import\s*\{([\s\S]*?)\}\s*from\s*['"]([^'"]+)['"]/g)) {
    if (!from.test(m[2])) continue
    for (const part of m[1].split(',')) {
      const spec = part.trim()
      if (!spec || spec.startsWith('type ')) continue
      names.push(spec.split(/\s+as\s+/)[0].trim())
    }
  }
  return names
}

const allImports = (from: RegExp) => [...new Set(SOURCES.flatMap((f) => valueImports(readFileSync(f, 'utf8'), from)))].sort()

describe('the Uptime module\'s page: what it reads', () => {
  it('reads only through hooks that have a public route, and names everything else it takes from lib/swr', () => {
    expect(allImports(/^@\/lib\/swr\//)).toEqual([...Object.keys(HOOK_READS), ...Object.keys(NOT_READS)].sort())
  })

  it('calls the API only for reads with a public route and for the writes behind canManage', () => {
    expect(allImports(/^@\/lib\/api\/uptime$/)).toEqual([...Object.keys(DIRECT_READS), ...Object.keys(MEMBER_READS), ...Object.keys(WRITES), ...Object.keys(HELPERS), ...Object.keys(ALERTS_CALLS)].sort())
    // Nothing else of lib/api but the client's error, which reads no site.
    const others = SOURCES.flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/from\s*['"](@\/lib\/api\/[^'"]+)['"]/g)].map((m) => m[1]))
    expect([...new Set(others)].filter((m) => m !== '@/lib/api/uptime' && m !== '@/lib/api/sites').sort()).toEqual(['@/lib/api/client', '@/lib/api/statusPage'])
    expect(allImports(/^@\/lib\/api\/statusPage$/)).toEqual(Object.keys(STATUS_PAGE_CALLS).sort())
    const reads = readFileSync(join(DIR, 'reads.ts'), 'utf8')
    const at = reads.indexOf('getUptimeStatusPage(')
    expect(reads.slice(reads.lastIndexOf('useSiteSWR', at), at), 'the status page settings are a member read').toMatch(/siteId, 'member',/)
  })

  it('asks each direct read through the demo class, so the demo reads it at its public route', () => {
    const reads = readFileSync(join(DIR, 'reads.ts'), 'utf8')
    for (const fn of Object.keys(DIRECT_READS)) {
      const at = reads.indexOf(`${fn}(`)
      expect(at, fn).toBeGreaterThan(-1)
      const hook = reads.slice(reads.lastIndexOf('useSiteSWR', at), at)
      expect(hook, `${fn} is asked through useSiteSWR(siteId, 'demo', …) with the scope's ref`).toMatch(/siteId, 'demo',/)
      const call = reads.slice(reads.lastIndexOf('useSiteSWR', at), at + fn.length + 4)
      expect(call, `${fn} is called with the read's ref, never the bare id`).toMatch(new RegExp(`\\(ref\\) => ${fn}\\(ref`))
    }
  })

  it('asks each member read through the member class, so a public scope never asks it', () => {
    const reads = readFileSync(join(DIR, 'reads.ts'), 'utf8')
    for (const fn of Object.keys(MEMBER_READS)) {
      const at = reads.indexOf(`${fn}(`)
      expect(at, fn).toBeGreaterThan(-1)
      const hook = reads.slice(reads.lastIndexOf('useSiteSWR', at), at)
      expect(hook, `${fn} is asked through useSiteSWR(siteId, 'member', …)`).toMatch(/siteId, 'member',/)
    }
  })

  it('every write is behind canManage on the page', () => {
    const page = readFileSync(join(DIR, 'UptimeModulePage.tsx'), 'utf8')
    for (const mount of ['<CheckDialog', '<DeleteCheckDialog', '<StatusPageDialog']) {
      const at = page.indexOf(mount)
      expect(at, mount).toBeGreaterThan(-1)
      expect(page.slice(Math.max(0, at - 40), at), `${mount} is behind canManage`).toMatch(/canManage &&/)
    }
  })
})
