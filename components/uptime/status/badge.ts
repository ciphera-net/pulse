// The status page's badge (beta uptime-module, phase 6; owner ruling R26: Figure, Words and Days, the site's choice):
// round 10's three drawings (the lab's Pulse/docs/data/23-11-2026-uptime-page/lab/static/badge-{a,b,c}.svg) drawn from
// the page's model over its last 30 days. Dark with a hairline, so it reads on light and dark sites; its words are the
// page's own. Pure: the route (app/status/[name]/badge.svg) serves what this returns.
import { UPTIME_DEGRADED, UPTIME_NEG, UPTIME_POS } from '@/lib/ui/state-colors'
import { fmtUptimePct } from '@/components/uptime/uptimeMetrics'
import type { StatusBadgeLook } from '@/lib/api/statusPage'
import type { DayState } from '@/components/uptime/module/model'
import { BADGE_DAYS, type PublicStatusModel } from './model'

const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
const SIZE = 11.5
const BG = '#171717'
const FIGURE_BG = '#262626'
const HAIRLINE = '#2e2e2e'
/** A day's bar: the tiles' colours, the up green at the tiles' 75% (round 10's C). */
const DAY_FILL: Record<DayState, string> = { ok: 'rgba(62,207,142,.75)', slow: UPTIME_DEGRADED, down: UPTIME_NEG, unseen: '#737373', none: '#3a3a3a' }
const TONE_FILL: Record<PublicStatusModel['headline']['tone'], string> = { up: UPTIME_POS, down: UPTIME_NEG, maintenance: '#d4d4d4' }
/** A day across the shown checks is its worst state: an outage on one check is an outage on the badge. */
const RANK: DayState[] = ['down', 'slow', 'ok', 'unseen', 'none']

/** A text's width in pixels at the badge's size, from rough system-ui advances (the badge leaves room either side). */
export function textWidth(text: string, bold = false): number {
  let em = 0
  for (const ch of text) {
    if (/[il.,:;!'|]/.test(ch)) em += 0.28
    else if (ch === ' ') em += 0.28
    else if (/[ftrIj]/.test(ch)) em += 0.38
    else if (/[0-9]/.test(ch)) em += 0.58
    else if (/[%mwMW]/.test(ch)) em += 0.86
    else if (/[A-Z]/.test(ch)) em += 0.68
    else if (/[a-z]/.test(ch)) em += 0.55
    else em += 0.62
  }
  return em * SIZE * (bold ? 1.05 : 1)
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
const text = (x: number, s: string, fill: string, extra = '') => `<text x="${x}" y="16"${extra} font-family="${FONT}" font-size="${SIZE}" fill="${fill}">${escape(s)}</text>`

/** The last 30 days across the shown checks: the mean of their availability, and each day's worst state, oldest first. */
export function badgeFigures(m: PublicStatusModel): { pct: number | null; days: DayState[] } {
  const judged = m.checks.filter((c) => c.recent != null)
  const pct = judged.length ? judged.reduce((s, c) => s + (c.recent as number), 0) / judged.length : null
  const days: DayState[] = []
  for (let i = BADGE_DAYS; i >= 1; i--) {
    const states = m.checks.map((c) => c.row.days[c.row.days.length - i]?.state ?? 'none')
    days.push(RANK.find((r) => states.includes(r)) ?? 'none')
  }
  return { pct, days }
}

function frame(width: number, label: string, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="24" viewBox="0 0 ${width} 24" role="img" aria-label="${escape(label)}">`
    + `<title>${escape(label)}</title><rect width="${width}" height="24" fill="${BG}"/>${body}`
    + `<rect x="0.5" y="0.5" width="${width - 1}" height="23" fill="none" stroke="${HAIRLINE}"/></svg>`
}

/** The badge in the look asked, as an SVG document. */
export function badgeSvg(m: PublicStatusModel, look: StatusBadgeLook): string {
  const { pct, days } = badgeFigures(m)
  const figure = pct != null ? fmtUptimePct(pct) : 'No data'
  const label = `Uptime, last ${BADGE_DAYS} days: ${figure}`
  if (look === 'words') {
    const word = m.headline.word
    const width = Math.ceil(21 + textWidth(word, true) + 12)
    return frame(width, word, `<circle cx="11" cy="12" r="3.5" fill="${TONE_FILL[m.headline.tone]}"/>${text(21, word, '#fafafa', ' font-weight="500"')}`)
  }
  if (look === 'days') {
    const figureX = 53
    const barsX = Math.round(figureX + textWidth(figure, true) + 14)
    const bars = days.map((d, i) => `<rect x="${(barsX + i * 3.6).toFixed(1)}" y="6" width="2.4" height="12" fill="${DAY_FILL[d]}"/>`).join('')
    const width = Math.ceil(barsX + BADGE_DAYS * 3.6 + 8)
    return frame(width, label, `${text(10, 'Uptime', '#a3a3a3')}${text(figureX, figure, '#fafafa', ' font-weight="600"')}${bars}`)
  }
  const part = Math.max(60, Math.ceil(textWidth(figure, true) + 20))
  const width = 72 + part
  // The dot is the page's status now, as on the Words badge; the figure is the 30 days.
  const dot = TONE_FILL[m.headline.tone]
  return frame(width, label,
    `<rect x="72" width="${part}" height="24" fill="${FIGURE_BG}"/><circle cx="11" cy="12" r="3.5" fill="${dot}"/>${text(20, 'Uptime', '#d4d4d4')}`
    + text(72 + part / 2, figure, '#fafafa', ' text-anchor="middle" font-weight="600"'))
}
