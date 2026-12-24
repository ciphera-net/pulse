import type { NextConfig } from 'next'
import { writeFileSync } from 'fs'
import withPWAInit from "@ducanh2912/next-pwa"
import {
  buildEdition,
  communityCacheVersion,
  communityResolution,
  CommunityReplacementPlugin,
  LEFT_OUT_DESTINATION,
  leftOutRouteAddresses,
  PACKAGE_STAND_INS,
  REFUSED_PACKAGES,
} from './scripts/community-edition.mjs'
import { webManifestText } from './scripts/web-manifest.mjs'

// * The edition this build is for (Community Edition plan, §19): `PULSE_EDITION=community` makes the community
// * build, in which a file under community/ replaces the file at the same path (scripts/community-edition.mjs).
// * The community build runs on webpack only: Turbopack would load the Cloud files without a word.
const EDITION = buildEdition()
if (EDITION === 'community' && process.env.TURBOPACK) {
  throw new Error('The community build runs on webpack: use `npm run dev:community` or `npm run build:community`.')
}
// * Its resolution table: every community/ replacement, and every left-out route's stand-in (LEFT_OUT, ROUTE_STAND_INS).
const COMMUNITY_REPLACEMENTS = EDITION === 'community' ? communityResolution(process.cwd()) : new Map<string, string>()
// * And the left-out routes' addresses, which answer 404 as in the Community Edition's own tree (rewrites() below; none
// * in that tree, and none in Cloud).
const LEFT_OUT_ADDRESSES = EDITION === 'community' ? leftOutRouteAddresses(process.cwd()) : []

const withPWA = withPWAInit({
  dest: "public",
  // * NOT next-pwa's own registration: components/ServiceWorkerRegister.tsx calls
  // * window.workbox.register() in a top-level window only, so the /demo that
  // * pulse.ciphera.net's home page frames never installs the dashboard's worker.
  register: false,
  disable: process.env.NODE_ENV === "development",
  // * 🔴 NO RELOAD WHEN THE NETWORK COMES BACK (27-11-2026). next-pwa's client entry calls
  // * location.reload() on every `online` event unless this is false. A Mac fires `online`
  // * the moment it wakes, before DNS and the static host (static.ciphera.net)
  // * answer, so the reload loaded the page without its stylesheets and scripts and left an
  // * open window showing only "Skip to content", with nothing retrying (reproduced 27-11:
  // * Pulse/docs/audits/16-11-2026-blank-dashboard-and-performance-reports.md §7). Data still
  // * refreshes on reconnect without it: the dashboard's SWR config revalidates on reconnect
  // * (lib/swr/dashboard.ts), and the session refresh listens for `online` itself.
  // * __tests__/pwa-precache.test.ts pins this value.
  reloadOnOnline: false,
  // * 🔴 NO START-URL RULE (27-11-2026). The manifest's start_url is `/`, which answers a
  // * signed-in visitor with a redirect to /sites; next-pwa's start-url rule turned that redirect
  // * into an EMPTY 200 and kept it, so the installed app opened offline on a blank page that
  // * holds no script and never recovered (measured 27-11, audit §7).
  // * 🔴 THE SWITCH IS `dynamicStartUrl`, NOT `cacheStartUrl`. next-pwa 10.2.9 adds the rule
  // * whenever `dynamicStartUrl` is true (its default) and never reads `cacheStartUrl`: the worker
  // * built with only `cacheStartUrl: false` (pulse#1126) still registered it, measured on the
  // * deployed /sw.js 27-11. `cacheStartUrl` stays false so a plugin version that does read it
  // * cannot precache `/` instead. scripts/check-pwa-output.mjs (postbuild) reads the BUILT sw.js
  // * and fails a build that registers the rule; __tests__/pwa-precache.test.ts pins both values
  // * and proves which one the plugin reads.
  // * Without the rule, `/` falls to the `pages` rule like every page, which keeps the redirect
  // * itself (an opaqueredirect, not an empty 200). An offline launch follows it to the stored
  // * /sites page, which draws itself when the network returns (measured 27-11 with /signup, the
  // * same middleware redirect: drawn 2 s after the network returned, no reload).
  dynamicStartUrl: false,
  cacheStartUrl: false,
  // * The tracker must NOT be in the SW precache.
  // * Workbox aborts the ENTIRE install when any one precache fetch fails, and
  // * script.js is exactly the kind of URL content blockers kill — one blocked
  // * fetch turned into a dead service worker for that visitor (observed
  // * 01-09-2026, Vemetric comparison audit §10). The tracker is for CUSTOMER
  // * sites anyway; the dashboard shell never imports it.
  // *
  // * 🔴 EVERY ENTRY NEEDS ITS LEADING `!`. next-pwa appends these to its own
  // * fast-glob list after `**/*`, so a bare "script.js" is one more POSITIVE
  // * pattern — it matched a file `**/*` had already matched, and excluded
  // * nothing. Measured 27-09-2026: all three files were still selected for the
  // * precache until the `!` was added. __tests__/pwa-precache.test.ts runs the
  // * real glob over these patterns so a bare entry fails a test.
  // *
  // * workers/**: the analytics-import worker (scripts/build-worker.mjs). It is
  // * fetched by path when an import starts, and a precached copy would outlive
  // * the deploy that replaced it.
  // * notice.js (the Uptime module's maintenance notice) is for customer sites too, and its name is one a blocker of
  // * cookie and consent notices may kill: one blocked precache fetch would leave the dashboard with no service worker.
  publicExcludes: ["!script.js", "!notice.js", "!notice.debug.js", "!workers/**"],
  // * 🔴 ...AND out of the RUNTIME cache. next-pwa's default runtime caching
  // * answers every `*.js` request StaleWhileRevalidate ("static-js-assets", 24 h),
  // * and a dedicated worker's script fetch goes through the page's service
  // * worker — so without this rule the first import after a deploy would run the
  // * PREVIOUS build's worker, served from cache, while the cache refreshed behind
  // * it. Custom rules are registered ahead of the defaults, and the first match
  // * wins. `extendDefaultRuntimeCaching` keeps every default rule as it was.
  extendDefaultRuntimeCaching: true,
  workboxOptions: {
    runtimeCaching: [
      {
        urlPattern: /\/workers\/import\.js$/i,
        handler: "NetworkOnly",
        options: { cacheName: "import-worker" },
      },
      // * End-to-end encrypted team names (design §6.5, review L3): a person's sealed key and a
      // * team's directory are ciphertext, but nothing of the feature may sit in Cache Storage, and a
      // * stale directory must never feed the reconcile. The default `cross-origin` rule would keep
      // * them NetworkFirst for an hour. The same holds for the team-emails directory (design §16.3).
      // * 🔴 A FUNCTION, NOT A REGEXP: Workbox matches a RegExp against
      // * a cross-origin URL only when the match starts at index 0 of the full URL, so a path pattern
      // * would match nothing on the API's origin, silently. It is serialised into the worker, so it
      // * may not refer to anything outside itself.
      {
        urlPattern: ({ url }: { url: URL }) =>
          /^\/api\/v1\/(?:me\/team-key|organizations\/[^/]+\/team-(?:names|emails))$/.test(url.pathname),
        handler: "NetworkOnly",
        options: { cacheName: "team-names" },
      },
    ],
  },
})

// * ═══ /_next/static/* IS SERVED FROM ITS OWN CDN ZONE ═══
// *
// * WHY: pulse.ciphera.net moves to Bunny Magic Containers, and an MC rollout is
// * PROGRESSIVE — ~10-15 minutes across its region set. Next.js HTML references
// * content-hashed chunks, so a mixed-version fleet 404s in BOTH directions: old HTML
// * asking an already-updated region for a chunk it no longer has, AND new HTML asking
// * a not-yet-updated one. Simply not purging static only ever covered the first case.
// * At 1489 real req/h that is hundreds of sessions per deploy — which is why this is a
// * PREREQUISITE for the MC migration, not an optimisation (frontends plan §3.5).
// *
// * Chunks now come from a storage-backed zone that KEEPS EVERY BUILD'S OUTPUT, so the
// * URL a given HTML references is always resolvable whichever app version answers.
// *
// * 🔴 The upload in .woodpecker/deploy.yml runs BEFORE the rollout and FAILS the deploy
// * if it cannot complete. That ordering is load-bearing: with a prefix set, an image
// * whose assets were never uploaded serves a page where EVERY chunk 404s.
// *
// * ⚠️ DEFAULTS TO EMPTY ON PURPOSE. An unset build arg degrades to serving assets from
// * the app itself — the site works, it just loses the decoupling. The alternative
// * (baking the production URL in as the default, which is what `help` did) would make a
// * STAGING build silently serve PRODUCTION chunks, i.e. a different build's JavaScript.
// * Safe degradation beats a wrong default. The pipeline asserts the prefix actually shipped, so
// * "silently off" is caught rather than trusted: production against the live HTML after deploy,
// * staging against the built image before the rollout (.woodpecker/deploy.yml).
const ASSET_PREFIX = process.env['NEXT_PUBLIC_ASSET_PREFIX'] ?? ''

// * ═══ SERVER ACTIONS MUST ACCEPT THIS APP'S OWN PUBLIC HOST ═══
// *
// * Next answers a Server Action only if the request's `Origin` host equals the host the pod was
// * asked for (x-forwarded-host, else Host), or is listed in experimental.serverActions.allowedOrigins.
// * Otherwise it logs "does not match origin header ... Aborting the action." and answers 500
// * "Invalid Server Actions request." This app's five actions (app/actions/auth.ts) carry the
// * sign-in code exchange and the session read that every page load makes, so a refusal here is a
// * dashboard that cannot sign in and cannot prime its Bearer.
// *
// * Behind a reverse proxy that presents the ORIGIN'S OWN NAME as Host (the staging app sits behind
// * one), the browser's Origin is the public host and the pod sees another, so the two never match.
// * The public host is what is registered as the OAuth redirect_uri and baked in as the app URL,
// * so it is read from the one place that already says so, NEXT_PUBLIC_APP_URL, and no new setting
// * exists to drift from it.
// *
// * In production this lists the production host and is a NO-OP: the Host the edge forwards already
// * equals it. A standalone build embeds the resolved config in server.js, so the value is fixed at
// * build time. Unset or unparsable gives [] (Next's own default), never a guess.
// *
// * lib/__tests__/server-actions-origins.test.ts holds the derivation.
const APP_HOST = (() => {
  try {
    return new URL(process.env['NEXT_PUBLIC_APP_URL'] ?? '').host
  } catch {
    return ''
  }
})()

// * The zone that serves those chunks, under BOTH of its names since
// * 27-11-2026: `static.ciphera.net`, Ciphera's own name (a CNAME to the same zone, the same
// * dedicated bucket: NOT cdn.ciphera.net, see script-src below), and `ciphera-app-static.b-cdn.net`,
// * the name every build used until then. The b-cdn name stays for 30 days after the builds move
// * to the new name: open tabs, cached pages and installed apps' service workers still ask for it.
// * Plan: Pulse/docs/plans/27-11-2026-first-party-static-host-plan.md.
// * Kept as a constant because it appears in FOUR CSP directives and a typo in any one of them is
// * a blank page, not an error; lib/__tests__/csp-asset-host.test.ts fails a build whose asset
// * prefix (.woodpecker/push.yml) names a host these four directives do not allow.
// * ⚠️ The b-cdn name is NOT covered by the `https://*.ciphera.net` already present in
// * connect-src, so every directive spells out both names.
const ASSET_CDN = 'https://static.ciphera.net https://ciphera-app-static.b-cdn.net'

// * CSP directives — restrict resource loading to known origins.
// *
// * ONE function builds every CSP this app sends, parameterised by the single directive that
// * differs: who may frame the page. A second hand-written copy for /demo would drift from
// * this one the first time a source is added to either, and the page that drifted would be
// * the one inside the marketing page's frame.
// *
// * The Community Edition's build names no other host at all (communityCsp): its server serves
// * the pages, their files, the API and the images (/assets) from one origin, and its dashboard
// * frames nothing and runs no WebAssembly (the vault and its OPAQUE core are Cloud's).
function communityCsp(): string {
  const dev = process.env.NODE_ENV === 'development'
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${dev ? ' http://localhost:* ws://localhost:*' : ''}`,
    "worker-src 'self' blob:",
    "frame-src 'none'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ')
}

function buildCsp(frameAncestors: "'none'" | "'self'"): string {
  if (EDITION === 'community') return communityCsp()
  return [
    "default-src 'self'",
    // Next.js requires 'unsafe-inline' for its bootstrap scripts; 'unsafe-eval' only in dev (HMR).
    // 'wasm-unsafe-eval' lets the browser compile/instantiate the @ciphera-net/tessera OPAQUE
    // WASM core (settings re-auth) — without it WebAssembly.instantiate is CSP-blocked and the
    // re-auth ceremony fails at runtime. It permits WASM compilation only, not arbitrary eval.
    // 🔴 ASSET_CDN is a DELIBERATE WIDENING of script-src. It is our own zone and serves
    // nothing but build output, but it does mean a compromise of that bucket is script
    // execution on the authenticated dashboard. That is precisely why it is a DEDICATED
    // storage zone with its own write credential (Woodpecker org secret
    // `app_static_storage_password`) rather than the shared cdn.ciphera.net assets bucket:
    // the credential used for routine image uploads must not gain script execution here.
    // js.tiptoey.com (21-12-2026): pulse.ciphera.net's own analytics tag (components/PulseOwnTracker.tsx) and the
    // files that tag loads from beside itself (its note and its interaction companion). It sends to
    // events.tiptoey.com (connect-src).
    `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://js.ciphera.net https://js.tiptoey.com https://api.help.ciphera.net ${ASSET_CDN}${process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' 'unsafe-inline' ${ASSET_CDN}`,
    // * google/gstatic were only ever here for favicons — those now go through
    // * the same-origin /api/favicon proxy, and CSP enforces that nothing
    // * regresses to loading them from Google directly.
    "img-src 'self' data: blob: https://ciphera.net https://captcha.ciphera.net https://*.cartocdn.com https://cdn.ciphera.net",
    // next/font emits its woff2 files under /_next/static/media, so they move with the rest.
    // cdn.ciphera.net (01-12-2026): the copy of Geist the boot message uses when the static host is what failed
    // (lib/boot-recovery.ts, BOOT_MESSAGE_FONT). Fonts only: this zone stays out of script-src (see above).
    `font-src 'self' ${ASSET_CDN} https://cdn.ciphera.net`,
    // js.tiptoey.com is here as well as in script-src (24-12-2026): once a browser has this app's service worker, the
    // worker fetches every cross-origin file itself, the own analytics tag included, and a worker's fetches are held to
    // the connect-src served with /sw.js. Without it the tag loaded for a first visit and failed for every returning
    // browser, on the marketing pages too (the worker is scoped to /).
    `connect-src 'self' https://*.ciphera.net wss://*.ciphera.net https://ciphera.net https://js.tiptoey.com https://events.tiptoey.com https://cdn.jsdelivr.net https://*.cartocdn.com ${ASSET_CDN}${process.env.NODE_ENV === 'development' ? ' http://localhost:* ws://localhost:*' : ''}`,
    "worker-src 'self' blob:",
    // 🔴 FRAMING NEEDS PERMISSION ON BOTH SIDES, AND MISSING EITHER IS SILENT.
    // `frame-ancestors` on id.ciphera.net says who may frame IT; `frame-src` here
    // says what THIS page may frame. Measured 10-09-2026: with the identity
    // provider correctly relaxed and the allowlist correctly served, the
    // vault-key hand-off still timed out — because this line did not name it, and
    // a blocked frame simply never loads. The key-bridge design named only the
    // first half; this is the second.
    "frame-src https://api.help.ciphera.net https://id.ciphera.net",
    // * Nothing may frame Pulse, except Pulse itself on /demo. X-Frame-Options: DENY (below)
    // * already says so to every current browser; this is the CSP form the MCP consent page's
    // * threat model names (T3, clickjacking the Allow button — PULSE-41), and the one that
    // * wins where both are honoured.
    // * 'none' is the answer for every route but one: the marketing home page frames /demo
    // * (PUL-34, D9), and /demo alone answers 'self' (the demo header rule below).
    `frame-ancestors ${frameAncestors}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://*.ciphera.net",
  ].join('; ')
}

const CSP = buildCsp("'none'")
// * The same policy for /demo: only the frame-ancestors directive differs.
const DEMO_CSP = buildCsp("'self'")

const BUILD_ID = Date.now().toString()
writeFileSync('public/build-id.json', JSON.stringify({ buildId: BUILD_ID }))
// * The web manifest of the edition being built (scripts/web-manifest.mjs): its name differs by edition and both editions
// * serve it from public/, so it is written here for each build rather than kept in git.
writeFileSync('public/manifest.json', webManifestText(EDITION))

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_BUILD_ID: BUILD_ID,
    NEXT_PUBLIC_PULSE_EDITION: EDITION,
  },
  reactStrictMode: true,
  // * No `X-Powered-By: Next.js`. The cluster's ingress stripped it on the way out; served
  // * from anywhere else, nothing would, so the app stops sending it.
  poweredByHeader: false,
  // * Production only — `next dev` must keep serving its own assets, and an empty
  // * prefix must stay a no-op rather than emitting `//_next/...`.
  ...(process.env.NODE_ENV === 'production' && ASSET_PREFIX ? { assetPrefix: ASSET_PREFIX } : {}),
  // * Enable standalone output for production deployment
  output: 'standalone',
  // * Privacy-first: Disable analytics and telemetry
  productionBrowserSourceMaps: false,
  // * `next build` does not type-check. The test lane (.woodpecker/test.yml, `npm run type-check`) checks every pull
  // * request, as a required check, and every push to main. The build's own pass repeated that work, and it was the
  // * build step's memory peak: on 15-11-2026 the step was killed at its 3 GiB limit three times in a row, each time
  // * in "Running TypeScript" right after the compile finished (.woodpecker/push.yml, next-build).
  typescript: { ignoreBuildErrors: true },
  experimental: {
    // * The production build runs webpack's server, edge and client compilers in worker processes, each with its own
    // * heap. Next turns that worker on by itself only for a config WITHOUT a custom `webpack` function, and this one
    // * has one (below), so the three compilers shared one heap under push.yml's --max-old-space-size=1280. On
    // * 09-12-2026 that heap ran out ("JavaScript heap out of memory", exit 134, pipeline 3362) right after "Compiling
    // * for client (static)". The same tree, cold, under the same cap: out of heap with the shared heap, built in 41 s
    // * with the worker (peak RSS of the whole build 1,747 MiB, inside the step's 3 GiB).
    webpackBuildWorker: true,
    optimizePackageImports: ['@phosphor-icons/react'],
    // * See APP_HOST above.
    serverActions: { allowedOrigins: APP_HOST ? [APP_HOST] : [] },
  },
  // @ciphera-net/tessera ships a WASM OPAQUE core (settings re-auth). Keep it out of
  // the server bundle — it is a client-only SDK loaded via init() in the browser — so
  // the server build never tries to bundle the .wasm binary.
  serverExternalPackages: ['@ciphera-net/tessera'],
  // Turbopack (next dev) path: stub Node's `fs` for the BROWSER bundle only. The
  // SDK's isomorphic loader references a Node WASM target (`require('fs')`) that is
  // never reached client-side (isNode() === false) but is still traversed by the
  // bundler. A `turbopack` block is also required to pair with the webpack fallback
  // below — a webpack config without one is a hard build error in Next 16.
  turbopack: {
    resolveAlias: {
      fs: { browser: './lib/tessera-fs-stub.js' },
    },
  },
  // Webpack path (next build --webpack — Pulse's production build): enable
  // asyncWebAssembly + emit tessera_bg.wasm as a static asset, and stub `fs` for the
  // browser bundle (mirrors the Turbopack alias above).
  webpack: (config) => {
    if (EDITION === 'community') {
      // * 🔴 ITS OWN WEBPACK CACHE. The persistent cache keys a resolved module by its request, not by this build's
      // * aliases, so a Cloud build after a community build in the same checkout reused the community stand-ins
      // * (measured 07-12-2026: the Cloud login chunk held the stand-in). CI builds start clean; a laptop does not.
      // * The Cloud-only packages are refused outright: any import of one fails the build, with the importer named
      // * (every importer has a replacement since 07-12-2026; .woodpecker/community.yml checks the output too).
      const refuse = REFUSED_PACKAGES
      if (config.cache && typeof config.cache === 'object') {
        const cache = config.cache as { name?: string; version?: string }
        config.cache = {
          ...config.cache,
          name: `${cache.name ?? 'webpack'}-community`,
          // * And a fresh cache whenever the replacement table or the refusals change: the cache is invalidated by
          // * config files only, and a new file under community/ is not one (scripts/community-edition.mjs).
          version: `${cache.version ?? ''}|ce-${communityCacheVersion(process.cwd(), COMMUNITY_REPLACEMENTS, refuse)}`,
        }
      }
      config.plugins = [...(config.plugins || []), new CommunityReplacementPlugin(COMMUNITY_REPLACEMENTS, refuse, process.cwd())]
      config.resolve = config.resolve || {}
      config.resolve.alias = {
        ...config.resolve.alias,
        ...Object.fromEntries(Object.entries(PACKAGE_STAND_INS).map(([name, file]) => [`${name}$`, `${process.cwd()}/${file}`])),
        // * The replacements at RESOLUTION time, keyed by the absolute path (with and without its extension, as the
        // * resolver asks for both): every part of Next then sees the community file from the start. A swap made only
        // * after resolution left a replaced client component used by a server layout out of the page's server
        // * chunks (measured 07-12-2026: `/connect` prerender, "i[a] is not a function").
        ...Object.fromEntries(
          [...COMMUNITY_REPLACEMENTS].flatMap(([original, replacement]) => [
            [`${original}$`, replacement],
            [`${original.replace(/\.(ts|tsx|js|jsx|mjs|cjs)$/, '')}$`, replacement],
          ]),
        ),
      }
    }
    config.experiments = { ...config.experiments, asyncWebAssembly: true, layers: true }
    config.module.rules.push({ test: /\.wasm$/, type: 'asset/resource' })
    config.resolve = config.resolve || {}
    config.resolve.fallback = { ...config.resolve.fallback, fs: false }
    return config
  },
  images: {
    // * The Community Edition's server fetches no image from another host: its images are its own (/assets).
    remotePatterns: EDITION === 'community' ? [] : [
      // * `www.google.com/s2/favicons**` was removed 13-08-2026. It was the last
      // * standing permission for Google in this app: favicons have gone through
      // * the same-origin `/api/favicon` proxy (rendered `unoptimized`) for
      // * months, so the pattern granted nothing that was in use — but it left
      // * the door open for an <Image src> pointing straight at Google to start
      // * working again without tripping CSP review. See app/api/favicon/route.ts.
      {
        protocol: 'https',
        hostname: 'ciphera.net',
      },
      {
        protocol: 'https' as const,
        hostname: 'cdn.ciphera.net',
      },
    ],
  },
  async headers() {
    return [
      {
        // * Prevent CDN/browser from serving stale HTML after deploys.
        // * Static assets (/_next/static/*) are content-hashed and cached separately by Next.js.
        // * /api/favicon sets its own long-lived Cache-Control (the CDN must cache
        // * it, or every favicon render becomes an origin hit + upstream fetch).
        source: '/((?!_next/static|_next/image|api/favicon).*)',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, must-revalidate' },
        ],
      },
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            // * `browsing-topics=()` is the current opt-out. It replaced
            // * `interest-cohort=()`, which named the withdrawn FLoC proposal — no
            // * browser has recognised that feature since, and Chrome logged
            // * "Unrecognized feature: 'interest-cohort'" on every page load.
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), browsing-topics=()',
          },
          { key: 'X-XSS-Protection', value: '1; mode=block' },
          // * The marketing split (PULSE-158, plan §6): pulse.ciphera.net is served by
          // * TWO apps behind one Ingress, and the route test proves each path reaches the
          // * right one by this header. The marketing app sends `website`.
          { key: 'x-pulse-app', value: 'dashboard' },
          // ⚠️ AUTHORITATIVE COPY IS AT THE EDGE, NOT HERE.
          // Traefik's `security-headers` middleware (applied to every router via
          // `default-chain`, see Infra/Kubernetes/addons/20-traefik/middlewares.yaml)
          // sets this header and OVERWRITES whatever the app sends. This value is kept
          // in sync with it so the file does not describe a policy we do not ship; it is
          // defence-in-depth for any path that ever bypasses that middleware.
          //
          // It previously read `max-age=63072000; includeSubDomains; preload`, which was
          // dead config: the wire has always carried max-age=31536000 and no `preload`.
          // 🔴 Do NOT re-add `preload` here. Preload is a one-way commitment recorded as
          // an explicit decision at middlewares.yaml (`stsPreload: false`); adding
          // it in this file changes nothing on the wire and only re-creates the illusion.
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains',
          },
          { key: 'Content-Security-Policy', value: CSP },
        ],
      },
      // * /demo is the only page that may be framed, and only by its own origin: the marketing
      // * home page (pulse.ciphera.net's hero, PUL-34 D9) shows it inside the device. Both
      // * headers, because each is what some browser honours.
      // *
      // * 🔴 ORDER IS THE MECHANISM. Next applies every matching rule in the order listed and a
      // * later rule's header REPLACES an earlier rule's of the same key (resolve-routes.js:
      // * `resHeaders[key] = value`, measured on next 16.1.6; set-cookie alone appends). So this
      // * block must stay AFTER the catch-all above, must repeat each key spelled exactly as
      // * above (keys are case-sensitive in that map, so a differently-cased twin would be a
      // * second header, not a replacement), and must carry the WHOLE CSP, not the directive.
      // * lib/__tests__/csp-frame-ancestors.test.ts evaluates these rules the way Next does.
      // * `/demo` and `/demo/:path*` are listed separately so the bare path never depends on how
      // * `:path*` treats an empty tail.
      {
        source: '/demo',
        headers: [
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Content-Security-Policy', value: DEMO_CSP },
        ],
      },
      {
        source: '/demo/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Content-Security-Policy', value: DEMO_CSP },
        ],
      },
      {
        // * PULSE-133: a report page's URL is its secret (/r/<token>). noindex keeps it
        // * out of search. The ingress overwrites Referrer-Policy with the site-wide
        // * value (measured on staging, 29-09-2026), so the policy that actually holds
        // * is the no-referrer <meta> in app/r/[token]/layout.tsx; this header only
        // * helps where the app's own header reaches the browser.
        source: '/r/:path*',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
    ]
  },
  async redirects() {
    return [
      // /docs was rewritten to a third-party documentation host that answered 404 for every path. The product's
      // documentation is docs.ciphera.net/pulse; the old paths do not map onto it, so every one lands on its start.
      { source: '/docs', destination: 'https://docs.ciphera.net/pulse', permanent: true },
      { source: '/docs/:path*', destination: 'https://docs.ciphera.net/pulse', permanent: true },
      {
        source: '/dashboard',
        destination: '/',
        permanent: true,
      },
      // PageSpeed became Performance. The old path is BOOKMARKABLE and is linked
      // from notification emails already delivered, so it has to keep resolving —
      // a rename that 404s the previous URL is a rename that loses the reader.
      //
      // The name went because it was Google's: "PageSpeed" IS PageSpeed Insights,
      // and this instrument stopped calling Google's API at the 14-08-2026 cutover
      // to a self-hosted Lighthouse. It also described one of the four categories
      // it reports (performance, accessibility, best practices, SEO).
      {
        source: '/sites/:id/pagespeed',
        destination: '/sites/:id/performance',
        permanent: true,
      },
      {
        source: '/sites/:id/pagespeed/:path*',
        destination: '/sites/:id/performance/:path*',
        permanent: true,
      },
      // The in-app inbox went on 20-10-2026: Pulse notifications are email-only.
      // `/notifications` is bookmarkable and older emails fell back to it, so it
      // keeps resolving, to the page that controls those emails. Only the page
      // route: the API's /notifications/preferences is a different host and path.
      {
        source: '/notifications',
        destination: '/settings/account/notifications',
        permanent: true,
      },
      // NOTE: the former `/integrations/:slug` → docs.ciphera.net redirects were
      // removed. They shadowed the real per-integration guide pages
      // (app/integrations/[slug]) and pointed at a defunct host (docs moved to
      // help.ciphera.net). Each guide page now links out to help.ciphera.net
      // via the registry's docsSlug.
    ]
  },
  // * The community build's left-out routes answer 404 (scripts/community-edition.mjs, leftOutRouteAddresses). Each one's
  // * page here is a stand-in that calls notFound(), which a layout drawing its page only in the browser (the site's,
  // * the setup flow's) turned into "Page not found" with a 200. Rewritten before the router looks, to an address no
  // * route has, the request gets the router's own 404, as in the Community Edition's tree, where the route is absent.
  ...(LEFT_OUT_ADDRESSES.length > 0
    ? {
        async rewrites() {
          return { beforeFiles: LEFT_OUT_ADDRESSES.map((source) => ({ source, destination: LEFT_OUT_DESTINATION })), afterFiles: [], fallback: [] }
        },
      }
    : {}),
}

export default withPWA(nextConfig)
