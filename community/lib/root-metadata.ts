import type { Metadata } from 'next'

// * The Community Edition's replacement for lib/root-metadata.ts: the root layout's metadata for a self-hosted server.
// * - No canonical address and no metadataBase: one image serves every domain, so the page's own origin is the only
// *   true one, and no metadata here is a relative URL that would need a base.
// * - No share card (community/lib/og.ts): a shared link shows the title and the description.
// * - Not indexed: a server's dashboard and sign-in are not a public site (its share links say noindex already).
// * - The description leaves out Cloud's sentence on where its data is stored: here that is the operator's choice.

const SITE_TITLE = 'Pulse Analytics: privacy-first web analytics'
const SITE_DESCRIPTION =
  'Pulse is privacy-first web analytics. It sets no cookies and does no fingerprinting. The script is about 3 KB.'

export const rootMetadata: Metadata = {
  title: {
    default: SITE_TITLE,
    template: '%s | Pulse Analytics',
  },
  description: SITE_DESCRIPTION,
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
    index: false,
    follow: false,
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    siteName: 'Pulse Analytics',
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
  twitter: { card: 'summary', title: SITE_TITLE, description: SITE_DESCRIPTION },
}
