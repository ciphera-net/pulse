'use client'

// * The public pages' surfaces that only some editions have: uptime, page speed and CDN monitoring are paid in the
// * self-hosted editions (Community Edition plan, D12). The Community Edition's build replaces this file with
// * community/components/public/edition.tsx, which has none.
import type { ComponentType } from 'react'
import CdnSurface from '@/components/surfaces/CdnSurface'
import PerformanceSurface from '@/components/surfaces/PerformanceSurface'
import UptimeSurface from '@/components/surfaces/UptimeSurface'

function PaidSurfaceCloud({ page }: { page: 'performance' | 'uptime' | 'cdn' }) {
  switch (page) {
    case 'performance':
      return <PerformanceSurface />
    case 'uptime':
      return <UptimeSurface />
    case 'cdn':
      return <CdnSurface />
  }
}

export const PaidSurface: ComponentType<{ page: 'performance' | 'uptime' | 'cdn' }> | null = PaidSurfaceCloud
