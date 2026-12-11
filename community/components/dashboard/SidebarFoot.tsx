'use client'

// * The sidebar's foot in the Community Edition: Help & Support, drawn as Cloud's foot draws it
// * (components/dashboard/SidebarFoot.tsx: the hairline above, the lifebuoy, the tooltip on the collapsed rail), opening
// * the Support section of the self-hosting docs, which points to the project's discussions, issues and Discord. No
// * events meter: this edition has no plans to meter (plan §9).
import { SidebarHelpLink } from '@/components/dashboard/SidebarHelpLink'
import { SidebarTooltip } from '@/components/dashboard/SidebarTooltip'

/** Where Help & Support goes on a self-hosted server. */
const SUPPORT_HREF = 'https://docs.ciphera.net/pulse/self-hosting#support'

export function SidebarFoot({ collapsed }: { collapsed: boolean; canBillingView: boolean; onNavigate?: () => void }) {
  return (
    <div className="shrink-0 px-2 pb-3 pt-2 border-t border-neutral-800/60">
      {collapsed ? (
        <SidebarTooltip label="Help & Support">
          <div className="flex justify-center">
            <SidebarHelpLink href={SUPPORT_HREF} collapsed />
          </div>
        </SidebarTooltip>
      ) : (
        <SidebarHelpLink href={SUPPORT_HREF} />
      )}
    </div>
  )
}
