'use client'
// A site's public status page (beta uptime-module, phase 6): round 12's C, "Hero and cards" (rulings R27 to R30:
// Pulse's own look, one column made livelier, the site's favicon from Sigil and never an upload). Every part is the
// dashboard's: the page's glass blocks (FRAME_SURFACE), the tiles' strip (StatusTiles' Strip, whose day labels are CSS
// alone), the setup flow's icon tile, the realtime orb's live dot, the search lists' flags, Facet's chrome button. Colour
// stays in a dot, an icon or a word, never in a panel's background. Like share links, no "Powered by Pulse".
// From the lab's Pulse/docs/data/23-11-2026-uptime-page/lab/round/v12/LivelyPage.tsx (its `hero` way, the one picked).
import { useMemo } from 'react'
import {
  BracketsCurly, Browser, ChartLineUp, CheckCircle, Globe, Heartbeat, PauseCircle, Plug, Question, Rss, TextAa, WarningCircle, Wrench, XCircle,
  type Icon,
} from '@phosphor-icons/react'
import { buttonVariants } from '@ciphera-net/facet'
import { SiteFavicon } from '@/components/sites/SiteFavicon'
import { CountryFlag } from '@/components/search/rowPrimitives'
import { FRAME_SURFACE } from '@/lib/dashboard/frameClasses'
import { fmtDurationSeconds, fmtMs, fmtUptimePct } from '@/components/uptime/uptimeMetrics'
import { formatSiteTime } from '@/lib/utils/siteTime'
import { cn } from '@/lib/utils'
import type { PublicStatusPage } from '@/lib/api/statusPage'
import { Strip, TILES_CSS } from '@/components/uptime/module/StatusTiles'
import { INK } from '@/components/uptime/module/status'
import { MAINT_INK } from '@/components/uptime/module/maintenance'
import {
  KIND_NAME, STATUS_PLACES, STATUS_TILE_DAYS, countWords, entryLine, monthLabel, statusModel, whenWords, zoneName,
  type PublicCheck, type PublicHistoryEntry, type PublicNotice, type PublicRowStatus, type PublicStatusModel,
} from './model'
import { Own } from '@/lib/own-words'

/** The add check form's icon for each kind of check (round 6). */
const KIND_ICON: Record<string, Icon> = { page: Browser, keyword: TextAa, api: BracketsCurly, port: Plug, dns: Globe, heartbeat: Heartbeat }

/** A row's status: its icon carries the colour, its word says it (grey while all is well, in its colour otherwise). */
const STATUS: Record<PublicRowStatus, { word: string; color: string; icon: Icon }> = {
  operational: { word: 'Operational', color: INK.up, icon: CheckCircle },
  down: { word: 'Down', color: INK.down, icon: XCircle },
  inconclusive: { word: "Couldn't check", color: INK.unseen, icon: Question },
  paused: { word: 'Paused', color: INK.unseen, icon: PauseCircle },
  maintenance: { word: 'Maintenance', color: MAINT_INK.now, icon: Wrench },
}
const HEAD: Record<PublicStatusModel['headline']['tone'], { color: string; icon: Icon }> = {
  up: { color: INK.up, icon: CheckCircle },
  down: { color: INK.down, icon: WarningCircle },
  maintenance: { color: MAINT_INK.now, icon: Wrench },
}
const DASH = '—'

/** A check's kind in the setup flow's icon tile, drawn with the add check form's icon. */
function KindTile({ kind }: { kind: string }) {
  const K = KIND_ICON[kind] ?? Browser
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center border border-white/[0.1] bg-white/[0.03] text-neutral-300 [&_svg]:h-4 [&_svg]:w-4" title={KIND_NAME[kind] ?? KIND_NAME.page} data-kind-icon={kind}>
      <K aria-hidden="true" />
    </span>
  )
}

/** The row's status: a filled icon in its colour, and its word (the icon alone on a phone, the word kept for readers). */
function StatusWord({ status }: { status: PublicRowStatus }) {
  const s = STATUS[status]
  const I = s.icon
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-[13px]" style={{ color: status === 'operational' ? 'rgb(var(--neutral-400))' : s.color }} data-public-row-status={status}>
      <I weight="fill" className="h-4 w-4 shrink-0" style={{ color: s.color }} aria-hidden="true" />
      <span className="max-sm:sr-only">{s.word}</span>
    </span>
  )
}

/** The realtime orb's live dot in the page's status colour: the checks run now. */
function LivePing({ color }: { color: string }) {
  return (
    <span className="relative inline-flex h-2 w-2 shrink-0" data-public-live="" aria-hidden="true">
      <span className="absolute inline-flex h-2 w-2 animate-ping rounded-full opacity-75 motion-reduce:animate-none" style={{ background: color }} />
      <span className="relative inline-flex h-2 w-2 rounded-full" style={{ background: color }} />
    </span>
  )
}

/** The places the checks run from, as the search lists draw a country: its flag, the names for a reader and the pointer. */
function Places({ places }: { places: string[] }) {
  const names = places.map((p) => STATUS_PLACES[p]?.name ?? p)
  return (
    <span className="inline-flex items-center gap-1.5" data-public-places={places.join(',')}>
      {places.map((p) => <span key={p} title={STATUS_PLACES[p]?.name ?? p} className="inline-flex"><CountryFlag alpha3={STATUS_PLACES[p]?.alpha3 ?? ''} /></span>)}
      <span className="sr-only">{names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`}</span>
    </span>
  )
}

/** The site's favicon (from Sigil; its first letter when there is none) and name with "Status", and Subscribe. */
function Header({ m, feed }: { m: PublicStatusModel; feed: string }) {
  return (
    <header className="flex items-center justify-between gap-4" data-public-header="">
      <a href={`https://${m.site.domain}/`} className="flex min-w-0 items-center gap-3 text-white">
        <span className="shrink-0" data-public-logo="sigil"><SiteFavicon domain={m.site.domain} name={m.site.name} size={32} className="h-8 w-8 shrink-0 rounded-none object-contain" /></span>
        <span className="truncate text-base font-semibold" translate="no">{m.site.name}</span>
        <span className="h-4 w-px shrink-0 bg-white/[0.12]" aria-hidden="true" />
        <span className="shrink-0 text-base font-medium text-neutral-500">Status</span>
      </a>
      <a href={feed} className={cn(buttonVariants({ variant: 'chrome', size: 'toolbar' }), 'shrink-0 gap-2 font-medium [&_svg]:size-4')} data-public-subscribe="">
        <Rss weight="bold" aria-hidden="true" /><span className="max-sm:sr-only">Subscribe</span>
      </a>
    </header>
  )
}

/** The status icon large and centred over the headline, and three facts with their icons. */
function Hero({ m }: { m: PublicStatusModel }) {
  const h = HEAD[m.headline.tone]
  const H = h.icon
  return (
    <section className="flex flex-col items-center pb-12 pt-14 text-center" data-public-status={m.headline.tone} data-public-hero="">
      <H weight="fill" className="h-14 w-14" style={{ color: h.color }} aria-hidden="true" data-public-head-icon="" />
      <h1 className="mt-5 text-3xl font-semibold tracking-tight text-white">{m.headline.word}</h1>
      <div className="mt-4 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-neutral-400" data-public-facts="">
        <span className="flex items-center gap-2" data-public-fact="updated"><LivePing color={h.color} /><span className="tabular-nums">Updated {formatSiteTime(new Date(m.now), m.tz)} {zoneName(m.tz, m.now)}</span></span>
        <span className="flex items-center gap-2" data-public-fact="uptime"><ChartLineUp weight="bold" className="h-4 w-4 text-neutral-500" aria-hidden="true" /><span className="tabular-nums">{m.uptime != null ? fmtUptimePct(m.uptime) : DASH} uptime in {STATUS_TILE_DAYS} days</span></span>
        {m.places.length > 0 && (
          <span className="flex items-center gap-2" data-public-fact="places">
            <Places places={m.places} />
            {m.places.length === 1 ? `checked from ${STATUS_PLACES[m.places[0]]?.name ?? m.places[0]}` : `checked from ${countWords(m.places.length)} places`}
          </span>
        )}
      </div>
    </section>
  )
}

/** Planned work as a notice: the wrench in its tile, what, when, the site's note, and the checks it covers. */
function Notice({ n, m }: { n: PublicNotice; m: PublicStatusModel }) {
  return (
    <section className={`${FRAME_SURFACE} flex gap-4 px-6 py-5`} data-public-notice={n.going ? 'now' : 'planned'}>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center border border-white/[0.1] bg-white/[0.03]" aria-hidden="true">
        <Wrench weight="fill" className="h-[18px] w-[18px]" style={{ color: n.going ? MAINT_INK.now : MAINT_INK.planned }} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 text-sm">
          <span className="text-neutral-400">{n.going ? 'Maintenance in progress' : 'Planned maintenance'}</span>
          <span className="tabular-nums text-neutral-400">{whenWords(n, m.now, m.tz)}</span>
        </div>
        <p className="mt-1 text-base font-medium text-white">{n.work.name}</p>
        {n.work.notice_text && <p className="mt-1 text-sm text-neutral-300">{n.work.notice_text}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {n.checks.map((c) => {
            const K = KIND_ICON[c.kind] ?? Browser
            return <span key={c.id} className="inline-flex h-8 items-center gap-2 border border-white/[0.08] px-2.5 text-sm text-neutral-300" data-public-notice-check={c.id}><K className="h-4 w-4 shrink-0 text-neutral-400" aria-hidden="true" /><Own>{c.name}</Own></span>
          })}
        </div>
      </div>
    </section>
  )
}

/** One check as a card: its kind, name and status, its uptime and response time (or missed heartbeats), its strip. */
function CheckCard({ c }: { c: PublicCheck }) {
  const beat = c.row.check.kind === 'heartbeat'
  return (
    <article className={`${FRAME_SURFACE} ut-svc min-w-0 px-5 pb-3 pt-4`} data-uptime-row={c.row.check.id} data-public-card={c.row.check.id}>
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-3">
          <KindTile kind={c.row.check.kind} />
          <span className="truncate text-sm font-medium text-white" translate="no">{c.row.check.name}</span>
        </span>
        <StatusWord status={c.status} />
      </div>
      <div className="mt-4 grid grid-cols-2 gap-4">
        <div className="min-w-0">
          <p className="text-2xl font-semibold tabular-nums text-white" data-public-figure="uptime">{c.row.availability != null ? fmtUptimePct(c.row.availability) : DASH}</p>
          <p className="mt-0.5 truncate text-xs text-neutral-500">uptime</p>
        </div>
        <div className="min-w-0">
          <p className="text-2xl font-semibold tabular-nums text-white" data-public-figure={beat ? 'missed' : 'response'}>{beat ? String(c.missed) : c.avgMs != null ? fmtMs(c.avgMs) : DASH}</p>
          <p className="mt-0.5 truncate text-xs text-neutral-500">{beat ? (c.missed === 1 ? 'heartbeat missed' : 'heartbeats missed') : 'response time'}</p>
        </div>
      </div>
      <div className="mt-4"><Strip row={c.row} /></div>
    </article>
  )
}

/** Incidents and done planned work as one history, newest first, by month, each on a timeline beside its icon. */
function History({ m }: { m: PublicStatusModel }) {
  const months: { name: string; list: PublicHistoryEntry[] }[] = []
  for (const e of m.history) {
    const name = monthLabel(e.at, m.tz)
    const month = months.find((x) => x.name === name)
    if (month) month.list.push(e)
    else months.push({ name, list: [e] })
  }
  return (
    <section data-public-history="">
      <h2 className="mb-3 text-sm font-medium text-white">History</h2>
      <div className={FRAME_SURFACE}>
        {months.length === 0 && (
          <p className="flex items-center justify-center gap-2 px-6 py-8 text-sm text-neutral-500" data-public-history-empty=""><CheckCircle weight="fill" className="h-4 w-4" style={{ color: INK.up }} aria-hidden="true" />Nothing happened in the last three months.</p>
        )}
        {months.map((month, i) => (
          <div key={month.name} className={cn('px-6 pt-4', i > 0 && 'border-t border-white/[0.06]')}>
            <p className="text-xs font-medium text-neutral-500">{month.name}</p>
            <ol className="mt-3">
              {month.list.map((e, j) => {
                const I = e.kind === 'down' ? XCircle : Wrench
                return (
                  <li key={e.key} className="relative flex gap-4 pb-5" data-public-entry={e.key} data-public-entry-kind={e.kind}>
                    {j < month.list.length - 1 && <span className="absolute bottom-0 left-4 top-8 w-px -translate-x-1/2 bg-white/[0.08]" aria-hidden="true" />}
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center border border-white/[0.1] bg-white/[0.03]" aria-hidden="true">
                      <I weight="fill" className="h-4 w-4" style={{ color: e.kind === 'down' ? INK.down : MAINT_INK.planned }} />
                    </span>
                    <div className="min-w-0 flex-1 pt-1.5">
                      <div className="flex items-baseline justify-between gap-4">
                        <span className="min-w-0 truncate text-sm font-medium text-white">{e.check ? <><Own>{e.check}</Own>{e.title.slice(e.check.length)}</> : e.title}</span>
                        <span className="shrink-0 text-sm tabular-nums text-neutral-400">{fmtDurationSeconds(Math.round((e.end - e.at) / 1000))}</span>
                      </div>
                      <p className="mt-0.5 text-xs tabular-nums text-neutral-500">{entryLine(e, m.tz)}</p>
                      {e.cause && <p className="mt-1 text-sm text-neutral-300">{e.cause}</p>}
                    </div>
                  </li>
                )
              })}
            </ol>
          </div>
        ))}
      </div>
    </section>
  )
}

/**
 * The page, drawn from the server's read at the read's own instant (`generated_at`), so the page and its "Updated" time
 * agree for as long as the read is kept.
 */
export default function StatusPublicPage({ page, feed }: { page: PublicStatusPage; feed: string }) {
  const m = useMemo(() => statusModel(page, Date.parse(page.generated_at)), [page])
  const lists = m.showHistory || m.showMaintenance
  return (
    <div className="min-h-screen bg-background" data-public-status-page="">
      <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6" data-public-page="hero">
        <Header m={m} feed={feed} />
        <Hero m={m} />
        <div className="space-y-8">
          {m.notices.map((n) => <Notice key={n.work.id} n={n} m={m} />)}
          {m.checks.length > 0 && (
            <section data-uptime-block="tiles" data-uptime-tiles="public-cards">
              <style>{TILES_CSS}</style>
              <div className="mb-3 flex items-baseline justify-between gap-4">
                <h2 className="text-sm font-medium text-white">Checks</h2>
                <span className="text-xs text-neutral-500">Last {STATUS_TILE_DAYS} days</span>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                {m.checks.map((c) => <CheckCard key={c.row.check.id} c={c} />)}
              </div>
            </section>
          )}
          {lists && <History m={m} />}
        </div>
      </div>
    </div>
  )
}
