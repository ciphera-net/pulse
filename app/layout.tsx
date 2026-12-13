import { Toaster } from '@ciphera-net/facet'
import { UndoProvider } from '@ciphera-net/facet-hold'
import { AuthProvider } from '@/lib/auth/context'
import { TeamNamesProvider } from '@/lib/team-names/provider'
import SWRProvider from '@/components/SWRProvider'
import InteractionScript from '@/components/InteractionScript'
import PulseOwnTracker from '@/components/PulseOwnTracker'
import CdnWarmup from '@/components/CdnWarmup'
import ServiceWorkerRegister from '@/components/ServiceWorkerRegister'
import type { Metadata, Viewport } from 'next'
import { Geist, JetBrains_Mono } from 'next/font/google'
import LayoutContent from './layout-content'
import { rootMetadata } from '@/lib/root-metadata'
import { themeBootScript } from '@/lib/theme'
import { bootRecoveryScript } from '@/lib/boot-recovery'
import { githubReturnBootScript } from '@/lib/github-return'
import '@ciphera-net/facet/styles'
import '../styles/globals.css'

const geist = Geist({
  subsets: ['latin'],
  variable: '--font-geist-sans',
  display: 'swap',
})

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
})

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  themeColor: '#FD5E0F',
}

export const metadata: Metadata = rootMetadata

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className={`${geist.variable} ${jetbrainsMono.variable} dark`} suppressHydrationWarning>
      {/* Theme before first paint (PULSE-31). The server always renders `dark`,
          the default, so every page stays static. This blocking script swaps
          the class from the device's cached copy of the account's theme before
          the body paints, and to the device's own setting on a site's public
          status page (R65). suppressHydrationWarning above covers the difference.
          ThemeSync takes over once React runs. */}
      <head>
        {/* GitHub's way back to a site's page carries its code in the address's fragment (the GitHub App
            connection, S1). This moves it out of the address into the page's memory before anything is drawn or
            any other script reads the address, Pulse's own tracking tag included (lib/github-return.ts). */}
        <script dangerouslySetInnerHTML={{ __html: githubReturnBootScript() }} />
        <script dangerouslySetInnerHTML={{ __html: themeBootScript() }} />
        {/* A page that loaded without its files (the static host unreachable for a moment)
            reloads itself once the host answers, instead of staying on the bare skip link.
            Inline so it runs when every file failed; bounded (lib/boot-recovery.ts). */}
        <script dangerouslySetInnerHTML={{ __html: bootRecoveryScript() }} />
      </head>
      <body className="antialiased min-h-screen flex flex-col bg-background text-foreground">
        <CdnWarmup />
        {/* WCAG 2.1 A: first focusable element; visible only on keyboard focus */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:bg-brand-orange focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
        >
          Skip to content
        </a>
        {/* Pulse's own tracking tag, in a top-level window only: the home page
            frames /demo, and a frame is not a visit. Outbound-link tracking stays
            OFF on it (ruling, 08-09-2026); see components/PulseOwnTracker.tsx. */}
        <PulseOwnTracker />
        <ServiceWorkerRegister />
        {/* Interaction capture loads on the signed-out pages only; see
            components/InteractionScript.tsx. */}
        <InteractionScript />
        <SWRProvider>
          <AuthProvider>
            {/* One Undo bar for the whole app (PUL-28): a confirmed destructive
                action is sent only when its window runs out. Above the routes,
                so a delete that navigates (a site) keeps its Undo; inside the
                auth provider, whose session the deferred request needs. */}
            <UndoProvider>
              {/* Encrypted team names and members' addresses: draws nothing, runs for a
                  signed-in person on an app route, and needs the session above it. */}
              <TeamNamesProvider>
                <LayoutContent>{children}</LayoutContent>
              </TeamNamesProvider>
            </UndoProvider>
            <Toaster />
          </AuthProvider>
        </SWRProvider>
      </body>
    </html>
  )
}
