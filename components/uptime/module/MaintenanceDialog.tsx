'use client'
// Planning maintenance (beta uptime-module, phase 5; round 8, rulings R19 to R21), in the popup the add check form
// is (R15: the funnel editor's popup): the app's Dialog at 768 px, the titled head, a name, then each part under its
// head in a light card: when (a day on Pulse's own calendar and two times typed as text, R19; how it repeats on the
// orange tabs, R20), the checks it covers, and "On your site" (R4, R22, R39, R43): the notice a site shows, where it
// shows, its preview, then the line the site pastes beside the Pulse script (round 15's B, the line last). The same
// popup edits a window (R21): Delete, or "End the work now" while it goes on. From the lab's
// Pulse/docs/data/23-11-2026-uptime-page/lab/round/v8/MaintenanceForm.tsx.
//
// The notice's one link (round 8's "Link to your status page", R4): offered once the site's status page is published
// (the server refuses it before), on by default for new work then, as round 8 drew it.
//
// The day and the times go to the server as the site reads them; the server resolves them in the site's time zone.
import { useEffect, useRef, useState } from 'react'
import { CalendarBlank, CaretLeft, CaretRight, Check, Clock, TextAa, Trash, Wrench } from '@phosphor-icons/react'
import { Button, Input } from '@ciphera-net/facet'
import { NOTICE_LEAD_MS, type NoticeLook } from '@/tracker/noticeDraw'
import { BlockTabs } from '@/components/dashboard/BlockTabs'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { ApiError } from '@/lib/api/client'
import {
  createUptimeMaintenance, deleteUptimeMaintenance, endUptimeMaintenance, updateUptimeMaintenance,
  type UptimeMaintenanceWindow, type UptimeRepeat,
} from '@/lib/api/uptime'
import { panelSurface } from '@/lib/dashboard/frame'
import { shiftDayKey, zoneDayKey, zoneDayStartMs } from '@/lib/utils/siteTime'
import { cn } from '@/lib/utils'
import { CheckIcon } from './CheckIcon'
import { CopyBox, ToggleRow } from './FormParts'
import { NOTICE_LIMIT, fieldsOf, readTime } from './maintenance'
import { NoticePreview } from './NoticePreview'
import type { CheckInfo } from './model'
import { Own } from '@/lib/own-words'

const LINE = 'border-white/[0.08]'
const LABEL = 'mb-1 block text-xs font-medium text-neutral-400'
const HEAD = 'mb-2 text-sm font-medium text-neutral-300'
const CARD = `border bg-white/[0.02] p-4 ${LINE}`
const ERROR = 'ml-1 mt-1 text-xs font-medium text-destructive'

/** Where the notice shows (R22), each with the line that says what it does to the site's page (round 8). */
const LOOKS: { value: NoticeLook; label: string; line: string }[] = [
  { value: 'top', label: 'Top bar', line: "A bar above your site's header. It moves the page down by its height when it shows." },
  { value: 'bottom', label: 'Bottom bar', line: 'A bar fixed to the bottom of the window. It can cover a chat button or a cookie banner.' },
  { value: 'corner', label: 'Corner card', line: 'A small card at the bottom right. The page under it never moves.' },
]
/** The second tag a site pastes beside the Pulse script (R39), naming the site as the tracker's tag does. */
const noticeTag = (domain: string) => `<script defer data-domain="${domain}" src="https://js.ciphera.net/notice.js"></script>`

/**
 * The work's first occurrence as instants, from the popup's fields in the site's time zone (an end at or before the
 * start is the next day's), for the preview only: the server works out the window itself.
 */
function previewSpan(day: string, from: string, to: string, tz: string | null): { startMs: number; endMs: number } | null {
  const a = readTime(from)
  const b = readTime(to)
  if (!a || !b) return null
  const base = zoneDayStartMs(day, tz)
  const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
  const startMs = base + mins(a) * 60_000
  let endMs = base + mins(b) * 60_000
  if (endMs <= startMs) endMs += 86_400_000
  return { startMs, endMs }
}

const REPEATS: { value: UptimeRepeat; label: string }[] = [
  { value: 'once', label: 'Once' },
  { value: 'weekly', label: 'Every week' },
  { value: 'monthly', label: 'Every month' },
]

// ─── The day: Pulse's own calendar (R19) ─────────────────────────────────────────────────────────────────────────
// The month grid is the dashboard date picker's (components/ui/DateRangePicker.tsx: its header, its Mo to Su row, its
// day cells and their classes), here picking one day, on the solid menu surface (glass only in a portal).
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const ymd = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
/** The dashboard picker's month: Monday first, the days of the months around it to fill the weeks. */
function monthDays(year: number, month: number) {
  let startDay = new Date(year, month, 1).getDay() - 1
  if (startDay < 0) startDay = 6
  const inMonth = new Date(year, month + 1, 0).getDate()
  const before = new Date(year, month, 0).getDate()
  const days: { date: string; day: number; isCurrentMonth: boolean }[] = []
  for (let i = startDay - 1; i >= 0; i--) days.push({ date: ymd(month === 0 ? year - 1 : year, month === 0 ? 11 : month - 1, before - i), day: before - i, isCurrentMonth: false })
  for (let d = 1; d <= inMonth; d++) days.push({ date: ymd(year, month, d), day: d, isCurrentMonth: true })
  const rest = 7 - (days.length % 7)
  if (rest < 7) for (let d = 1; d <= rest; d++) days.push({ date: ymd(month === 11 ? year + 1 : year, month === 11 ? 0 : month + 1, d), day: d, isCurrentMonth: false })
  return days
}
/** "Tuesday 8 December 2026": a calendar day, read as written. */
const dayWords = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).replace(',', '')

function DayCalendar({ value, today, max, onPick }: { value: string; today: string; max: string; onPick: (day: string) => void }) {
  const [view, setView] = useState(() => ({ year: Number(value.slice(0, 4)), month: Number(value.slice(5, 7)) - 1 }))
  const out = (date: string) => date < today || date > max
  const dayClass = (date: string, isCurrentMonth: boolean) => {
    if (!isCurrentMonth) return 'text-muted-foreground/40'
    if (out(date)) return 'text-muted-foreground/25 cursor-not-allowed'
    if (date === value) return 'bg-primary text-primary-foreground'
    if (date === today) return 'ring-1 ring-primary/50 text-foreground'
    return 'text-foreground hover:bg-accent'
  }
  return (
    <div role="group" aria-label="Day" className={cn('absolute left-0 top-full z-30 mt-1 w-[280px] max-w-[calc(100vw-48px)] p-3 shadow-lg', panelSurface(false))} data-maint-calendar="">
      <div className="mb-3 flex items-center justify-between">
        <button type="button" onClick={() => setView((v) => (v.month === 0 ? { year: v.year - 1, month: 11 } : { year: v.year, month: v.month - 1 }))} aria-label="Previous month" className="rounded-none p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
          <CaretLeft weight="bold" className="h-3.5 w-3.5" />
        </button>
        <span className="text-sm font-medium text-foreground">{MONTHS[view.month]} {view.year}</span>
        <button type="button" onClick={() => setView((v) => (v.month === 11 ? { year: v.year + 1, month: 0 } : { year: v.year, month: v.month + 1 }))} aria-label="Next month" className="rounded-none p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
          <CaretRight weight="bold" className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="mb-1 grid grid-cols-7">
        {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => <div key={d} className="py-1 text-center text-[11px] font-medium text-muted-foreground/70">{d}</div>)}
      </div>
      <div className="grid grid-cols-7">
        {monthDays(view.year, view.month).map((d, i) => (
          <button key={i} type="button" disabled={!d.isCurrentMonth || out(d.date)} onClick={() => onPick(d.date)} aria-pressed={d.date === value} data-cal-day={d.isCurrentMonth ? d.date : undefined} className={`flex h-11 w-full items-center justify-center text-sm transition-colors sm:h-9 sm:w-9 ${dayClass(d.date, d.isCurrentMonth)}`}>
            {d.day}
          </button>
        ))}
      </div>
    </div>
  )
}

/** The day's field: drawn as Facet's Input, a button that opens the calendar under it. */
function DayField({ value, today, max, open, onOpen, onPick, error }: { value: string; today: string; max: string; open: boolean; onOpen: (open: boolean) => void; onPick: (day: string) => void; error: string | null }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) onOpen(false) }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open, onOpen])
  return (
    <div className="min-w-0">
      <label htmlFor="maint-day" className={LABEL}>Day</label>
      <div ref={box} className="relative">
        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true"><CalendarBlank className="h-4 w-4" /></span>
        <button
          id="maint-day"
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => onOpen(!open)}
          data-day={value}
          className={cn('flex h-11 w-full items-center truncate rounded-none border bg-transparent pl-10 pr-3.5 text-left text-base transition-colors duration-fast ease-apple focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring md:text-sm', open ? 'border-white/40' : error ? 'border-destructive' : 'border-input')}
        >
          {dayWords(value)}
        </button>
        {open && <DayCalendar value={value} today={today} max={max} onPick={(d) => { onPick(d); onOpen(false) }} />}
      </div>
      {error && <p className={ERROR}>{error}</p>}
    </div>
  )
}

// ─── A time: a plain text field (R19) ────────────────────────────────────────────────────────────────────────────
function TimeField({ id, label, value, onChange, error }: { id: string; label: string; value: string; onChange: (v: string) => void; error: string | null }) {
  const [text, setText] = useState(value)
  const [wrong, setWrong] = useState(false)
  useEffect(() => { setText(value); setWrong(false) }, [value])
  const settle = () => {
    const t = readTime(text)
    if (t) { setText(t); setWrong(false); onChange(t) } else setWrong(true)
  }
  const shown = wrong ? 'Write a time like 02:00.' : error
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={LABEL}>{label}</label>
      <Input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        maxLength={5}
        value={text}
        placeholder="02:00"
        onChange={(e) => { setText(e.target.value); if (wrong) setWrong(false) }}
        onBlur={settle}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); settle() } }}
        icon={<Clock className="h-4 w-4" aria-hidden="true" />}
        // The line is drawn here, not by Facet's `error`: with an icon, Facet centres the icon on the field and its error
        // line together, so the clock slid down under a wrong time.
        className={cn('pl-10 tabular-nums', shown && 'border-destructive focus-visible:ring-destructive')}
        aria-invalid={shown ? true : undefined}
        aria-describedby={shown ? `${id}-wrong` : undefined}
      />
      {shown && <p id={`${id}-wrong`} className={ERROR}>{shown}</p>}
    </div>
  )
}

/** Why the server refused the window, by the field it names ('' for the whole window). */
type Refusal = { field: string; error: string }
function refusalOf(e: unknown, fallback: string): Refusal {
  if (e instanceof ApiError && e.data && typeof e.data.error === 'string') {
    return { field: typeof e.data.field === 'string' ? e.data.field : '', error: e.data.error }
  }
  return { field: '', error: fallback }
}

/** What the popup did to a window, for the page to say so. */
export type MaintenanceChange = 'planned' | 'saved' | 'ended' | 'deleted'

export interface MaintenanceDialogProps {
  open: boolean
  onClose: () => void
  siteId: string
  /** The site's time zone: the popup's day and times are read in it. */
  tz: string | null
  /** The site's domain: the notice's tag names it. */
  domain: string
  /** Now, as the page reads it. */
  now: number
  /** The site's checks, in the page's order. */
  checks: CheckInfo[]
  /** A window to edit, or null to plan a new one. */
  editing: UptimeMaintenanceWindow | null
  /** Called once a window was planned, saved, ended or deleted, with its name. */
  onChanged: (change: MaintenanceChange, name: string) => void
  /** Whether the site's status page is published (the notice's link goes to it); undefined while it is read. */
  statusPublished?: boolean
}

export function MaintenanceDialog({ open, onClose, siteId, tz, domain, now, checks, editing, onChanged, statusPublished }: MaintenanceDialogProps) {
  const today = zoneDayKey(new Date(now), tz)
  const fresh = () => {
    if (editing) {
      return {
        name: editing.name, ...fieldsOf(editing, tz), repeats: editing.repeats, ids: editing.monitor_ids,
        notice: { on: editing.notice_on, look: editing.notice_look as NoticeLook, text: editing.notice_text, link: editing.notice_link },
      }
    }
    // A new window starts as the next night's quiet hour, covering every check, with the notice off (R4) and, once the
    // site has a published status page, its link on (round 8). The link is null until the owner flips it: it then
    // follows the page's state, which the page reads only once a popup opens, so it is often still on its way here.
    return {
      name: '', day: shiftDayKey(today, 1), from: '02:00', to: '03:00', repeats: 'once' as UptimeRepeat, ids: checks.map((c) => c.id),
      notice: { on: false, look: 'top' as NoticeLook, text: '', link: null as boolean | null },
    }
  }
  const [f, setF] = useState(fresh)
  const [dayOpen, setDayOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [refusal, setRefusal] = useState<Refusal | null>(null)
  useEffect(() => {
    if (!open) return
    setF(fresh())
    setDayOpen(false)
    setBusy(false)
    setRefusal(null)
  }, [open, editing?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const set = (patch: Partial<typeof f>) => setF((was) => ({ ...was, ...patch }))
  const setNotice = (patch: Partial<typeof f.notice>) => setF((was) => ({ ...was, notice: { ...was.notice, ...patch } }))
  const toggleCheck = (id: string) => setF((was) => ({ ...was, ids: was.ids.includes(id) ? (was.ids.length > 1 ? was.ids.filter((x) => x !== id) : was.ids) : [...was.ids, id] }))
  const errorOf = (field: string) => (refusal && refusal.field === field ? refusal.error : null)
  const inProgress = !!editing?.now
  const ready = f.name.trim() !== '' && f.ids.length > 0 && (!f.notice.on || f.notice.text.trim() !== '') && !busy
  // The preview shows the work as a visitor sees it the evening before (round 15).
  const span = previewSpan(f.day, f.from, f.to, tz)
  const look = LOOKS.find((l) => l.value === f.notice.look) ?? LOOKS[0]
  // The link needs a published status page; while the page is read, the server decides.
  const linkable = statusPublished !== false
  const link = (f.notice.link ?? statusPublished === true) && linkable

  const run = async (act: () => Promise<unknown>, fallback: string, change: MaintenanceChange, name: string) => {
    setBusy(true)
    setRefusal(null)
    try {
      await act()
      onChanged(change, name)
      onClose()
    } catch (e) {
      setRefusal(refusalOf(e, fallback))
      setBusy(false)
    }
  }
  const input = () => ({
    name: f.name.trim(), day: f.day, from: f.from, to: f.to, repeats: f.repeats, monitor_ids: f.ids,
    notice: { on: f.notice.on, look: f.notice.look, text: f.notice.text.trim(), link: f.notice.on && link },
  })
  const save = () => run(
    () => (editing ? updateUptimeMaintenance(siteId, editing.id, input()) : createUptimeMaintenance(siteId, input())),
    editing ? "Couldn't save the maintenance. Try again in a moment." : "Couldn't plan the maintenance. Try again in a moment.",
    editing ? 'saved' : 'planned',
    f.name.trim(),
  )
  const named = refusal && !['name', 'day', 'from', 'to', 'repeats', 'monitor_ids', 'notice_text', 'notice_look', 'notice_link'].includes(refusal.field) ? refusal : null

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent
        className="flex max-h-[88vh] w-full flex-col gap-0 p-0 sm:max-w-3xl"
        // Escape closes the open calendar first, as the funnel editor's open panels do.
        onEscapeKeyDown={(ev) => { if (dayOpen) { ev.preventDefault(); setDayOpen(false) } }}
        data-maint-form={editing ? 'edit' : 'new'}
      >
        <div className={`shrink-0 border-b px-6 py-4 pe-14 ${LINE}`}>
          <DialogTitle className="flex items-center gap-2 text-lg font-semibold text-white">
            <Wrench className="h-5 w-5 shrink-0 text-neutral-400" aria-hidden="true" />
            {editing ? 'Edit maintenance' : 'Plan maintenance'}
          </DialogTitle>
        </div>
        <form className="flex min-h-0 flex-1 flex-col" onSubmit={(e) => { e.preventDefault(); if (ready) void save() }}>
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5" data-maint-body="">
            <section data-maint-part="name">
              <label htmlFor="maint-name" className="mb-1.5 block text-sm font-medium text-neutral-300">Name</label>
              <Input id="maint-name" value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Database upgrade" maxLength={60} icon={<TextAa className="h-4 w-4" aria-hidden="true" />} className="pl-10" aria-invalid={!!errorOf('name')} />
              {errorOf('name') && <p className={ERROR}>{errorOf('name')}</p>}
            </section>

            <section data-maint-part="when">
              <p className={HEAD}>When</p>
              <div className={cn(CARD, 'space-y-4')} data-maint-card="when">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1.4fr_1fr_1fr]">
                  <DayField value={f.day} today={today} max={shiftDayKey(today, 365)} open={dayOpen} onOpen={setDayOpen} onPick={(d) => set({ day: d })} error={errorOf('day')} />
                  <TimeField id="maint-from" label="From" value={f.from} onChange={(v) => set({ from: v })} error={errorOf('from')} />
                  <TimeField id="maint-to" label="To" value={f.to} onChange={(v) => set({ to: v })} error={errorOf('to')} />
                </div>
                <div>
                  <p className={LABEL}>Repeats</p>
                  {/* R20: the dashboard's own tabs, the orange thumb, as the blocks' tabs are. */}
                  <div data-maint-repeat=""><BlockTabs aria-label="Repeats" tabs={REPEATS} value={f.repeats} onChange={(v) => set({ repeats: v })} /></div>
                  {errorOf('repeats') && <p className={ERROR}>{errorOf('repeats')}</p>}
                </div>
                <p className="text-xs text-neutral-500">Times are in the site&apos;s time zone, {tz || 'UTC'}.</p>
              </div>
            </section>

            <section data-maint-part="checks">
              <p className={HEAD}>Checks it covers</p>
              <div className={CARD} data-maint-card="checks">
                <div className="flex flex-wrap gap-2" data-maint-checks="">
                  {checks.map((c) => {
                    const on = f.ids.includes(c.id)
                    return (
                      <button
                        key={c.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggleCheck(c.id)}
                        className={cn(
                          'inline-flex h-9 items-center gap-2 border px-3 text-sm transition-colors duration-fast ease-apple focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange',
                          on ? 'border-white/40 bg-white/[0.04] text-white' : `${LINE} text-neutral-400 hover:border-white/20 hover:text-neutral-300`,
                        )}
                        data-maint-check={c.id}
                      >
                        <CheckIcon check={c} />
                        <Own>{c.name}</Own>
                        {on && <Check weight="bold" className="h-3 w-3 text-brand-ink" aria-hidden="true" />}
                      </button>
                    )
                  })}
                </div>
                <p className="mt-3 text-xs text-neutral-500">Pulse keeps checking during the work. Failed checks don&apos;t count as downtime and send no alerts. A check that still fails when the work ends counts from then.</p>
                {errorOf('monitor_ids') && <p className={ERROR}>{errorOf('monitor_ids')}</p>}
              </div>
            </section>

            <section data-maint-part="site">
              <p className={HEAD}>On your site</p>
              <div className={cn(CARD, 'space-y-4')} data-maint-card="site">
                <ToggleRow id="notice" name="Show a notice on your site" line="It shows from 24 hours before the work until it ends." on={f.notice.on} onChange={() => setNotice({ on: !f.notice.on })} />
                {f.notice.on && (
                  <>
                    <div>
                      <label htmlFor="maint-text" className={LABEL}>What visitors read</label>
                      <Input id="maint-text" value={f.notice.text} onChange={(e) => setNotice({ text: e.target.value.slice(0, NOTICE_LIMIT) })} placeholder="Checkout may be unavailable for a few minutes." maxLength={NOTICE_LIMIT} aria-invalid={!!errorOf('notice_text')} />
                      <p className="mt-1.5 text-xs tabular-nums text-neutral-500" data-maint-count="">{f.notice.text.length} of {NOTICE_LIMIT} characters, plain text.</p>
                      {errorOf('notice_text') && <p className={ERROR}>{errorOf('notice_text')}</p>}
                    </div>
                    <div data-maint-link={link ? 'on' : 'off'}>
                      <ToggleRow
                        id="link"
                        name="Link to your status page"
                        line={linkable ? 'It is the only link a notice can carry.' : 'A notice can link to the status page once the site has one.'}
                        on={link}
                        disabled={!linkable}
                        onChange={() => setNotice({ link: !link })}
                      />
                      {errorOf('notice_link') && <p className={ERROR}>{errorOf('notice_link')}</p>}
                    </div>
                    <div data-maint-look="">
                      <p className={LABEL}>Where it shows</p>
                      <BlockTabs aria-label="Where it shows" tabs={LOOKS} value={f.notice.look} onChange={(v) => setNotice({ look: v })} />
                      <p className="mt-1.5 text-xs text-neutral-500" data-maint-look-line="">{look.line}</p>
                      {errorOf('notice_look') && <p className={ERROR}>{errorOf('notice_look')}</p>}
                    </div>
                    {span && (
                      <div>
                        <p className={LABEL}>Preview</p>
                        <NoticePreview startMs={span.startMs} endMs={span.endMs} text={f.notice.text} link={link} look={f.notice.look} now={span.startMs - NOTICE_LEAD_MS / 4} />
                        <p className="mt-2 text-xs text-neutral-500">Visitors see the day and times in their own time zone. Closing the notice hides it on that page only, as Pulse stores nothing on their device.</p>
                      </div>
                    )}
                    <div data-maint-install="">
                      <p className={LABEL}>Add it to your site</p>
                      <CopyBox id="maint-notice-tag" value={noticeTag(domain)} lines={2} />
                      <p className="mt-1.5 text-xs text-neutral-500">Paste this line beside the Pulse script on your site, once. It shows nothing until work is planned.</p>
                    </div>
                  </>
                )}
              </div>
            </section>
          </div>
          <div className={`flex shrink-0 items-center gap-2 border-t px-6 py-3 ${LINE}`}>
            {editing && (inProgress ? (
              <Button type="button" variant="ghost" size="sm" className="gap-1.5 [&_svg]:size-3.5" disabled={busy} onClick={() => void run(() => endUptimeMaintenance(siteId, editing.id), "Couldn't end the work. Try again in a moment.", 'ended', editing.name)} data-maint-end="">
                <Check aria-hidden="true" />End the work now
              </Button>
            ) : (
              <Button type="button" variant="ghost" size="sm" className="gap-1.5 text-red-400 hover:text-red-300 [&_svg]:size-3.5" disabled={busy} onClick={() => void run(() => deleteUptimeMaintenance(siteId, editing.id), "Couldn't delete the maintenance. Try again in a moment.", 'deleted', editing.name)} data-maint-delete="">
                <Trash aria-hidden="true" />Delete
              </Button>
            ))}
            <span className="min-w-0 flex-1 text-xs text-red-400" aria-live="polite">{named?.error}</span>
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="default" disabled={!ready} isLoading={busy} data-maint-submit="">
              {editing ? 'Save' : (<><Wrench className="h-4 w-4" aria-hidden="true" />Plan maintenance</>)}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
