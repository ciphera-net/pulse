'use client'

import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { EmailConfirmSheet } from '@/components/ce/signin/sheets'
import { SheetFrame } from '@/components/ce/signin/sheet'

/**
 * The Community Edition's email change link (Community Edition plan §18, block 5): works without a session, so it
 * stands outside /settings, which needs one.
 */
function Confirm() {
  return <EmailConfirmSheet token={useSearchParams().get('token')} />
}

export default function EmailConfirmPage() {
  return (
    <Suspense fallback={<SheetFrame screen="reading">{null}</SheetFrame>}>
      <Confirm />
    </Suspense>
  )
}
