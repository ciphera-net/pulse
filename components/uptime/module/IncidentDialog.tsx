'use client'
// An incident in the app's Dialog over the check (beta uptime-module; owner rulings R16 to R18), drawn as the funnel
// editor's popup is: its width (`sm:max-w-3xl`), its head (the check's own mark before the title, as the picker shows
// it), and its parts as cards 16 px apart with 16 px inside, each as tall as what it holds. From the lab's round 7
// (Pulse/docs/data/23-11-2026-uptime-page/lab/round/v7/IncidentView.tsx).
//
// What it draws is what Pulse keeps of an incident: its times, its cause in one plain sentence (R17: words first,
// never the raw answer), the minutes around it, what the checker saw on the check that opened it (phase 2: the
// request's steps as round 9's timeline, the raw answer behind "Show the raw answer", the picture of the page it got;
// Seen.tsx), and the checks made during it. A heartbeat's incident has no request to show: round 7 draws what was
// expected of its job and the calls around it instead (phase 3).
import { type CSSProperties, type ReactNode } from 'react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { fmtDurationSeconds, fmtMs, humanizeCause } from '@/components/uptime/uptimeMetrics'
import { formatSiteDay, formatSiteTime } from '@/lib/utils/siteTime'
import { cn } from '@/lib/utils'
import { placeName } from './Blocks'
import { Dot, ListCard, Message, type LRow } from './ListCard'
import { episodeSeconds, everyWords, lateWords, type Episode } from './model'
import { useCheckSeen, useChecksBetween } from './reads'
import { SeenDetails } from './Seen'
import { INK } from './status'
import { TILES_CSS } from './StatusTiles'

const LINE = 'border-white/[0.08]'
const CARD = `border bg-white/[0.02] p-4 ${LINE}`
const CARD_HEAD = 'text-sm font-medium text-neutral-300'
const EDGE = 4
const MIN = 60_000
/** The checks during an incident are listed up to this many minutes after it ends: the recovery. */
const AFTER_MIN = 2
/** How long the raw checks are kept (pulse-backend UPTIME_CHECK_RETENTION_DAYS, 90), less its two days of purge slack. */
const RAW_KEPT_MS = 88 * 86_400_000

export interface IncidentOf {
  episode: Episode
  checkName: string
  checkKind: string
  monitorId: string
  timeoutSeconds: number
  /** What the check asks, as the page writes it (targetOf): the picture's frame names it. */
  target: string
  /** A heartbeat's interval and grace (seconds) and the address its job calls; absent for every other kind. */
  heartbeat?: { every: number; grace: number; address: string | null }
}

export const causeOf = (e: Episode, timeoutSeconds: number) =>
  humanizeCause(e.error, e.code, timeoutSeconds) ?? (e.kind === 'down' ? 'The site did not answer' : 'Something answered in place of the site')

/** When it began and ended, the day said again when it ended on another day. */
export function whenLine(e: Episode, zone: string, now: number) {
  const day = formatSiteDay(e.start, zone)
  const endDay = e.end ? formatSiteDay(e.end, zone) : day
  const end = e.end ? `${endDay !== day ? `${endDay}, ` : ''}${formatSiteTime(e.end, zone)}` : 'now'
  return `${day}, ${formatSiteTime(e.start, zone)} to ${end} · ${fmtDurationSeconds(episodeSeconds(e, now))}`
}

function StatusLine({ e }: { e: Episode }) {
  const ink = e.end ? INK.up : e.kind === 'down' ? INK.down : INK.unseen
  const word = e.end ? 'Resolved' : e.kind === 'down' ? 'Down now' : "Can't check now"
  return (
    <span className="flex min-w-0 items-center gap-2 text-sm" data-incident-status={e.end ? 'resolved' : 'ongoing'}>
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: ink }} aria-hidden="true" />
      <span className="shrink-0 font-medium text-white">{word}</span>
    </span>
  )
}

export interface MinuteBar { startMs: number; ms: number; state: 'ok' | 'down' | 'unseen' }

/**
 * The minutes around the incident in 90 bars, as the status page draws its 90 days: a minute a bar while the incident
 * and ten minutes either side fit in 90, else whole minutes a bar, the incident in the middle. An ongoing incident ends
 * at now. Pure.
 */
export function minutesAround(e: Episode, now: number): MinuteBar[] {
  const BARS = 90
  const start = e.start.getTime()
  const end = e.end?.getTime() ?? now
  const per = Math.max(1, Math.ceil((end - start + 20 * MIN) / MIN / BARS)) * MIN
  const span = per * BARS
  let from = Math.floor((start - (span - (end - start)) / 2) / MIN) * MIN
  if (from + span > now) from = Math.floor((now - span) / MIN) * MIN
  const bars: MinuteBar[] = []
  for (let t = from; bars.length < BARS; t += per) {
    const hit = t < end && t + per > start
    bars.push({ startMs: t, ms: per, state: hit ? (e.kind === 'down' ? 'down' : 'unseen') : 'ok' })
  }
  return bars
}

/** The minutes around the incident in the status page's tiles: a bar a minute (or a few), the incident lit. */
function MinuteStrip({ e, zone, now }: { e: Episode; zone: string; now: number }) {
  const bars = minutesAround(e, now)
  const n = bars.length
  const per = bars[0] ? Math.round(bars[0].ms / MIN) : 1
  const last = bars[n - 1]
  return (
    <section className={CARD} data-uptime-block="minutes">
      <style>{TILES_CSS}</style>
      <div className="mb-3 flex items-center justify-between gap-3">
        <span className={cn('whitespace-nowrap', CARD_HEAD)}>{per === 1 ? 'Minute by minute' : `${per} minutes a bar`}</span>
      </div>
      <div className="ut-svc relative">
        <span className="ut-bars" style={{ '--n': n } as CSSProperties} role="img" aria-label={`The minutes around the incident: ${whenLine(e, zone, now)}.`}>
          {bars.map((b, i) => (
            <span key={b.startMs} className={cn('ut-b', `ut-${b.state}`)} style={{ '--i': i } as CSSProperties} data-minute-tile={b.state}>
              <span className={cn('ut-ro', i < EDGE && 'ut-al', i >= n - EDGE && 'ut-ar')}>
                <i className={cn('ut-k', `ut-${b.state}`)} />
                <b>{formatSiteTime(new Date(b.startMs), zone)}</b>
                <span>{b.state === 'ok' ? 'up' : b.state === 'down' ? 'down' : "couldn't check"}</span>
              </span>
            </span>
          ))}
        </span>
        <div className="ut-axis">
          <span>{bars[0] ? formatSiteTime(new Date(bars[0].startMs), zone) : ''}</span>
          <span>{last ? formatSiteTime(new Date(last.startMs + last.ms), zone) : ''}</span>
        </div>
      </div>
    </section>
  )
}

/** What happened, in one plain sentence (R17: the card leads with words, never the raw answer). Pure. */
export function plainOf(e: Episode, kind: string, timeoutSeconds: number): string {
  const who = kind === 'api' ? 'The endpoint' : "Your site's server"
  // A word on a page and an API check first: the text they quote is the site's own and may hold any word matched below.
  const word = (e.error ?? '').match(/^word not found: "([\s\S]*)"$/)
  if (word) return `The page answered but did not say "${word[1]}", so Pulse counted the check as down.`
  const answer = (e.error ?? '').match(/^answer missing: "([\s\S]*)"$/)
  if (answer) {
    const text = answer[1].includes('"') ? answer[1] : `"${answer[1]}"`
    return `The endpoint answered but its answer did not contain ${text}, so Pulse counted the check as down.`
  }
  // A DNS check: the record pointed elsewhere, or there was none.
  const mismatch = (e.error ?? '').match(/^record mismatch: ([A-Z]+) answered ([\s\S]*) \(expected ([\s\S]*)\)$/)
  if (mismatch) return `The ${mismatch[1]} record pointed to ${mismatch[2]} instead of ${mismatch[3]}, so Pulse counted the check as down.`
  const missing = (e.error ?? '').match(/^record missing: no ([A-Z]+) record$/)
  if (missing) return `The name had no ${missing[1]} record, so Pulse counted the check as down.`
  // A heartbeat (its own card says more, HeartbeatFacts): its job did not call in time.
  if ((e.error ?? '').startsWith('no ping: ')) return `No call came in time, so Pulse counted the job as down until the next call.`
  const err = (e.error ?? '').toLowerCase()
  if (kind === 'port') {
    if (err.includes('refused')) return 'The server refused the connection, so the port is closed.'
    if (err.includes('deadline') || err.includes('timeout') || err.includes('timed out')) return `The server did not take the connection within ${timeoutSeconds} seconds.`
  }
  if (e.kind === 'inconclusive') return "Something answered in place of your site, so Pulse couldn't see the page. Checks like this count neither for nor against your uptime."
  if (err.includes('deadline') || err.includes('timeout') || err.includes('timed out')) return `${who} sent no answer for ${timeoutSeconds} seconds, so Pulse stopped waiting.`
  if (err.includes('refused')) return `${who} refused the connection, so nothing loaded.`
  if (e.code != null && e.code >= 400) return `${who} answered with an error, ${e.code}, so the page did not load.`
  return `${who} did not answer as it should, so Pulse counted the check as down.`
}

/**
 * The checks the popup reads: from a minute before the incident to AFTER_MIN minutes after it. An ongoing incident's
 * window ends at the minute the popup opened, so its key holds while it stays open. One window for both blocks that
 * read it, so they share one request.
 */
function windowOf(e: Episode, now: number): { from: string; to: string } {
  return {
    from: new Date(e.start.getTime() - MIN).toISOString(),
    to: new Date(Math.floor(((e.end?.getTime() ?? now) + AFTER_MIN * MIN) / MIN) * MIN).toISOString(),
  }
}

/**
 * What the checker saw when the incident began: one plain sentence, then what it kept of the check that opened the
 * incident (the check whose time is the incident's start, pulse-backend recordCheck): the steps, and the raw answer
 * behind its toggle. An incident from before the checker kept them, or one opened by the nightly repair, has the
 * sentence alone.
 */
function SeenBlock({ siteId, of, zone, now }: { siteId: string; of: IncidentOf; zone: string; now: number }) {
  const e = of.episode
  const { from, to } = windowOf(e, now)
  const { data } = useChecksBetween(siteId, of.monitorId, from, to)
  const start = e.start.getTime()
  const opening = data?.checks.find((c) => Date.parse(c.checked_at) === start)
    ?? data?.checks.find((c) => Date.parse(c.checked_at) >= start && (c.effective_status ?? c.status) !== 'up')
    ?? null
  const { data: seen } = useCheckSeen(siteId, of.monitorId, opening?.id ?? null)
  return (
    <section className={CARD} data-uptime-block="seen">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className={CARD_HEAD}>What the checker saw</span>
      </div>
      <p className="text-sm text-neutral-300" data-seen-plain="">{plainOf(e, of.checkKind, of.timeoutSeconds)}</p>
      {/* The picture is drawn by the Lighthouse runner, in Geneva, just after the check that opened the incident. */}
      {seen && <SeenDetails seen={seen} error={e.error} timeoutSeconds={of.timeoutSeconds} address={of.target} caption={`${placeName('gva') ?? 'Geneva'}, ${formatSiteTime(e.start, zone)}`} />}
    </section>
  )
}

/** Every check made during the incident and the two minutes after it, oldest first; a failed check's code in coral. */
function ChecksDuring({ siteId, of, zone, now }: { siteId: string; of: IncidentOf; zone: string; now: number }) {
  const e = of.episode
  const { from, to } = windowOf(e, now)
  const { data, error } = useChecksBetween(siteId, of.monitorId, from, to)
  const rows: LRow[] = (data?.checks ?? []).map((c) => {
    const result = c.effective_status ?? c.status
    const down = result === 'down'
    return {
      key: c.id,
      name: formatSiteTime(c.checked_at, zone),
      icon: <Dot color={down ? INK.down : result === 'inconclusive' ? INK.unseen : INK.up} />,
      bar: c.response_time_ms ?? 0,
      values: [c.status_code ?? 0, c.response_time_ms ?? -1],
      shown: [
        down ? <span key="code" style={{ color: INK.down }}>{c.status_code ?? '—'}</span> : (c.status_code ?? '—'),
        c.response_time_ms == null ? '—' : fmtMs(c.response_time_ms),
      ],
      change: result === 'up' ? undefined : humanizeCause(c.error_message, c.status_code, of.timeoutSeconds) ?? undefined,
    }
  })
  const state: ReactNode = error
    ? <Message>{"Couldn't load the checks. Try again in a moment."}</Message>
    : !data ? <Message>Loading the checks…</Message>
      : rows.length === 0 ? <Message>{e.start.getTime() < now - RAW_KEPT_MS ? 'Pulse keeps checks for 90 days, and this incident is older.' : 'Pulse found no checks during this incident.'}</Message> : null
  return <ListCard id="during" name="Checks during it" cols={[{ key: 'code', label: 'Code' }, { key: 'time', label: 'Time' }]} rows={rows} own label="checks" state={state} frame="card" />
}

type Heartbeat = NonNullable<IncidentOf['heartbeat']>

/** When a call came, as the facts write it: its day and time in the site's zone. */
const dayAt = (d: Date | string, zone: string) => `${formatSiteDay(d, zone)} at ${formatSiteTime(d, zone)}`

/**
 * A heartbeat's incident (round 7): one plain sentence, then what was expected of its job and when it called. Each call
 * is an up check (the checker counts a call within a tick of its arrival), so the last call before the incident is the
 * newest up check in the interval and grace before it began; the next call is when it ended.
 */
function HeartbeatFacts({ siteId, of, hb, zone }: { siteId: string; of: IncidentOf; hb: Heartbeat; zone: string }) {
  const e = of.episode
  const from = new Date(e.start.getTime() - (hb.every + hb.grace) * 1000 - 2 * MIN).toISOString()
  const { data, error } = useChecksBetween(siteId, of.monitorId, from, e.start.toISOString())
  const last = [...(data?.checks ?? [])].reverse().find((c) => (c.effective_status ?? c.status) === 'up') ?? null
  const facts: [string, ReactNode][] = [
    ['Expected', `A call ${everyWords(hb.every)}`],
    ['May be late by', lateWords(hb.grace)],
    ['Last call before', error ? "Couldn't load it" : !data ? 'Loading…' : last ? dayAt(last.checked_at, zone) : 'None before it'],
    ['Next call', e.end ? dayAt(e.end, zone) : 'None yet'],
    ...(hb.address ? [['Your job calls', <span key="address" className="font-mono text-[12.5px] text-neutral-300">{hb.address}</span>] as [string, ReactNode]] : []),
  ]
  return (
    <section className={CARD} data-uptime-block="seen">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className={CARD_HEAD}>What happened</span>
      </div>
      <p className="mb-4 text-sm text-neutral-300" data-seen-plain="">
        No call came in by {formatSiteTime(e.start, zone)}, the end of the time it may be late by, so Pulse {e.end ? 'counted' : 'counts'} the job as down until the next call.
      </p>
      <dl data-heartbeat-facts="">
        {facts.map(([k, v]) => (
          <div key={k} className={`flex h-9 items-center gap-4 border-t text-sm ${LINE}`} data-heartbeat-fact={k}>
            <dt className="w-36 shrink-0 text-neutral-500">{k}</dt>
            <dd className="min-w-0 truncate text-neutral-300">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/**
 * The calls around a heartbeat's incident (round 7's "The nights around it", for any interval): each call the checker
 * counted, when it came and how late after the one before plus the interval, and each look that found none, in coral.
 * From three intervals before the incident to one after it. A call within a minute of its time is on time: the checker
 * counts a call within a tick of its arrival.
 */
function HeartbeatCalls({ siteId, of, hb, zone, now }: { siteId: string; of: IncidentOf; hb: Heartbeat; zone: string; now: number }) {
  const e = of.episode
  const span = (hb.every + hb.grace) * 1000
  const from = new Date(e.start.getTime() - 3 * span).toISOString()
  const to = new Date(Math.floor(Math.min(now, (e.end?.getTime() ?? now) + span) / MIN) * MIN).toISOString()
  const { data, error } = useChecksBetween(siteId, of.monitorId, from, to)
  const rows: LRow[] = []
  let before: number | null = null
  for (const c of data?.checks ?? []) {
    const at = Date.parse(c.checked_at)
    if ((c.effective_status ?? c.status) === 'up') {
      const lateMin = before == null ? null : Math.round((at - before - hb.every * 1000) / MIN)
      rows.push({
        key: c.id,
        name: formatSiteDay(c.checked_at, zone),
        icon: <Dot color={INK.up} />,
        bar: 1,
        values: [at, lateMin ?? -1],
        shown: [formatSiteTime(c.checked_at, zone), lateMin == null ? '—' : lateMin <= 1 ? 'On time' : fmtDurationSeconds(lateMin * 60)],
      })
      before = at
    } else {
      rows.push({
        key: c.id,
        name: formatSiteDay(c.checked_at, zone),
        icon: <Dot color={INK.down} />,
        bar: 0,
        values: [0, -1],
        shown: [<span key="none" style={{ color: INK.down }}>No call</span>, '—'],
      })
    }
  }
  const state: ReactNode = error
    ? <Message>{"Couldn't load the calls. Try again in a moment."}</Message>
    : !data ? <Message>Loading the calls…</Message>
      : rows.length === 0 ? <Message>{e.start.getTime() < now - RAW_KEPT_MS ? 'Pulse keeps checks for 90 days, and this incident is older.' : 'Pulse found no calls around this incident.'}</Message> : null
  return <ListCard id="during" name="Calls around it" cols={[{ key: 'arrived', label: 'Arrived' }, { key: 'late', label: 'Late' }]} rows={rows} own label="calls" state={state} frame="card" />
}

export function IncidentDialog({ siteId, of, zone, now, icon, onClose }: { siteId: string; of: IncidentOf | null; zone: string; now: number; icon?: ReactNode; onClose: () => void }) {
  return (
    <Dialog open={!!of} onOpenChange={(o) => { if (!o) onClose() }}>
      {of && (
        <DialogContent className="flex max-h-[88vh] w-full flex-col gap-0 p-0 sm:max-w-3xl" data-incident-popup="">
          <div className={`shrink-0 border-b px-6 py-4 pe-14 ${LINE}`}>
            <DialogTitle className="flex min-w-0 items-center gap-2 text-lg font-semibold text-white">
              {icon}
              <span className="min-w-0 truncate">{causeOf(of.episode, of.timeoutSeconds)}</span>
            </DialogTitle>
            <p className="mt-1 truncate text-sm text-neutral-400">{whenLine(of.episode, zone, now)}</p>
            <div className="mt-2"><StatusLine e={of.episode} /></div>
          </div>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5" data-incident-body="">
            {of.heartbeat ? (
              <>
                <HeartbeatFacts siteId={siteId} of={of} hb={of.heartbeat} zone={zone} />
                <HeartbeatCalls siteId={siteId} of={of} hb={of.heartbeat} zone={zone} now={now} />
              </>
            ) : (
              <>
                <MinuteStrip e={of.episode} zone={zone} now={now} />
                <SeenBlock siteId={siteId} of={of} zone={zone} now={now} />
                <ChecksDuring siteId={siteId} of={of} zone={zone} now={now} />
              </>
            )}
          </div>
        </DialogContent>
      )}
    </Dialog>
  )
}
