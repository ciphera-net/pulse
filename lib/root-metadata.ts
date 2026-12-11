import type { Metadata } from 'next'
import { shareCardImages, shareCardTwitter } from '@/lib/og'

// * The root layout's metadata (app/layout.tsx exports it as `metadata`). Its own module so the Community Edition,
// * whose server has another address and no share cards, replaces it in one place (community/lib/root-metadata.ts).

// * Canonical public origin — the base every relative metadata URL (OG image,
// * canonical) resolves against. Kept as a constant so the OG/Twitter blocks
// * and metadataBase never drift apart.
const SITE_URL = 'https://pulse.ciphera.net'
/** The product's name in Cloud's metadata: each page title's suffix and a card's site (the Community Edition's differs). */
export const SITE_NAME = 'Pulse Analytics'
// * Brand-led title (owner decision, 21-09-2026: "Pulse Analytics"). Used as the default
// * <title> and as the OG/Twitter title; child routes set a bare page name and
// * the template appends the brand — see `title` below.
const SITE_TITLE = 'Pulse Analytics: privacy-first web analytics'
const SITE_DESCRIPTION =
  'Pulse is privacy-first web analytics. It sets no cookies and does no fingerprinting. The script is about 3 KB, and your data is stored in Switzerland.'

export const rootMetadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: SITE_TITLE,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  keywords: ['analytics', 'privacy', 'web analytics', 'ciphera', 'GDPR'],
  authors: [{ name: 'Ciphera' }],
  creator: 'Ciphera',
  publisher: 'Ciphera',
  icons: {
    icon: '/favicon.ico',
    shortcut: '/favicon.ico',
    apple: '/apple-touch-icon.png',
  },
  manifest: '/manifest.json',
  robots: {
    index: true,
    follow: true,
  },
  // * Site-wide social defaults. Next.js shallow-merges metadata per top-level
  // * field: a child that declares its own `openGraph`/`twitter` REPLACES this
  // * block wholesale, so any route needing a share card must re-declare it.
  // * Every page here without a title of its own (sign-in, sign-up, an
  // * invitation, the plan claims) shows this block, and with it the home
  // * page's card (lib/og.ts).
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: SITE_URL,
    siteName: SITE_NAME,
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: shareCardImages('home'),
  },
  twitter: shareCardTwitter('home', { title: SITE_TITLE, description: SITE_DESCRIPTION }),
}
