// * The public pages' paid surfaces in the Community Edition (replaces components/public/edition.tsx): none. Uptime,
// * page speed, CDN monitoring, and Search Console and Bing are paid (plan D12).
import type { ComponentType } from 'react'

export const PaidSurface: ComponentType<{ page: 'performance' | 'uptime' | 'cdn' | 'search' }> | null = null
