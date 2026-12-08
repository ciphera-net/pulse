'use client'

// * The sidebar's foot in Cloud: this month's events and Help & Support. The Community Edition's build replaces this
// * file (community/components/dashboard/SidebarFoot.tsx): it has no plans to meter and no Ciphera support.
import { AppLink } from '@/components/AppLink'
import { HelpSupportButton } from '@/components/support/HelpSupportButton'
import { ProgressRing } from '@/components/ui/ProgressRing'
import { eventMeter, eventMeterView, type EventMeterView } from '@/lib/plans'
import { useSubscription } from '@/lib/swr/dashboard'
import { SidebarTooltip } from './SidebarTooltip'

// ─── Sidebar foot: this month's events, then Help & Support ─────────────────
// Owner pick 09-11-2026 (Pulse/docs/plans/08-11-2026-sidebar-events-meter.md):
// for anyone who may see billing, an outlined card with the ring above Help &
// Support when the sidebar is open, the ring alone when it is collapsed. Only
// that branch reads the subscription, so nobody else sends the request; it is
// the billing page's own cached read.

const BILLING_HREF = '/settings/organization/billing'

/** The share's colour: the ring stays orange, the share turns orange from 80% and destructive once counting stops. */
const METER_SHARE_TONE: Record<EventMeterView['level'], string> = {
  normal: 'text-neutral-400',
  high: 'text-brand-ink',
  stopped: 'text-destructive',
}

export function SidebarFoot({ collapsed, canBillingView, onNavigate }: {
  collapsed: boolean; canBillingView: boolean; onNavigate?: () => void
}) {
  return canBillingView
    ? <SidebarFootWithMeter collapsed={collapsed} onNavigate={onNavigate} />
    : <SidebarFootFrame collapsed={collapsed} meter={null} onNavigate={onNavigate} />
}

function SidebarFootWithMeter({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const { data: sub } = useSubscription()
  return <SidebarFootFrame collapsed={collapsed} meter={sub ? eventMeterView(eventMeter(sub)) : null} onNavigate={onNavigate} />
}

function SidebarFootFrame({ collapsed, meter, onNavigate }: {
  collapsed: boolean; meter: EventMeterView | null; onNavigate?: () => void
}) {
  // The open card takes the place of the hairline: a line right above a box reads doubled.
  const card = meter !== null && !collapsed
  return (
    <div className={`shrink-0 px-2 pb-3 pt-2${card ? '' : ' border-t border-neutral-800/60'}`}>
      {meter && <EventsMeter meter={meter} collapsed={collapsed} onNavigate={onNavigate} />}
      {collapsed ? (
        <SidebarTooltip label="Help & Support">
          <div className="flex justify-center">
            <HelpSupportButton collapsed />
          </div>
        </SidebarTooltip>
      ) : (
        <HelpSupportButton />
      )}
    </div>
  )
}

function EventsMeter({ meter, collapsed, onNavigate }: {
  meter: EventMeterView; collapsed: boolean; onNavigate?: () => void
}) {
  const arc = meter.level === 'stopped' ? 'text-destructive' : 'text-brand-ink'
  if (collapsed) {
    return (
      <SidebarTooltip label={meter.label}>
        <div className="mb-0.5 flex justify-center">
          <AppLink
            href={BILLING_HREF}
            onClick={onNavigate}
            aria-label={meter.label}
            className="w-9 h-9 flex items-center justify-center rounded-none hover:bg-white/[0.06] transition-colors ease-apple"
          >
            <ProgressRing progress={meter.progress} size={16} arcClassName={arc} />
          </AppLink>
        </div>
      </SidebarTooltip>
    )
  }
  return (
    <AppLink
      href={BILLING_HREF}
      onClick={onNavigate}
      data-sidebar-events=""
      // 9 px sides: with the 1 px border the content box is Help & Support's,
      // so the ring sits on its icon column and the share ends on its edge.
      className="mb-2 flex items-center gap-2.5 border border-neutral-800 px-[9px] py-3 transition-colors duration-fast ease-apple hover:border-neutral-700"
    >
      <span className="w-7 h-7 flex items-center justify-center shrink-0">
        <ProgressRing progress={meter.progress} size={28} arcClassName={arc} />
      </span>
      <span className="block flex-1 overflow-hidden">
        <span className="flex items-center justify-between gap-2 text-sm whitespace-nowrap">
          <span className="text-neutral-400">Events</span>
          <span className={`tabular-nums ${METER_SHARE_TONE[meter.level]}`}>{meter.share}</span>
        </span>
        <span className="mt-0.5 block text-caption tabular-nums text-neutral-500 whitespace-nowrap">{meter.line}</span>
      </span>
    </AppLink>
  )
}
