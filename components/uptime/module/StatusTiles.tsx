'use client'
// The Uptime module's main chart (beta uptime-module): status.ciphera.net's tiles (owner ruling R9, "the standard uptime
// chart"), ported from the status page's own stylesheet (Status/status-frontend web/static/status.css: .svc, .top, .bars,
// .b, .ro, .axis) by the lab's round 4 (Pulse/docs/data/23-11-2026-uptime-page/lab/round/v4/StatusTiles.tsx). The last
// 90 site days whatever the page's dates (the blocks under it keep the page's range), and the status page's SHAPE at any
// width: its strip is 30 px with a day 18 px tall at rest for a slot of about 9 px, so a wider card grows the strip with
// the row (3.7% of its width, never under 30 px) and a day stays a thin bar instead of turning into a square block.
// R14: a picked check is the whole page, so the card holds the picked check's row alone; the other checks are in the
// picker. A pill a day on the floor of the strip, and "N days ago / today" under it, which the pointed day's label
// replaces.
import { memo, type CSSProperties, type ReactNode } from 'react'
import { FRAME_CARD_NAME, FRAME_SURFACE } from '@/lib/dashboard/frameClasses'
import { UPTIME_DEGRADED, UPTIME_NEG, UPTIME_POS, UPTIME_UNSEEN, fmtDurationSeconds, fmtMs, fmtUptimePct } from '@/components/uptime/uptimeMetrics'
import { cn } from '@/lib/utils'
import type { CheckDay, CheckRow } from './model'

/** A day this close to an end puts its label against that end, so the label never leaves the card. */
const EDGE = 4

export const TILES_CSS = `
.ut-svc{container-type:inline-size}
.ut-bars{position:relative;--gap:2px;--row:max(30px,3.7cqw);height:var(--row);display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);margin-inline:calc(var(--gap) / -2);--ok:${UPTIME_POS};--day-ok:${UPTIME_POS}bf;--deg:${UPTIME_DEGRADED};--neg:${UPTIME_NEG};--unseen:${UPTIME_UNSEEN};--day-none:rgb(var(--white) / .045)}
.ut-b{display:block;--h:calc(var(--row) * .6);--c:var(--day-none);padding:calc(var(--row) - var(--h)) calc(var(--gap) / 2) 0;background:var(--c) content-box;transition:padding-top .16s cubic-bezier(.32,.72,0,1),background-color .16s ease}
.ut-ok{--c:var(--day-ok)}.ut-slow{--c:var(--deg)}.ut-down{--c:var(--neg)}.ut-unseen{--c:var(--unseen)}.ut-none{--c:var(--day-none)}
.ut-axis{display:flex;justify-content:space-between;margin-top:4px;font-size:12px;line-height:16px;color:rgb(var(--neutral-500));font-variant-numeric:tabular-nums}
.ut-ro{display:none}
.ut-k{width:6px;height:6px;border-radius:9999px;flex:none;background:rgb(var(--neutral-600))}
.ut-k.ut-ok{background:var(--ok)}.ut-k.ut-slow{background:var(--deg)}.ut-k.ut-down{background:var(--neg)}.ut-k.ut-unseen{background:var(--unseen)}
@media (max-width:640px){.ut-bars{--gap:1px}}
@media (hover:hover) and (pointer:fine){
.ut-b{cursor:default}
.ut-b:hover{--h:var(--row)}
.ut-bars:has(.ut-b:hover) .ut-b{--o:40%}
.ut-bars:has(.ut-b:hover) .ut-b:hover{--h:var(--row);--o:100%}
.ut-bars:has(.ut-b:hover) .ut-b:hover + .ut-b,.ut-bars:has(.ut-b:hover) .ut-b:has(+ .ut-b:hover){--h:calc(var(--row) * .8667);--o:85%}
.ut-bars:has(.ut-b:hover) .ut-b:hover + .ut-b + .ut-b,.ut-bars:has(.ut-b:hover) .ut-b:has(+ .ut-b + .ut-b:hover){--h:calc(var(--row) * .7667);--o:70%}
.ut-bars:has(.ut-b:hover) .ut-b:hover + .ut-b + .ut-b + .ut-b,.ut-bars:has(.ut-b:hover) .ut-b:has(+ .ut-b + .ut-b + .ut-b:hover){--h:calc(var(--row) * .6667);--o:55%}
.ut-bars:has(.ut-b:hover) .ut-ok:hover{--c:var(--ok)}
@supports (background-color: color-mix(in srgb, red 50%, blue)){.ut-bars:has(.ut-b:hover) .ut-b{background-color:color-mix(in srgb,var(--c) var(--o),rgb(var(--card)))}}
.ut-b:hover > .ut-ro{display:flex;position:absolute;top:calc(100% + 4px);--bw:calc(100% / var(--n));--cx:calc(var(--i) * var(--bw) + var(--bw) / 2);left:var(--cx);transform:translateX(-50%);align-items:center;gap:6px;padding:0 4px;background:rgb(var(--card));pointer-events:none;z-index:5;white-space:nowrap;font-size:12px;line-height:16px;color:rgb(var(--neutral-300));font-variant-numeric:tabular-nums}
.ut-b:hover > .ut-ro.ut-al{left:calc(var(--gap) / 2);transform:none}
.ut-b:hover > .ut-ro.ut-ar{left:auto;right:calc(var(--gap) / 2);transform:none}
.ut-ro b{color:rgb(var(--white));font-weight:600}
.ut-svc:has(.ut-b:hover) .ut-axis{visibility:hidden}
}
@media (prefers-reduced-motion:reduce){.ut-b{transition:none}}
`

const dayName = (key: string) => new Date(`${key}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '')

/** What the pointed day's label says after the day: its uptime, then what happened, then any planned work (round 8). */
export function dayWords(d: CheckDay): string {
  const planned = d.planned ? `planned work ${d.planned}` : null
  if (d.state === 'none') return ['No checks', planned].filter(Boolean).join(' · ')
  const pct = d.availability != null ? fmtUptimePct(d.availability) : null
  const minutes = fmtDurationSeconds(d.downtimeMin * 60)
  const note = d.state === 'down' ? (d.outages === 1 ? `1 outage, ${minutes}` : d.outages > 1 ? `${d.outages} outages, ${minutes}` : `down ${minutes}`)
    : d.state === 'slow' ? `slow, ${d.maxMs != null ? fmtMs(d.maxMs) : 'over 5 s'} at worst`
      : d.state === 'unseen' ? "couldn't check" : null
  return [pct, note, planned].filter(Boolean).join(' · ')
}

/**
 * One check's strip: a bar a day and the axis under it. Drawn from the row's data alone and memoised, so a change of
 * check that leaves a row as it was never redraws its 90 bars and their labels.
 */
export const Strip = memo(function Strip({ row }: { row: CheckRow }) {
  const n = row.days.length
  return (
    <>
      <span className="ut-bars" style={{ '--n': n } as CSSProperties} role="img" aria-label={`${row.check.name}: each of the last ${n} days.`}>
        {row.days.map((d, i) => (
          <span key={d.key} className={cn('ut-b', `ut-${d.state}`)} style={{ '--i': i } as CSSProperties} data-uptime-tile={d.state}>
            <span className={cn('ut-ro', i < EDGE && 'ut-al', i >= n - EDGE && 'ut-ar')}>
              <i className={cn('ut-k', `ut-${d.state}`)} />
              <b>{dayName(d.key)}</b>
              <span>{dayWords(d)}</span>
            </span>
          </span>
        ))}
      </span>
      <div className="ut-axis"><span>{n} days ago</span><span>today</span></div>
    </>
  )
})

/** The picked check's tiles: the card's name, the 90 days' figure on the right, the strip. */
export function StatusTiles({ row, head }: { row: CheckRow; head: ReactNode }) {
  return (
    <section className={`${FRAME_SURFACE} overflow-hidden`} data-uptime-block="tiles">
      <style>{TILES_CSS}</style>
      <div className="flex items-center justify-between gap-3 px-6 pt-4">
        <span className={FRAME_CARD_NAME}>Uptime</span>
        <span className="min-w-0 truncate text-xs text-neutral-400">{head}</span>
      </div>
      <div className="pb-1">
        <div className="ut-svc relative px-6 pb-2.5 pt-3.5" data-uptime-check={row.check.id}>
          <Strip row={row} />
        </div>
      </div>
    </section>
  )
}
