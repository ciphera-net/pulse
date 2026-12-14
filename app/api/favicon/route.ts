import { NextRequest, NextResponse } from 'next/server'
import { readFaviconQuery } from './query'
import { EMAIL_FALLBACK_GLYPH, FAVICON_UPSTREAM_REQUIRED } from '@/lib/favicon-edition'

/**
 * Same-origin favicon proxy, resolved by Sigil.
 *
 * Two separate leaks had to be closed here, and only the first one was.
 *
 * 1. Browsers once loaded favicons straight from Google's s2 service, which
 *    sent every referrer/page domain — plus the user's IP — to Google from
 *    inside the authenticated app. Fixed by making the fetch server-side: the
 *    user's browser only ever talks to Pulse, and CSP's `img-src` no longer
 *    lists google/gstatic so a regression to a direct <img> fails loudly.
 *
 * 2. The *origin* was still calling Google. This route defaulted to
 *    `https://www.google.com/s2/favicons` whenever `FAVICON_UPSTREAM_URL` was
 *    unset — and production never set it. Staging adopted Sigil on 25-07-2026;
 *    production did not, and the default meant nothing broke, so nothing
 *    surfaced it. For roughly three weeks every domain a Pulse customer tracks
 *    was sent to a US company by a privacy product.
 *
 * That default is now gone, deliberately and permanently. `FAVICON_UPSTREAM_URL`
 * is REQUIRED; there is no fallback to fall back to. A misconfiguration returns
 * 503 and logs, rather than quietly resuming the leak — the whole reason the gap
 * survived is that its failure mode was "works fine".
 *
 * 🔴 Do not re-add a default here. If you need one for local development, set
 * the variable in `.env.local` and point it at a Sigil you run yourself.
 */

// * Sigil — the self-hosted, sovereign favicon resolver
// * (`Infra/Kubernetes/workloads/sigil/`). Nullable on purpose: a missing value
// * is a real state this route must handle explicitly, not something to paper
// * over with a sentinel. Read once at module load; changing it needs a rollout,
// * which is correct — it is deployment configuration, not a request input.
const UPSTREAM: string | null = process.env.FAVICON_UPSTREAM_URL ?? null

// * OPTIONAL second resolver, tried only when the primary fails or has no icon.
// * Unlike UPSTREAM this one may legitimately be absent — absent means "no
// * fallback configured", which is a supported deployment, not a misconfiguration.
// *
// * Production runs primary = Sigil on Bunny Magic Containers (42 regions, via
// * icons.ciphera.net), fallback = the SAME Sigil binary in-cluster. Two reasons
// * that pairing is worth the extra hop:
// *
// *   1. MC resolution is REGION-DEPENDENT. Measured 13-08-2026: stripe.com
// *      resolves through Bunny's CH PoP and 404s through DE1 — a bot-protection
// *      challenge served to some Bunny egress IPs and not others. Production
// *      only ever sees one PoP today (this route is a server-side proxy, so
// *      every fetch originates from the cluster), but Bunny can and does
// *      reroute, and the day it does the failure would look like "some icons
// *      randomly stopped working".
// *   2. It removes MC from the critical path entirely. An MC outage becomes a
// *      slower favicon, not a missing one.
// *
// * 🔴 The fallback must NOT share the primary's failure modes. Pointing both at
// * Bunny would make this decorative.
const FALLBACK_UPSTREAM: string | null = process.env.FAVICON_FALLBACK_UPSTREAM_URL ?? null

// * Sizes actually used by the app (see FAVICON_SERVICE_URL consumers).
const ALLOWED_SIZES = new Set(['16', '32', '64', '128'])

// * Bare hostname only — no scheme, port or path. Anything else 400s and the
// * <img> falls back to its icon.
const DOMAIN_RE = /^(?=.{4,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/

// * 🔴 AND THE FINAL LABEL MUST CONTAIN A LETTER. This is not cosmetic:
// * DOMAIN_RE alone accepts every IPv4 literal, because each of `10.0.0.1`'s
// * labels is a perfectly valid DNS label. The comment above this pair used to
// * claim it excluded "IP-literal shapes beyond dotted labels", which is
// * self-contradictory — an IPv4 literal IS dotted labels — and the code
// * matched the contradiction rather than the intent.
// *
// * 🔑 The test that was supposed to catch this passed for an unrelated reason.
// * It probed one address, 127.0.0.1, and Next <= 16.1.6 rewrote that single
// * value to `localhost` inside `nextUrl`; `localhost` then failed DOMAIN_RE for
// * having no dot at all. So the only address the guard ever rejected was
// * rejected by an upstream quirk, and every other literal was always accepted.
// * Next 16.4.1 preserves the value, which is what surfaced it (measured
// * 02-11-2026).
// *
// * A real TLD is never all digits, so requiring one letter in the last label
// * excludes IPv4 while keeping punycode TLDs (`example.xn--p1ai`) and
// * digit-leading labels (`3m.com`) working — a `[a-z]{2,63}` rule would have
// * broken the first of those.
const TLD_HAS_LETTER = /\.[a-z0-9-]*[a-z][a-z0-9-]*$/

// * `fallback=email`: the weekly summary email (Iris, summary_weekly) draws a favicon for each site and source, and
// * an email cannot fall back to a monogram the way <SiteFavicon> does on error: a 404 there is a broken-image box.
// * So, only when asked, a miss redirects to the neutral source glyph the email already uses (EMAIL_FALLBACK_GLYPH,
// * the edition's: lib/favicon-edition.ts; none in the Community Edition, which sends no email). The target is FIXED
// * there (never taken from the request), and without the parameter nothing changes: the dashboard keeps its 404 and
// * its monogram.

export async function GET(request: NextRequest) {
  // * Configuration is checked BEFORE the request is validated, and answers 503
  // * rather than the 404 the not-found path uses. Both choices are deliberate:
  // * a 404 is cached for an hour and renders as "that site has no icon", which
  // * is precisely how a broken upstream would hide. 503 + `no-store` is
  // * distinguishable in logs, distinguishable at the edge, and recovers the
  // * instant the variable is set — no cache to wait out.
  // * The Community Edition runs without an icon service by default (FAVICON_UPSTREAM_REQUIRED false): then every
  // * request is a miss, answered below as one, with no error.
  if (!UPSTREAM && FAVICON_UPSTREAM_REQUIRED) {
    console.error(
      '[favicon] FAVICON_UPSTREAM_URL is not set — refusing to resolve favicons. ' +
        'This route has no upstream default by design; set it to the Sigil endpoint ' +
        '(http://sigil.apps.svc.cluster.local/icon in-cluster).'
    )
    return new NextResponse(null, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }

  // * The RAW query, read one way (./query.ts says why): never `searchParams`, which decodes names and takes the
  // * first of two, so that a cache in front of this route could read the same address differently.
  const query = readFaviconQuery(request.nextUrl.search)
  const domain = query?.domain.toLowerCase() ?? ''
  const sz = query?.sz ?? '32'
  const emailFallback = query?.fallback === 'email'

  // * `no-store` on the refusal: a cache must never keep it under the address of a real icon.
  if (
    !query ||
    (query.fallback !== null && !emailFallback) ||
    !DOMAIN_RE.test(domain) ||
    !TLD_HAS_LETTER.test(domain) ||
    !ALLOWED_SIZES.has(sz)
  ) {
    return new NextResponse(null, { status: 400, headers: { 'Cache-Control': 'no-store' } })
  }

  // * Returns the image bytes, or null for "this resolver had no icon / failed".
  // * Null is the ONLY failure signal on purpose: the caller must not be able to
  // * tell a 404 from a timeout, because it treats them identically — both mean
  // * "ask the next resolver".
  async function resolveVia(base: string, timeoutMs: number): Promise<Response | null> {
    try {
      const upstream = await fetch(`${base}?domain=${encodeURIComponent(domain)}&sz=${sz}`, {
        // * Budget is passed in — see the call sites for the measured basis. Sigil
        // * needs a few seconds on a cold cache (it fetches the site's page, then
        // * candidate icons); once warm it is near-instant. Too tight a timeout
        // * shows a monogram for icons that would have resolved.
        signal: AbortSignal.timeout(timeoutMs),
        // * The CDN caches via the response headers below; keep Next's data
        // * cache out of the way so misses don't accumulate on disk.
        cache: 'no-store',
      })
      const contentType = upstream.headers.get('content-type') ?? ''
      if (!upstream.ok || !contentType.startsWith('image/')) return null
      const body = await upstream.arrayBuffer()
      return new NextResponse(body, {
        headers: {
          'Content-Type': contentType,
          'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800',
          'X-Content-Type-Options': 'nosniff',
        },
      })
    } catch {
      return null
    }
  }

  // 5s, not 10s. MEASURED 14-08-2026 across 20 never-before-fetched domains
  // through the production path: p50 0.42s, p90 1.26s, max 3.74s (and that max was
  // a *not-found*, i.e. the slowest thing this resolver does), zero over 5s. So 5s
  // is ~34% headroom over the worst observed cold miss.
  //
  // Why it was worth lowering: the budget only ever binds when the upstream is
  // BROKEN, and the way it broke on 13-08 was a HANG, not a refusal — the pull zone
  // had been deleted, DNS still resolved, connections just sat there. Every favicon
  // then paid the full timeout before falling back. Fast failure and slow failure
  // are not the same thing, and 10s of hang per icon is the difference between
  // "degraded" and "unusable".
  //
  // 🔴 Do not raise this back without re-measuring. The number is an empirical
  // claim about how long a real resolution takes, not a guess.
  if (UPSTREAM) {
    const primary = await resolveVia(UPSTREAM, 5000)
    if (primary) return primary
  }

  // * Second resolver, if one is configured. Same 5s budget as the primary, and
  // * for the same measured reason — it runs the SAME software (Sigil), so a cold
  // * resolution costs it the same 3.74s worst case. Giving it less would abort
  // * work that was about to succeed, in the exact situation where the primary has
  // * already failed and this is the last chance at a real icon.
  // *
  // * Worst case is therefore 5 + 5 = 10s, down from 14s. A favicon is decorative;
  // * beyond ~10s the monogram has already won and holding the connection open on
  // * every dashboard render costs more than the icon is worth.
  if (FALLBACK_UPSTREAM) {
    const secondary = await resolveVia(FALLBACK_UPSTREAM, 5000)
    if (secondary) return secondary
  }

  // * Neither resolver produced an icon. Short-cache it: at 3600s a domain that
  // * gains a favicon tomorrow keeps showing a monogram for an hour, and at 0 a
  // * genuinely icon-less domain re-queries both resolvers on every render.
  // * An email asked for the glyph instead of a 404 (EMAIL_FALLBACK_GLYPH): same short cache, so a domain that gains
  // * a favicon shows it in the next email.
  if (emailFallback && EMAIL_FALLBACK_GLYPH) {
    return new NextResponse(null, {
      status: 302,
      headers: { Location: EMAIL_FALLBACK_GLYPH, 'Cache-Control': 'public, max-age=300' },
    })
  }
  return new NextResponse(null, {
    status: 404,
    headers: { 'Cache-Control': 'public, max-age=300' },
  })
}
