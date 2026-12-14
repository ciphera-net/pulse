'use client'

// * The public pages' surfaces that only some editions have: uptime, page speed, CDN monitoring, and Search Console and
// * Bing are paid in the self-hosted editions (Community Edition plan, D12). The Community Edition's build replaces this
// * file with community/components/public/edition.tsx, which has none.
import type { ComponentType } from 'react'
import CdnSurface from '@/components/surfaces/CdnSurface'
import PerformanceSurface from '@/components/surfaces/PerformanceSurface'
import SearchSurface from '@/components/surfaces/SearchSurface'
import UptimeSurface from '@/components/surfaces/UptimeSurface'

function PaidSurfaceCloud({ page }: { page: 'performance' | 'uptime' | 'cdn' | 'search' }) {
  switch (page) {
    case 'performance':
      return <PerformanceSurface />
    case 'uptime':
      return <UptimeSurface />
    case 'cdn':
      return <CdnSurface />
    case 'search':
      return <SearchSurface />
  }
}

export const PaidSurface: ComponentType<{ page: 'performance' | 'uptime' | 'cdn' | 'search' }> | null = PaidSurfaceCloud
