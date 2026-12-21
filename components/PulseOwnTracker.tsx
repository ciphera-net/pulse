'use client'

import { useEffect, useState } from 'react'
import { usePathname, useSelectedLayoutSegments } from 'next/navigation'
import Script from 'next/script'
import { isFramed } from '@/lib/scope/embed'
import { isSecretPath } from '@/lib/secret-routes'
import { isStatusDomainRoute } from '@/lib/status-domain'

/**
 * pulse.ciphera.net's own analytics tag, loaded in a top-level window only. Since 21-12-2026 it is Tiptoey's tag (the
 * marketing pages on the same host carry the same one); until then it was Pulse's own. Tiptoey's script is a fork of
 * Pulse's tracker that sets the same install guard (window.__pulseInstalled) and window.pulse, so the two tags can never
 * run in one page.
 *
 * pulse.ciphera.net's home page frames /demo in its hero, at idle, for every desktop visitor.
 * A tracker in that frame would record a second pageview, /demo, for every home view: a visit
 * that never touched the demo would stop being a bounce, gain a page and exit on /demo, and the
 * home page's time on page would be capped at the few seconds before the frame booted. So the
 * tag is decided after mount, when the window is known. Nothing changes for a top-level page:
 * next/script injects the tag on the client either way, so it was never in the server HTML.
 *
 * Tiptoey's core loads its own interaction companion when its site settings ask for it, so a framed page, which never
 * gets the core, never gets the companion either. components/InteractionScript.tsx keeps the fence that keeps the
 * companion away from the app's own controls.
 *
 * Outbound links: from 08-09-2026 Pulse's tag carried data-no-outbound, so a customer clicking out of their dashboard
 * did not record their destination. Tiptoey's script reads no such attribute; the Tiptoey site's own settings decide,
 * and outbound links are on there (ruling, 21-12-2026).
 *
 * The tag does not load on a page whose address is a secret (a report link, a team invite:
 * lib/secret-routes.ts). The tag sends the page's address, and there the address is the right
 * itself. The decision is made again at every move inside the app, so someone who lands on such
 * a page and goes on into the app is counted from the first page after it. Once the tag is in
 * the page it stays, because a script cannot be taken back out; a move INTO such a page is kept
 * out of the data only by the site's own page rules (the second fence, named in that file).
 */
export default function PulseOwnTracker() {
  const pathname = usePathname()
  // * The own analytics never run on a site's own domain (a status page served there, R25): that is the site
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
      data-site-key="4d10545b55a21dd9"
      src="https://js.tiptoey.com/script.js"
    />
  )
}
