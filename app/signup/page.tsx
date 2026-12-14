'use client'

import { useEffect } from 'react'
import { initiateSignupFlow } from '@/lib/api/oauth'
import { LoadingOverlay } from '@ciphera-net/facet'
import { cdnUrl } from '@/lib/cdn'

export default function SignupPage() {
  useEffect(() => {
    // * Immediately initiate signup flow when page loads.
    // *
    // * A link to this page may name the site the visitor already chose
    // * (`/signup?site=example.com`: the link Pulse emails to somebody who
    // * started on a phone and finishes at a computer). It rides along to the
    // * sign-up page, which then opens with that site looked up. The kickoff
    // * package checks it is a bare host and drops anything else, so the value
    // * is passed as found. Read from the address bar, not useSearchParams: this
    // * page prerenders, and the hook would need a Suspense boundary for a value
    // * only this effect uses.
    const site = new URLSearchParams(window.location.search).get('site') ?? undefined
    initiateSignupFlow('/auth/callback', { site, from: 'signup' })
  }, [])

  return (
    <LoadingOverlay 
      logoSrc={cdnUrl('/pulse_icon_no_margins.png')}
      title="Redirecting to sign up..."
    />
  )
}
