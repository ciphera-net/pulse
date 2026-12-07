'use client'

import { Footer } from '@/components/Footer'
import { Header as MarketingHeader } from '@/components/marketing/Header'
import { AppLink } from '@/components/AppLink'

/**
 * Public/marketing: sticky header + footer, all on the bordered rail. The rail container (max-w-6xl + sm:border-x) is
 * identical on the header, this main, and the footer, so the two vertical lines run continuously top to bottom.
 * Sections/pages render inside it and supply their own px-6; full-bleed border-b sections span the rail width. No
 * horizontal padding here so section hairlines reach the rail edges.
 *
 * Its own module so the Community Edition, which has no marketing site, replaces this one frame and nothing else
 * (community/components/layout/PublicChrome.tsx).
 */
export function PublicChrome({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col min-h-screen">
      <MarketingHeader />
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl flex-1 sm:border-x sm:border-border"
      >
        {children}
      </main>
      <Footer LinkComponent={AppLink} />
    </div>
  )
}
