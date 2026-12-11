// * The dashboard's parts that only some editions have, in the Community Edition (replaces components/dashboard/
// * edition.tsx): none. Uptime monitoring, page speed, CDN monitoring, and Search Console and Bing are paid (plan D12).
import type { ComponentType, ReactNode } from 'react'
import type { TileOwnProps } from '@/components/dashboard/bottom/OverviewTiles'
import type { FrameCtx, WidgetDef } from '@/components/dashboard/widgets/registry'
import type { SetupEntry, SetupRange } from '@/components/dashboard/widgets/setup'

export const SearchTile: ComponentType<TileOwnProps> | null = null
export const UptimeTile: ComponentType<TileOwnProps> | null = null
export const PerformanceTile: ComponentType<Pick<TileOwnProps, 'siteId'>> | null = null

export const paidWidgets: (shown: (c: FrameCtx) => boolean) => WidgetDef[] = () => []

export const PAID_SETUP: Record<string, SetupEntry> = {}

export const PAID_SETUP_HOOKS: Record<string, (siteId: string, range?: SetupRange) => boolean | null> = {}

export const paidSetupAction: (id: string, siteId: string, fallback: ReactNode) => ReactNode | undefined = () => undefined
