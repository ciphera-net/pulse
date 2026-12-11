import type { Metadata } from 'next'
import PublicShareRoot from '@/components/public/PublicShareRoot'
import { shareCardImages, shareCardTwitter } from '@/lib/og'
import { SITE_NAME } from '@/lib/root-metadata'

// * Static, static-safe metadata for the public share dashboard.
// *
// * This is the card social crawlers unfurl for direct share links (/demo has
// * its own, in app/demo/layout.tsx). It is deliberately STATIC: the
// * previous generateMetadata did a per-request server-side fetch to build a
// * per-domain title, but that call targeted the API without its `/api/v1`
// * prefix, so it always 404'd and silently fell back to exactly the copy
// * below — a wasted round-trip and latency on the highest-traffic public
// * link for no observable benefit. A plain static object guarantees a sane
// * title/description card with zero runtime dependency on the API being
// * reachable.
// The page's name, as the settings call it; the root layout's template adds the product's name (lib/root-metadata.ts:
// " | Pulse Analytics" in Cloud, " | Pulse Community Edition" in that edition).
const title = 'Public dashboard'
const description = "View this site's public stats in Pulse, privacy-first web analytics."

export const metadata: Metadata = {
  // 🔴 noindex, and it is not belt-and-braces with robots.txt — it is the half that
  // works. app/robots.ts already sends `Disallow: /share/`, but robots.txt is an
  // instruction only well-behaved crawlers follow, and anything that fetches the page
  // regardless — an archiver, a link-preview bot, a crawler that ignores robots.txt —
  // was reading the app's default `index, follow` and being told to index a customer
  // dashboard. The two directives disagreed; now they agree.
  robots: { index: false, follow: false, nocache: true },
  title,
  description,
  openGraph: {
    title,
    description,
    siteName: SITE_NAME,
    type: 'website',
    images: shareCardImages('share'),
  },
  // summary_large_image + the share link's card, as on every other page: 'summary'
  // with no image rendered share links as a bare small-format stub on X while
  // LinkedIn (og: tags) got the full card — the two crawlers saw different
  // pages for the single most-shared URL family in the product. Next fills the
  // title and description from `openGraph` above.
  twitter: shareCardTwitter('share'),
}

// A share link is the product's pages in a public read-only mode (PUL-34): this layout mounts
// the public shell for the link's site, and the pages under it are the same components
// /sites/<id> renders. Which of them the link serves is decided from the site's public view
// (components/public/PublicShareRoot.tsx), and the password gate lives there too.
export default async function ShareLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return <PublicShareRoot siteId={id}>{children}</PublicShareRoot>
}
