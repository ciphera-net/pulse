// The status page's badge (beta uptime-module, phase 6; ruling R26: Figure, Words and Days, the site's choice):
// round 10's three drawings (the lab's Pulse/docs/data/23-11-2026-uptime-page/lab/static/badge-{a,b,c}.svg) drawn from
// the page's model over the page's own 90 days and its figure (R63), so a visitor who presses the badge lands on the same
// number. Dark or light with a hairline (R65, R69: the site's choice, the review round's colours in
// Pulse/docs/data/12-12-2026-uptime-review/round/mocks.mjs); its words are the page's own. Pure: the route
// (app/status/[name]/badge.svg) serves what this returns.
import { UPTIME_DEGRADED, UPTIME_NEG, UPTIME_POS } from '@/lib/ui/state-colors'
import { fmtUptimePct } from '@/components/uptime/uptimeMetrics'
import type { StatusBadgeLook, StatusBadgeTheme } from '@/lib/api/statusPage'
import type { DayState } from '@/components/uptime/module/model'
import { STATUS_TILE_DAYS, type PublicStatusModel } from './model'

const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
const SIZE = 11.5

/** The badge's own colours, per theme: its ground, the Figure look's figure part, the hairline, the words, and the days with no check. */
interface Ink { bg: string; figureBg: string; hairline: string; label: string; figureLabel: string; strong: string; none: string; unseen: string; maintenance: string }
const INK: Record<StatusBadgeTheme, Ink> = {
  dark: { bg: '#171717', figureBg: '#262626', hairline: '#2e2e2e', label: '#a3a3a3', figureLabel: '#d4d4d4', strong: '#fafafa', none: '#3a3a3a', unseen: '#737373', maintenance: '#d4d4d4' },
  // The maintenance dot is the page's own (MAINT_INK.now, the theme's neutral-300) at the light theme's value.
  light: { bg: '#ffffff', figureBg: '#f3f3f3', hairline: '#dddddd', label: '#6b6b6b', figureLabel: '#525252', strong: '#171717', none: '#e4e4e4', unseen: '#a3a3a3', maintenance: '#262626' },
}
/** A day's bar: the tiles' colours, the up green at the tiles' 75% (round 10's C), the same in both themes. */
const STATE_FILL = { ok: 'rgba(62,207,142,.75)', slow: UPTIME_DEGRADED, down: UPTIME_NEG } as const
const dayFill = (d: DayState, k: Ink): string => (d === 'unseen' ? k.unseen : d === 'none' ? k.none : STATE_FILL[d])
const toneFill = (tone: PublicStatusModel['headline']['tone'], k: Ink): string => (tone === 'up' ? UPTIME_POS : tone === 'down' ? UPTIME_NEG : k.maintenance)
/** The Days look's bars: 90 of them, narrower than round 10's 30 so the badge stays about 330 px wide (R68). */
const DAY_STEP = 2.4
const DAY_WIDTH = 1.6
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

/** The page's 90 days across the shown checks: the page's own figure (R63), and each day's worst state, oldest first. */
export function badgeFigures(m: PublicStatusModel): { pct: number | null; days: DayState[] } {
  const pct = m.uptime
  const days: DayState[] = []
  for (let i = STATUS_TILE_DAYS; i >= 1; i--) {
    const states = m.checks.map((c) => c.row.days[c.row.days.length - i]?.state ?? 'none')
    days.push(RANK.find((r) => states.includes(r)) ?? 'none')
  }
  return { pct, days }
}

function frame(width: number, label: string, body: string, k: Ink): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="24" viewBox="0 0 ${width} 24" role="img" aria-label="${escape(label)}">`
    + `<title>${escape(label)}</title><rect width="${width}" height="24" fill="${k.bg}"/>${body}`
    + `<rect x="0.5" y="0.5" width="${width - 1}" height="23" fill="none" stroke="${k.hairline}"/></svg>`
}

/** The badge in the look and colours asked, as an SVG document. */
export function badgeSvg(m: PublicStatusModel, look: StatusBadgeLook, theme: StatusBadgeTheme = 'dark'): string {
  const k = INK[theme] ?? INK.dark
  const { pct, days } = badgeFigures(m)
  const figure = pct != null ? fmtUptimePct(pct) : 'No data'
  const label = `Uptime, last ${STATUS_TILE_DAYS} days: ${figure}`
  if (look === 'words') {
    const word = m.headline.word
    const width = Math.ceil(21 + textWidth(word, true) + 12)
    return frame(width, word, `<circle cx="11" cy="12" r="3.5" fill="${toneFill(m.headline.tone, k)}"/>${text(21, word, k.strong, ' font-weight="500"')}`, k)
  }
  if (look === 'days') {
    const figureX = 53
    const barsX = Math.round(figureX + textWidth(figure, true) + 14)
    const bars = days.map((d, i) => `<rect x="${(barsX + i * DAY_STEP).toFixed(1)}" y="6" width="${DAY_WIDTH}" height="12" fill="${dayFill(d, k)}"/>`).join('')
    const width = Math.ceil(barsX + STATUS_TILE_DAYS * DAY_STEP + 8)
    return frame(width, label, `${text(10, 'Uptime', k.label)}${text(figureX, figure, k.strong, ' font-weight="600"')}${bars}`, k)
  }
  const part = Math.max(60, Math.ceil(textWidth(figure, true) + 20))
  const width = 72 + part
  // The dot is the page's status now, as on the Words badge; the figure is the page's 90 days.
  return frame(width, label,
    `<rect x="72" width="${part}" height="24" fill="${k.figureBg}"/><circle cx="11" cy="12" r="3.5" fill="${toneFill(m.headline.tone, k)}"/>${text(20, 'Uptime', k.figureLabel)}`
    + text(72 + part / 2, figure, k.strong, ' text-anchor="middle" font-weight="600"'), k)
}
