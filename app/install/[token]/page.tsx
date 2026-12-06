'use client'

import { Suspense } from 'react'
import { useParams } from 'next/navigation'
import { InstallPage } from '@/components/install-page/InstallPage'

// pulse.ciphera.net/install/<token>: the install page behind a private link (R96 to R99). Public (middleware
// PUBLIC_PREFIXES), standalone for everyone (lib/auth/appRoutes isInstallPageRoute), its address kept out of Pulse's
// own analytics (lib/secret-routes.ts); the view lives in the component.
export default function InstallLinkPage() {
  const params = useParams()
  return (
    <Suspense>
      <InstallPage token={params.token as string} />
    </Suspense>
  )
}
