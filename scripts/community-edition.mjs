/**
 * The Community Edition's build switch (Community Edition plan, §19).
 *
 * `PULSE_EDITION=community` at build time selects the community build. Its one rule: a file under `community/`
 * replaces the file at the same path below the repository root (`community/lib/env.ts` replaces `lib/env.ts`), for
 * every import of it, by alias or by relative path. The replacement is made after webpack has resolved an import to a
 * file, so it cannot be bypassed by how the import is written.
 *
 * The community build runs on webpack only (`npm run dev:community`, `npm run build:community`): Turbopack would load
 * the Cloud files without a word, so next.config.ts refuses to start it in the community edition.
 */
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

export const EDITIONS = ['cloud', 'community']

/**
 * The Cloud-only packages and the community build's stand-ins for them. A package with a stand-in is loaded as that
 * file; the others are refused (CommunityReplacementPlugin's `refuse`): an import of one fails the community build,
 * with the importer named (every importer has had a replacement since 07-12-2026).
 */
export const PACKAGE_STAND_INS = { '@ciphera-net/pulse-oauth': 'lib/ce/shims/pulse-oauth.ts' }
export const REFUSED_PACKAGES = ['@ciphera-net/auth', '@ciphera-net/tessera']

/**
 * What the Community Edition leaves out (plan D12 and §9): the paid features' code, which the paid self-hosted image is
 * built from (our private code; `pulse-ce` never holds it), and the parts only Cloud has. Three things read this list:
 * the CE's tree (scripts/community-tree.mjs) is written without these paths, so the community type-check checks the
 * tree as it ships; the community build refuses to load any of them, naming the file that imports it
 * (CommunityReplacementPlugin); and the routes among them are not found in this repository's community build
 * (ROUTE_STAND_INS). A path ending in `/` is a folder. A free file that needs a piece of one moves that piece to a
 * neutral module first (as the scroll-depth card's page picture did), so nothing free imports paid code.
 */
export const LEFT_OUT = {
  paid: [
    // The AI analyst.
    'app/sites/[id]/analyst/',
    'components/analyst/',
    'components/settings/pages/analyst/',
    'lib/api/analyst.ts',
    // Uptime monitoring, and monitoring switched on by default; with it a site's public status page, its feed and its
    // badge (the Uptime module's phase 6).
    'app/sites/[id]/uptime/',
    'app/status/',
    'components/uptime/',
    'components/surfaces/UptimeSurface.tsx',
    'components/monitoring/',
    'lib/api/uptime.ts',
    'lib/api/statusPage.ts',
    'lib/status-page/',
    'lib/swr/monitoring-default.ts',
    // Page speed.
    'app/sites/[id]/performance/',
    'components/performance/',
    'components/surfaces/PerformanceSurface.tsx',
    'lib/api/performance.ts',
    'lib/performance/',
    'lib/learn-links.ts',
    // CDN monitoring.
    'app/sites/[id]/cdn/',
    'components/cdn/',
    'components/surfaces/CdnSurface.tsx',
    'lib/api/bunny.ts',
    'lib/utils/bunnyDatacenter.ts',
    // Search Console and Bing (paid like CDN monitoring since 10-12-2026): the Search page, its surface and its widget,
    // and their reads.
    'app/sites/[id]/search/',
    'components/search/',
    'components/surfaces/SearchSurface.tsx',
    'lib/api/gsc.ts',
    'lib/api/bing.ts',
    'lib/api/searchV2.ts',
    'lib/swr/searchV2.ts',
    // The Data page's connected services (Search Console, Bing and Bunny CDN) and their logos: the page reaches them
    // through its edition seam (components/settings/pages/data/edition.tsx).
    'components/settings/pages/data/ConnectedServices.tsx',
    'components/settings/pages/data/serviceLogos.tsx',
    // Growth reports and scheduled email reports.
    'app/r/',
    'components/reports/',
    'components/settings/pages/sharing/GrowthReportsSection.tsx',
    'components/settings/pages/sharing/GrowthReportForm.tsx',
    'components/settings/pages/sharing/ScheduledEmailsSection.tsx',
    'components/settings/pages/sharing/ScheduleForm.tsx',
    'components/settings/pages/sharing/reportParts.ts',
    'components/settings/export/reportFields.tsx',
    'components/settings/pages/notifications/ReportsAndInvoices.tsx',
    'lib/api/reports.ts',
    'lib/reports/',
    // The team's audit log.
    'components/settings/pages/team/ActivityLogSection.tsx',
    'lib/api/audit.ts',
    // Email (paid in the self-hosted editions; the Community Edition sends none since 10-12-2026): the Notifications
    // page and every email switch on it. Its tab is the account tabs' edition seam (app/settings/account/[tab]/).
    'components/settings/pages/notifications/',
  ],
  cloud: [
    // Billing and plans.
    'app/switch/',
    'app/setup/plan/',
    'app/sites/new/classic.tsx',
    'components/setup-flow/PlanSheet.tsx',
    'app/start/',
    'components/billing/',
    'components/checkout/',
    'components/settings/pages/billing/',
    'lib/api/billing.ts',
    // The public demo, the programme pages and support.
    'app/demo/',
    'app/open-source/',
    'app/startups/',
    'app/nonprofits/',
    'components/marketing/ProgrammeClaim.tsx',
    'components/support/',
    // Cloud's sign-in through Tessera: the SDK's transport and the vault key it unlocks. They name the refused
    // packages' types and no Community Edition file loads them (the rest of Cloud's sign-in code is left out of the
    // tree by scripts/community-tree.mjs, which follows each file that loads a refused package).
    'lib/auth/tessera/transport.ts',
    'lib/auth/vault-key.ts',
    'lib/crypto/vault-ops.ts',
    // "Open a pull request on GitHub": the App is Ciphera's, and a self-hosted server holds none (it keeps the
    // connection's switch engaged). The screens reach these parts through their edition seam
    // (components/sites/github-edition.tsx).
    'components/github-connect/',
    'lib/api/github-connect.ts',
  ],
}

const LEFT_OUT_PATHS = [...LEFT_OUT.paid, ...LEFT_OUT.cloud]

/**
 * Routes only the Community Edition serves. Each has a Cloud file at its path, because a community/ file must replace
 * one, and Cloud's answers "not found". Cloud's edge therefore never routes them to this app
 * (__tests__/edge-routes.test.ts leaves them out). None since 10-12-2026: the account pages that worked through an
 * emailed link (a forgotten password, a new password, an email change) went with the edition's email, as a Community
 * Edition server sends none.
 *
 * @type {string[]}
 */
export const COMMUNITY_ONLY_ROUTES = []

/** True when `rel` (a path relative to the repository root, with forward slashes) is left out of the CE. */
export function isLeftOut(rel) {
  return LEFT_OUT_PATHS.some((path) => (path.endsWith('/') ? rel.startsWith(path) : rel === path))
}

/**
 * In this repository's community build, a left-out route is not found: its page loads a page that calls notFound(),
 * its layout one that renders its children, its error boundary the app's own, and its route handler (route.ts) one that
 * answers every method with 404. (The CE's tree has no such route at all, so there it is Next's ordinary 404.) Any other
 * kind of route file in a left-out folder stops the build until it has a stand-in here, so a new kind can never slip
 * through.
 */
export const ROUTE_STAND_INS = {
  page: 'lib/ce/routes/not-found-page.tsx',
  layout: 'lib/ce/routes/passthrough-layout.tsx',
  error: 'lib/ce/routes/error-boundary.tsx',
  route: 'lib/ce/routes/not-found-route.ts',
}

const ROUTE_FILE = /^(page|layout|template|default|error|global-error|loading|not-found|forbidden|unauthorized|route)\.(ts|tsx|js|jsx)$/

/** The edition this build is for: `community` only when PULSE_EDITION says so exactly; Cloud otherwise. */
export function buildEdition(value = process.env.PULSE_EDITION) {
  if (value === undefined || value === '' || value === 'cloud') return 'cloud'
  if (value === 'community') return 'community'
  throw new Error(`PULSE_EDITION must be "cloud" or "community", not ${JSON.stringify(value)}`)
}

const SOURCE = /\.(ts|tsx|js|jsx|mjs|cjs)$/
const NOT_SOURCE = /(^|[\\/])__tests__([\\/]|$)|\.test\.[a-z]+$|\.d\.ts$/

/**
 * Every replacement the community build makes: the absolute path of the Cloud file to the absolute path of the file
 * that replaces it. A file under community/ whose counterpart is missing is an error, so a renamed Cloud file can never
 * leave its replacement silently unused.
 */
export function communityReplacements(root) {
  const base = join(root, 'community')
  const out = new Map()
  if (!existsSync(base)) return out
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name)
      if (statSync(path).isDirectory()) {
        if (name !== '__tests__') walk(path)
        continue
      }
      if (!SOURCE.test(name) || NOT_SOURCE.test(path)) continue
      const rel = relative(base, path)
      const original = join(root, rel)
      const slashed = rel.split(sep).join('/')
      if (!existsSync(original)) {
        throw new Error(`community/${slashed} replaces nothing: ${slashed} does not exist`)
      }
      if (isLeftOut(slashed)) {
        throw new Error(`community/${slashed} replaces a file the Community Edition leaves out (LEFT_OUT): remove one`)
      }
      out.set(original, path)
    }
  }
  walk(base)
  return out
}

/**
 * The route files of the left-out folders under app/, each mapped to its stand-in (ROUTE_STAND_INS), as absolute
 * paths. A route file of a kind with no stand-in is an error. Files that are not route files (a co-located helper) are
 * not listed: only a route file is loaded by Next itself, and anything else that loads one is refused.
 */
export function leftOutRouteStandIns(root) {
  const out = new Map()
  const walk = (dir) => {
    if (!existsSync(dir)) return
    for (const name of readdirSync(dir)) {
      const path = join(dir, name)
      if (statSync(path).isDirectory()) {
        if (name !== '__tests__') walk(path)
        continue
      }
      const rel = relative(root, path).split(sep).join('/')
      const kind = name.match(ROUTE_FILE)?.[1]
      if (!kind || !isLeftOut(rel)) continue
      const standIn = ROUTE_STAND_INS[kind]
      if (!standIn) throw new Error(`${rel} is a left-out route's ${kind} file and has no stand-in in ROUTE_STAND_INS`)
      out.set(path, join(root, standIn))
    }
  }
  walk(join(root, 'app'))
  return out
}

/**
 * A route file's address, as a rewrite's source: `app/sites/[id]/uptime/page.tsx` is `/sites/:id/uptime`. A route group
 * adds nothing, `[x]` is `:x`, `[...x]` is `:x+` and `[[...x]]` is `:x*`. Null for a file with no address of its own (a
 * layout, an error boundary) and for one in a folder Next does not route (private `_x`, a parallel slot `@x`). A literal
 * segment with a character the source syntax would read stops the build, so it can never become a wrong pattern.
 */
export function routeAddress(rel) {
  const parts = rel.split('/')
  const kind = parts.at(-1)?.match(ROUTE_FILE)?.[1]
  if (parts[0] !== 'app' || (kind !== 'page' && kind !== 'route')) return null
  const segments = []
  for (const segment of parts.slice(1, -1)) {
    if (/^\(.+\)$/.test(segment)) continue
    if (segment.startsWith('_') || segment.startsWith('@')) return null
    const optionalCatchAll = segment.match(/^\[\[\.\.\.(\w+)\]\]$/)
    const catchAll = segment.match(/^\[\.\.\.(\w+)\]$/)
    const dynamic = segment.match(/^\[(\w+)\]$/)
    if (optionalCatchAll) segments.push(`:${optionalCatchAll[1]}*`)
    else if (catchAll) segments.push(`:${catchAll[1]}+`)
    else if (dynamic) segments.push(`:${dynamic[1]}`)
    else if (/^[A-Za-z0-9._~-]+$/.test(segment)) segments.push(segment)
    else throw new Error(`${rel}: the segment ${segment} cannot be written as a rewrite's source`)
  }
  return `/${segments.join('/')}`
}

/**
 * The addresses of the left-out routes' pages and route handlers in this checkout, sorted. In this repository's
 * community build each such page loads a stand-in that calls notFound(); under a layout that draws its page only once
 * the session is known in the browser (the site's, the setup flow's), Next has already answered 200 by then, so the
 * page read "Page not found" with a 200 (measured 10-12-2026). next.config.ts rewrites these addresses to one no route
 * has, so the router answers 404 first, as in the Community Edition's own tree, where these routes do not exist and
 * this list is empty.
 */
export function leftOutRouteAddresses(root) {
  const addresses = new Set()
  for (const path of leftOutRouteStandIns(root).keys()) {
    const address = routeAddress(relative(root, path).split(sep).join('/'))
    if (address !== null) addresses.add(address)
  }
  return [...addresses].sort()
}

/** Where a left-out address is rewritten to: an address no route can have (a folder named `_x` is never routed). */
export const LEFT_OUT_DESTINATION = '/_left-out'

/**
 * The community build's whole resolution table: every community/ replacement and every left-out route's stand-in.
 * The two can never name the same file (a community/ file never replaces a left-out one).
 */
export function communityResolution(root) {
  return new Map([...communityReplacements(root), ...leftOutRouteStandIns(root)])
}

/**
 * A short fingerprint of what the community build resolves differently: every replacement (by path, relative to
 * `root`), the package stand-ins, the refused packages and the left-out paths. next.config.ts adds it to the community
 * webpack cache's version.
 *
 * 🔴 Webpack's persistent cache remembers how each import resolved and is invalidated by changes to the build's
 * config FILES, never by a new file under community/: the alias table is computed by listing a folder. Measured
 * 07-12-2026: after three replacements were added, a community build still loaded Cloud's copies from the cache next
 * to the new ones. With the fingerprint in the cache version, a changed table starts a fresh cache.
 */
export function communityCacheVersion(root, replacements, refused) {
  const rel = (path) => relative(root, path).split(sep).join('/')
  const table = [...replacements].map(([original, replacement]) => `${rel(original)}=${rel(replacement)}`).sort()
  const stand = Object.entries(PACKAGE_STAND_INS).map(([name, file]) => `${name}=${file}`).sort()
  const body = JSON.stringify({ table, stand, refused: [...refused].sort(), leftOut: [...LEFT_OUT_PATHS].sort() })
  return createHash('sha256').update(body).digest('hex').slice(0, 12)
}

/**
 * Swaps a resolved module for its community replacement. Runs in webpack's `afterResolve`, where `createData.resource`
 * is the absolute path (with any `?query` kept), so `@/lib/env`, `../env` and `./env.ts` are all caught. Both the
 * resource and `resourceResolveData.path` move, because Next identifies client components by the latter.
 */
export class CommunityReplacementPlugin {
  /**
   * @param replacements the map from communityResolution()
   * @param refuse package names the community build must not load; an import of one becomes a build error naming the
   *   importing file (webpack's own `alias: false` would quietly load an empty module instead)
   * @param root the repository root: with it, a module that still resolves to a left-out path (LEFT_OUT) after the
   *   swap is refused the same way, naming its importer ('' turns that check off)
   */
  constructor(replacements, refuse = [], root = '') {
    this.replacements = replacements
    this.refuse = refuse
    this.root = root
    this.used = new Set()
  }

  /** The error for a module that resolves to a left-out path, or null. `file` is absolute, without a query. */
  leftOutError(file, issuer) {
    if (!this.root) return null
    const rel = relative(this.root, file).split(sep).join('/')
    if (rel.startsWith('..') || !isLeftOut(rel)) return null
    return new Error(
      `The community build must not load ${rel}, which the Community Edition leaves out: ${issuer || '(unknown importer)'} imports it`,
    )
  }

  apply(compiler) {
    compiler.hooks.normalModuleFactory.tap('CommunityReplacementPlugin', (factory) => {
      factory.hooks.beforeResolve.tap('CommunityReplacementPlugin', (resolveData) => {
        const request = resolveData?.request
        if (typeof request !== 'string') return
        const refused = this.refuse.find((name) => request === name || request.startsWith(`${name}/`))
        if (refused) {
          const from = resolveData.contextInfo?.issuer || '(unknown importer)'
          throw new Error(`The community build must not load ${refused}: ${from} imports ${request}`)
        }
      })
      factory.hooks.afterResolve.tap('CommunityReplacementPlugin', (resolveData) => {
        const data = resolveData.createData
        if (!data || typeof data.resource !== 'string') return
        const at = data.resource.indexOf('?')
        const file = at === -1 ? data.resource : data.resource.slice(0, at)
        const to = this.replacements.get(file)
        if (!to) {
          const error = this.leftOutError(file, resolveData.contextInfo?.issuer)
          if (error) throw error
          return
        }
        this.used.add(file)
        data.resource = at === -1 ? to : to + data.resource.slice(at)
        // Next keys a client component by resourceResolveData.path (its React Client Manifest, so the server and the
        // client agree on a module's id): the path must move too, or a replaced client component used by a server
        // component is missing from the manifest ("Could not find the module ... in the React Client Manifest").
        const resolved = data.resourceResolveData
        if (resolved && resolved.path === file) resolved.path = to
      })
    })
  }
}
