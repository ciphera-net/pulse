'use client'

import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { ResetSheet } from '@/components/ce/signin/sheets'
import { SheetFrame } from '@/components/ce/signin/sheet'

/** The Community Edition's new password from a reset link (Community Edition plan §18, block 3). */
function Reset() {
  return <ResetSheet token={useSearchParams().get('token')} />
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<SheetFrame screen="reading">{null}</SheetFrame>}>
      <Reset />
    </Suspense>
  )
}
