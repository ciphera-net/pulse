'use client'

import { Suspense } from 'react'
import { ClaimInner } from '@/components/marketing/ProgrammeClaim'

// /nonprofits/claim — the nonprofit programme's claim leg. Same token contract
// and same backend endpoint as /open-source/claim (which grants by the
// application's kind); only the words differ, and they differ because an
// organisation must never be told it is claiming the Open Source plan.
//
// PUBLIC route on purpose, for the same reason as its siblings: the login
// round-trip loses deep links, so an unauthenticated click must land on a
// page that says "sign in, then open the link again".
//
// Exporting default only: a page.tsx may export ONLY the page contract (see
// the note on /open-source/claim).
export default function NonprofitsClaimPage() {
  return (
    <Suspense fallback={null}>
      <ClaimInner programme="nonprofit" />
    </Suspense>
  )
}
