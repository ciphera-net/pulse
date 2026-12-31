'use client'

import type { ReactNode } from 'react'
import { Tooltip } from '@ciphera-net/facet'
import { TOOLTIP_PANEL_CLASS } from '@/lib/ui/popupSurface'

// ─── Sidebar tooltip ──────────────────────────────────────────────
// Facet's Tooltip, not a hand-rolled portal: same dark bordered surface, and
// Radix gives it keyboard focus and Escape, which the mouse-only original
// never had (tooltip consolidation, 22-08-2026). z-[100] is kept from the
// original — the sidebar stacks above the z-50 default.

export function SidebarTooltip({ children, label }: { children: ReactNode; label: ReactNode }) {
  return (
    <Tooltip content={label} side="right" align="center" delayDuration={100} className={`${TOOLTIP_PANEL_CLASS} z-[100]`}>
      {children}
    </Tooltip>
  )
}
