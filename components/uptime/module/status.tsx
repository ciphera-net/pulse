'use client'
// The Uptime module's status words (beta uptime-module): the picked check's line in the top bar, where the dashboard
// has its live count, and the "Couldn't check" note (owner ruling R5: a card above the chart). From the lab's round 3
// (Pulse/docs/data/23-11-2026-uptime-page/lab/round/v3/status.tsx). The ruled colours: the status page's green and
// coral, grey for "couldn't check" (semantic, 05-09-2026), from the one place the app keeps them (lib/ui/state-colors.ts
// through uptimeMetrics; the grey is the charts' axis variable, so it follows the theme).
import { formatRelativeTime } from '@/lib/utils/formatDate'
import { formatSiteTime } from '@/lib/utils/siteTime'
import { FRAME_SURFACE } from '@/lib/dashboard/frameClasses'
import type { UptimeMaintenanceWindow } from '@/lib/api/uptime'
import { MONITOR_ADDRESS, MONITOR_USER_AGENT, UPTIME_NEG, UPTIME_POS, UPTIME_UNSEEN, fmtDurationSeconds, fmtMs, humanizeCause } from '@/components/uptime/uptimeMetrics'
import { MAINT_INK } from './maintenance'
import { episodeSeconds, ongoing, type CheckModel, type CheckStatus } from './model'

export const INK = { up: UPTIME_POS, down: UPTIME_NEG, unseen: UPTIME_UNSEEN } as const

/** A check's dot: up, down, couldn't check, or kept as planned work (neither up nor down, phase 5). */
export function checkInk(result: string): string {
  return result === 'down' ? INK.down : result === 'inconclusive' ? INK.unseen : result === 'maintenance' ? MAINT_INK.now : INK.up
}

/**
 * What a check that did not come back up says under the pointer: why, and for one kept as planned work that it was
 * (it counts neither way).
 */
export function checkCause(result: string, cause: string | null): string | undefined {
  if (result === 'maintenance') return cause ? `${cause}, during planned work` : 'During planned work'
  return cause ?? undefined
}

const STATUS_WORD: Record<CheckStatus, string> = {
  operational: 'Operational',
  down: 'Down',
  inconclusive: "Couldn't check",
  paused: 'Paused',
}
export const statusInk = (status: CheckStatus): string => (status === 'down' ? INK.down : status === 'operational' ? INK.up : INK.unseen)

/** The picked check now: its word, then for how long, or when it was last checked and how fast it answered. */
export function StatusNow({ model }: { model: CheckModel }) {
  const now = ongoing(model.episodes)
  const m = model.monitor
  const line = model.status === 'paused'
    ? 'not checked while paused'
    : now
      ? `for ${fmtDurationSeconds(episodeSeconds(now, model.now))}`
      : m.last_checked_at
        ? `checked ${formatRelativeTime(m.last_checked_at).replace(/^Just now$/, 'just now')}${m.last_response_time_ms != null ? `, ${fmtMs(m.last_response_time_ms)}` : ''}`
        : 'waiting for the first check'
  return (
    <span className="flex min-w-0 items-center gap-2 text-sm" data-uptime-status={model.status}>
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: statusInk(model.status) }} aria-hidden="true" />
      <span className="shrink-0 font-medium text-white">{STATUS_WORD[model.status]}</span>
      <span className="min-w-0 truncate tabular-nums text-neutral-500">{line}</span>
    </span>
  )
}

/**
 * Planned work going on for the picked check, where its status line stands (round 8): a neutral dot, the word, what and
 * until when, in the site's time as the work was planned.
 */
export function WorkNow({ work, tz }: { work: UptimeMaintenanceWindow; tz: string | null }) {
  return (
    <span className="flex min-w-0 items-center gap-2 text-sm" data-uptime-status="maintenance">
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: MAINT_INK.now }} aria-hidden="true" />
      <span className="shrink-0 font-medium text-white">Maintenance</span>
      <span className="min-w-0 truncate tabular-nums text-neutral-500">{work.name}{work.now ? `, until ${formatSiteTime(work.now.end, tz)}` : ''}</span>
    </span>
  )
}

/** While the picked check cannot see its site: what answered in its place, and how to let the checker through. */
export function CouldntCheckNote({ model }: { model: CheckModel }) {
  const now = ongoing(model.episodes)
  if (!now || now.kind !== 'inconclusive') return null
  const cause = humanizeCause(now.error, now.code, model.monitor.timeout_seconds)
  return (
    <section className={`${FRAME_SURFACE} px-6 py-4`} data-uptime-note="couldnt-check">
      <p className="flex items-center gap-2 text-sm font-medium text-white">
        <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: INK.unseen }} />
        Pulse couldn&apos;t check this site
      </p>
      <p className="mt-1.5 max-w-3xl text-sm text-neutral-400">
        {cause ?? 'Something answered our monitor'} in place of your site. Checks like these say nothing about your site, so they count neither for nor against your uptime.
      </p>
      <p className="mt-1.5 max-w-3xl text-sm text-neutral-400">
        To let the monitor through, allow the address <span className="whitespace-nowrap font-mono text-neutral-300">{MONITOR_ADDRESS}</span> in your firewall. In Cloudflare that is an IP Access rule with the action Allow. The monitor identifies itself as{' '}
        <span className="whitespace-nowrap font-mono text-neutral-300">{MONITOR_USER_AGENT}</span>.
      </p>
    </section>
  )
}
