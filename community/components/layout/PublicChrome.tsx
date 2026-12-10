'use client'

/**
 * The Community Edition's replacement for components/layout/PublicChrome.tsx. A Community Edition server has no
 * marketing site, so a page outside the app (the sign-in, a forgotten password, a link from an email, an invite)
 * stands on its own, as each of those pages is drawn to.
 */
export function PublicChrome({ children }: { children: React.ReactNode }) {
  return (
    <main id="main-content" tabIndex={-1}>
      {children}
    </main>
  )
}
