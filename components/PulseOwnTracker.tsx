'use client'

import { useEffect, useState } from 'react'
import { usePathname, useSelectedLayoutSegments } from 'next/navigation'
import Script from 'next/script'
import { isFramed } from '@/lib/scope/embed'
import { isSecretPath } from '@/lib/secret-routes'
import { isStatusDomainRoute } from '@/lib/status-page/host'

/**
 * Pulse's own tracking tag (pulse.ciphera.net, tracked by Pulse), loaded in a top-level
 * window only.
 *
 * pulse.ciphera.net's home page frames /demo in its hero, at idle, for every desktop visitor.
 * A tracker in that frame would record a second pageview, /demo, for every home view: a visit
 * that never touched the demo would stop being a bounce, gain a page and exit on /demo, and the
 * home page's time on page would be capped at the few seconds before the frame booted. So the
 * tag is decided after mount, when the window is known. Nothing changes for a top-level page:
 * next/script injects the tag on the client either way, so it was never in the server HTML.
 *
 * The interaction-capture companion (InteractionScript) needs no guard of its own: it fires
 * only through the core's window.pulse, which a framed page never gets.
 *
 * Outbound-link tracking is OFF on Pulse's own install. A customer clicking a link from inside
 * their dashboard would otherwise record THEIR destination — their own pages, and the sites
 * they link out to — into Pulse's own analytics (owner ruling, 08-09-2026). File downloads
 * stay on: they resolve to Ciphera's own domains and carry no customer destination.
 *
 * The tag does not load on a page whose address is a secret (a report link, a team invite:
 * lib/secret-routes.ts). The tag sends the page's address, and there the address is the right
 * itself. The decision is made again at every move inside the app, so someone who lands on such
 * a page and goes on into the app is counted from the first page after it. Once the tag is in
 * the page it stays, because a script cannot be taken back out; a move INTO such a page is kept
 * out of the data by the site's own page rules (the second fence, named in that file).
 */
export default function PulseOwnTracker() {
  const pathname = usePathname()
  // * Pulse's own analytics never run on a site's own domain (a status page served there, R25): that is the site
  // * owner's domain, not Pulse's.
  const onStatusDomain = isStatusDomainRoute(pathname, useSelectedLayoutSegments())
  const [load, setLoad] = useState(false)
  useEffect(() => {
    if (!isFramed() && !isSecretPath(window.location.pathname) && !onStatusDomain) setLoad(true)
  }, [pathname, onStatusDomain])
  if (!load) return null
  return (
    <Script
      defer
      data-domain="pulse.ciphera.net"
      data-no-outbound=""
      src="https://js.ciphera.net/script.js"
    />
  )
}
