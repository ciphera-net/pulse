import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { AUTHED_HOME } from '@/lib/routes'
import { STATUS_DOMAIN_PATHS, statusHostOf } from '@/lib/status-page/host'

// 🔑 THE MARKETING PAGES ARE NOT HERE (B7, 06-10-2026). Since the split they render in
// ciphera-net/pulse-website, which the Ingress sends `/`, the marketing pages, the
// category pages, /integrations, /vs/, /tools/, /blog, /sitemap.xml, /robots.txt,
// /llms.txt and /sys/seo-state to before this app sees the request. What remains below
// is what THIS app serves to a visitor with no session.
const PUBLIC_ROUTES = new Set([
  '/login',
  '/signup',
  '/auth/callback',
  // * The Community Edition's account pages (Community Edition plan §19): a forgotten password, a new password from a
  // * reset link, and an email change link, all opened signed out. Cloud's accounts are Ciphera ID's, so in Cloud
  // * these addresses answer 404 (app/forgot-password/page.tsx and the two beside it).
  '/forgot-password',
  '/reset-password',
  '/confirm-email',
  // * D43 — the ONE dashboard address the marketing `/pricing` page's plan
  // * buttons link to. The marketing app has no session, so the decision
  // * (signup vs. the plan switcher vs. the setup wizard) runs HERE instead; it
  // * must be reachable by an anonymous visitor exactly as /pricing itself is.
  // * See lib/auth/plan-destination.ts.
  '/start/plan',
  '/demo', // * The public demo: the real dashboard pages over a sample site (every page lives under /demo/, below)
  // * The claim page must be reachable UNAUTHENTICATED: the login round-trip
  // * loses deep links (ledger 5-3), so a bounced claim link would drop its
  // * token. The page itself tells a signed-out visitor to sign in and click
  // * the (durable) email link again; the API behind it still requires auth.
  '/open-source/claim',
  // * Its startups sibling, for the same reason. The route shipped in #568
  // * WITHOUT this entry — measured on staging and prod 05-09-2026: the
  // * open-source link answered 200 and the startups link 307'd to /login,
  // * which is precisely the bounce that drops the token.
  '/startups/claim',
  // * And the nonprofits sibling, for the same reason.
  '/nonprofits/claim',

  '/script.js', // * Tracking script – must load without auth for embedded sites (Shopify, etc.)
  // * The readable source published beside the minified script.js (05-09-2026).
  // * It is a public static asset for exactly the same reason script.js is, and
  // * WITHOUT this line it 307s to /login — measured on staging before promotion,
  // * which would have shipped a debuggability aid nobody outside an authenticated
  // * session could actually fetch from this origin.
  '/script.debug.js',
  // * The optional interaction-capture companion and its readable source.
  // * ⚠️ js.ciphera.net is the PRIMARY path every customer snippet uses; these
  // * entries only keep the pulse.ciphera.net mirror consistent with script.js,
  // * which is public for embedded sites. Without them the mirror 307s while the
  // * core serves 200 — an asymmetry that reads as a broken deploy.
  '/script.interactions.js',
  '/script.interactions.debug.js',
  // * The note a site owner's own-visits link leaves on their site (tracker 1.8.0). A core loaded from
  // * this mirror loads its note from here too.
  // * Static file in public/, so next-pwa precaches it like every public/ file outside next.config.ts's
  // * publicExcludes. A 307 to /login here fails the WHOLE service worker install (workbox aborts on one
  // * bad precache response), so the PWA never installs for signed-out visitors and every page load logs
  // * a fetch error. Same reason sw.js/workbox-*.js are excluded from the matcher below.
  '/script.note.js',
  '/script.note.debug.js',
  // * The Uptime module's maintenance notice (R39), the second tag a site pastes while it plans work: built and served
  // * beside the tracker, and as public as it is.
  '/notice.js',
  '/notice.debug.js',
  // * The history-import worker (PULSE-107, M2): a static script new Worker()
  // * loads from this origin, and public source in this public repo. Measured on
  // * staging 27-09-2026: without this entry a request with no session 307s to
  // * /login, so a Worker would be handed HTML instead of JavaScript — the same
  // * class of failure sw.js and the tracker files above are exempt from.
  '/workers/import.js',
])

const PUBLIC_PREFIXES = [
  '/share/',
  // * Every page of the demo (PUL-34): /demo/pages, /demo/funnels/<id>, … render the product's real
  // * pages over the sample site. A link to one of them, opened signed out, must not bounce to
  // * /login. 🔑 Nothing here may read the session: the edge caches /demo* for 300 s under a key that
  // * ignores cookies, so a redirect or a variation by session would be served to everyone.
  '/demo/',
  '/docs',
  '/join/',
  // * A shared report (PULSE-133): its reader has no Pulse account by design,
  // * and the page's own read is the anonymous /public/reports route. Covers
  // * /r/<token> and the PDF runner's /r/<token>/print.
  '/r/',
  // * A site's public status page (the Uptime module's phase 6, R41): /status/<the site's domain>, its feed.xml and its
  // * badge.svg (the matcher already skips .svg). Its readers are the site's visitors, who have no Pulse account.
  '/status/',
]

export function isPublicRoute(pathname: string): boolean {
  if (PUBLIC_ROUTES.has(pathname)) return true
  return PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix))
}

// * The card a WordPress plugin sends its administrator to (`/connect?wordpress=<id>`): it opens signed out too, and
// * offers "Create an account" and "Sign in" itself, carrying the request through either. Only with `wordpress` in the
// * query: the assistants' consent (`/connect?request=<id>`) keeps the sign-in gate below, which carries its query.
export function isPublicConnect(pathname: string, searchParams: URLSearchParams): boolean {
  return pathname === '/connect' && searchParams.has('wordpress')
}

const AUTH_ONLY_ROUTES = new Set(['/login', '/signup'])

// * THIS APP'S OWN SECTIONS: the first segment of every page or route under app/ (route groups unwrapped, api/ left to
// * the matcher). __tests__/middleware.test.ts reads app/ and fails when a section is missing here.
// *
// * 🔑 An address outside them is no page of this app. The Ingress sends every path the marketing app does not own
// * here, so a mistyped or retired link (a shared link to the cookie banner guide with an extra word, 10-11-2026) got
// * the sign-in redirect below: a visitor was asked to sign in to see a page that does not exist. Such a request now
// * goes through to the not-found page (404) for everyone, signed in or not. Pages inside a section keep the gate.
export const APP_SECTIONS: ReadonlySet<string> = new Set([
  'auth',
  'confirm-email',
  'connect',
  'demo',
  'forgot-password',
  'join',
  'login',
  'nonprofits',
  'open-source',
  'r',
  'reset-password',
  'settings',
  'setup',
  'share',
  'signup',
  'sites',
  'start',
  'startups',
  'status',
  'switch',
])

function isAppSection(pathname: string): boolean {
  return APP_SECTIONS.has(pathname.split('/')[1] ?? '')
}

// * The authenticated home. `/` belongs to the marketing app (the Ingress routes it
// * there), so on this app `/` only ever redirects: a signed-in visitor to here (the
// * site list / last-site entry point), anyone else to /login.
// *
// * 🔑 It now lives in lib/routes.ts because the auth callback needs the same
// * answer. A fresh signup used to land on `/` with no target, get redirected
// * here, RENDER the empty site list, and only then be pushed into the setup
// * wizard by a client effect — reported 08-09-2026 as a flash of "you have no
// * sites" on a brand-new account. The callback resolves its own destination
// * now, and this is the string it names when there is nothing else to resume.

// * The Host header of a request for the STAGING app. A set, because one deployment is
// * reached under more than one name, and matched POSITIVELY: an exact entry here is staging,
// * and anything else, including a host nobody has thought of, is not. A "not the production
// * host" test would noindex production the day the Host its edge forwards changed.
// *
// * 🔑 Behind the access proxy the pod is asked for the ORIGIN'S OWN NAME, not the name in the
// * browser's address bar, so the first entry is the one a request really carries; the second is
// * here in case the proxy ever forwards the Host unchanged.
// * Production hosts must never be added: __tests__/middleware.test.ts holds the list.
const STAGING_HOSTS: ReadonlySet<string> = new Set([
  // * The origin's own name: the Host the access proxy sends to the pod.
  'pulse-staging-sks.ciphera.net',
  // * The staging app's public name, the one in the browser.
  'pulse-staging.teleport.ciphera.net',
  // * The former public name. Drop it from the set once that name is retired.
  'pulse-staging.ciphera.net',
])
const STAGING_ROBOTS = 'User-agent: *\nDisallow: /\n'

// * A site's status page on the site's own domain (R25; lib/status-page/host.ts): the page, its feed and its badge are
// * served from the status routes under the visitor's own address, and every other address on that domain is a plain
// * 404, sessions, sign-in and the app included. GET and HEAD only: the app's own server actions (a session read the
// * page's providers make) get the 404 too, and treat it as "signed out".
export function statusDomainResponse(request: NextRequest, statusHost: string): NextResponse {
  const target = STATUS_DOMAIN_PATHS[request.nextUrl.pathname]
  if ((request.method !== 'GET' && request.method !== 'HEAD') || target === undefined) {
    return new NextResponse('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } })
  }
  const url = request.nextUrl.clone()
  url.pathname = `/status/${statusHost}${target}`
  return NextResponse.rewrite(url)
}

export function middleware(request: NextRequest) {
  const statusHost = statusHostOf(request.headers)
  if (statusHost) return statusDomainResponse(request, statusHost)

  const { pathname } = request.nextUrl
  const host = request.headers.get('host')
  const isStaging = host !== null && STAGING_HOSTS.has(host)

  // * Staging defence-in-depth. The former public name's CDN zone ships X-Robots-Tag too, but the
  // * access proxy adds nothing of the kind, so this app-level guarantee is the one that holds
  // * under every staging name. Answer /robots.txt with a blanket Disallow and tag every
  // * response noindex so a stray crawl of a staging host can never pollute the brand SERP.
  if (pathname === '/robots.txt') {
    // robots.txt is not auth-gated — handle it before any redirect logic.
    if (isStaging) {
      return new NextResponse(STAGING_ROBOTS, {
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      })
    }
    return withStagingHeader(NextResponse.next(), isStaging)
  }

  // * Pulse's OWN session cookies (per-app sessions S3), host-only on this
  // * origin. The apex `access_token` / `refresh_token` the ceremony writes on
  // * .ciphera.net still reach this host until S5, and they are deliberately
  // * NOT a session here: a browser holding only those is signed in to
  // * Ciphera ID, not to Pulse, and gets the sign-in gate — which passes it
  // * straight through the OAuth hop without a ceremony.
  const hasAccess = request.cookies.has('pulse_access')
  const hasRefresh = request.cookies.has('pulse_refresh')
  const hasSession = hasAccess || hasRefresh

  // * Authenticated user (with access token) hitting /login or /signup → send them home.
  // * Only check access_token; stale refresh_token alone must not block login (fixes post-inactivity sign-in).
  if (hasAccess && AUTH_ONLY_ROUTES.has(pathname)) {
    return withStagingHeader(NextResponse.redirect(new URL(AUTHED_HOME, request.url)), isStaging)
  }

  // * Signed-in visitor on `/` → their dashboard home. (The marketing app answers `/`
  // * in production and has its own copy of this redirect, middleware.ts there; this
  // * one covers any host whose Ingress sends `/` here — pulse-staging since B7.)
  if (hasSession && pathname === '/') {
    const home = new URL(AUTHED_HOME, request.url)
    // * PULSE-140: a GA4 sign-in whose state failed to verify lands its popup on
    // * `/?ga4=invalid_state`; carry that ONE parameter so /sites can say it.
    const ga4 = request.nextUrl.searchParams.get('ga4')
    if (ga4) home.searchParams.set('ga4', ga4)
    return withStagingHeader(NextResponse.redirect(home), isStaging)
  }

  // * Public route → allow through
  if (isPublicRoute(pathname) || isPublicConnect(pathname, request.nextUrl.searchParams)) {
    return withStagingHeader(NextResponse.next(), isStaging)
  }

  // * Not a page of this app → the not-found page (see APP_SECTIONS). `/` stays below: on this app it only redirects.
  if (pathname !== '/' && !isAppSection(pathname)) {
    return withStagingHeader(NextResponse.next(), isStaging)
  }

  // * Protected route without a session → redirect to login, CARRYING THE PATH.
  // 🔴 It used to redirect to a bare `/login`, so a cold visit to a deep link —
  // an emailed dashboard URL, a bookmarked settings page — signed you in and
  // then dropped you at the app's front door with no explanation, and the link
  // you followed appeared not to work. The mechanism to carry it already
  // existed and was already honoured by the auth callback
  // (`pulse_auth_return_to`); only this hop never filled it in.
  //
  // ⚠️ The value is NOT trusted here. The edge only echoes back a path it was
  // asked for; `/login` validates it with safeRedirectUrl before storing it,
  // and the callback validates it again on the way out.
  if (!hasSession) {
    const loginUrl = new URL('/login', request.url)
    const wanted = pathname + (request.nextUrl.search || '')
    if (wanted && wanted !== '/') loginUrl.searchParams.set('returnTo', wanted)
    return withStagingHeader(NextResponse.redirect(loginUrl), isStaging)
  }

  return withStagingHeader(NextResponse.next(), isStaging)
}

// * Tag every staging response noindex,nofollow. No-op on production hosts.
function withStagingHeader(response: NextResponse, isStaging: boolean): NextResponse {
  if (isStaging) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow')
  }
  return response
}

export const config = {
  matcher: [
    /*
     * Match all routes except:
     * - _next/static, _next/image (Next.js internals)
     * - favicon.ico, manifest.json, icons, images (static assets)
     * - sw.js, workbox-*.js (service worker — a redirect here breaks registration
     *   with a SecurityError; must be reachable without auth on every page)
     * - api routes (handled by their own auth)
     * robots.txt IS matched (unlike sitemap.xml/llms.txt) so the staging host can
     * serve a blanket-Disallow robots.txt and every response can be tagged noindex.
     */
    '/((?!_next/static|_next/image|favicon\\.ico|manifest\\.json|sitemap\\.xml|llms\\.txt|build-id\\.json|sw\\.js$|workbox-.*\\.js$|.*\\.png$|.*\\.svg$|.*\\.ico$|api/).*)',
    // * A status page's badge on the site's own domain (statusDomainResponse): the pattern above leaves every .svg
    // * out. On Pulse's own host this path is no page of this app either way.
    '/badge.svg',
  ],
}
