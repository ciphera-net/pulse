import type { Metadata } from 'next'

// The install page behind a private link (R12, R96 to R99): its address is the link's secret. Like a shared report
// (app/r/[token]/layout.tsx), it is never a page for an index, and the link must not leave in a Referer:
// `referrer: 'no-referrer'` is a <meta name="referrer">, because the ingress sets the site-wide Referrer-Policy header
// over the app's own and a meta policy is what the browser applies to the page. The title names no site: link
// previews read this metadata, and the page reads the site only in the browser.
export const metadata: Metadata = {
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
  title: 'Add Pulse',
}

export default function InstallPageLayout({ children }: { children: React.ReactNode }) {
  return children
}
