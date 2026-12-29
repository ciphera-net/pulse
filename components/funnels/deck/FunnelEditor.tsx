'use client'

// The beta Funnels page's create and edit popup (R154, R155; plan Pulse/docs/plans/24-11-2026-funnels-overhaul-plan.md):
// a form of step cards drawn with Pulse's own parts. A name, then the Visits card (R177: every visit, or only those
// meeting conditions saved with the funnel, ./visits.tsx), then one card for each step: its name with arrows and
// a bin, then Type, Operator and Value in one row (stacked on a phone), and Add filter on an event step; Add step under
// the cards. When creating, the ready-made funnels from the site's own data sit on one line above the name (R141 (6)).
// R177 also gives the popup its icons: every list and its options, each field's mark, the title and the footer.
// One line under the steps says what the funnel counts over the page's dates, measured as you edit; a measurement the
// editor no longer needs is cancelled (F13). Errors stay on their card when steps move or go (F12). Today's popup
// (../FunnelModal.tsx) stays for the page without the beta; this one reuses its suggestion field.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowSquareOut, CaretDown, CaretUp, ChartBar, Check, FileText, Funnel as FunnelIcon, House, Lightning, Path, Plus, Tag, TextAa, Trash, X } from '@phosphor-icons/react'
import { Button, Input, Spinner, toast } from '@ciphera-net/facet'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import Select from '@/components/ui/select'
import { SuggestInput, type FunnelPrefill } from '@/components/funnels/FunnelModal'
import { formatFunnelPct } from '@/components/funnels/FunnelColumns'
import { previewFunnel, type CreateFunnelRequest, type Funnel, type FunnelStats, type StepPropertyFilter } from '@/lib/api/funnels'
import { getJourneyFlow, type JourneyFlow } from '@/lib/api/journeys'
import { getEventPropertyValues, getGoalStats, getTopPages } from '@/lib/api/stats'
import { eventName } from '@/lib/dashboard/events'
import { getDateRange } from '@/lib/utils/dateRanges'
import { formatNumber } from '@/lib/utils/format'
import { cn } from '@/lib/utils'
import {
  apiStepOf, defaultName, draftOf, hostOf, MAX_FILTERS, MAX_STEPS, OUTBOUND_EVENT, periodWords, problemOf, readyMadeFunnels, validate,
  type Draft, type Kind, type Match, type ReadyMade, type Suggestion,
} from './editor'
import { OP_ICONS, VisitsCard, cleanVisits, iconed, visitsOf } from './visits'
import type { DimensionFilter } from '@/lib/filters'

const LINE = 'border-white/[0.08]'
const LABEL = 'mb-1 block text-xs font-medium text-neutral-400'
// The control spec of today's popup: h-10, border-border, sharp, the brand-orange focus ring.
const FIELD = 'h-10 w-full rounded-none border border-border bg-transparent px-3 text-sm text-white placeholder:text-neutral-600 transition-colors ease-apple focus:outline-none focus:ring-2 focus:ring-brand-orange [--field-ink:rgb(var(--white))]'
const ICON_BTN = 'flex h-10 w-9 shrink-0 items-center justify-center rounded-none text-neutral-500 transition-colors duration-fast ease-apple hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange disabled:pointer-events-none disabled:text-neutral-800'

const KINDS: { value: Kind; label: string }[] = [
  { value: 'page', label: 'Page' },
  { value: 'event', label: 'Event' },
  { value: 'outbound', label: 'Outbound link' },
]
const MATCHES: { value: Match; label: string }[] = [
  { value: 'exact', label: 'is' },
  { value: 'contains', label: 'contains' },
  { value: 'regex', label: 'matches the pattern' },
]
const ONLY_IS = [{ value: 'exact', label: 'is' }]
const FILTER_OPS: { value: StepPropertyFilter['operator']; label: string }[] = [
  { value: 'is', label: 'is' },
  { value: 'is_not', label: 'is not' },
  { value: 'contains', label: 'contains' },
  { value: 'not_contains', label: 'does not contain' },
]
// R177: every list carries its options' marks (a kind as its suggestions draw it, an operator, the property's tag).
const opsOf = <T extends string>(o: { value: T; label: string }[]) => iconed(o, (v) => OP_ICONS[v])

const blank = (id: number): Draft => ({ id, kind: 'page', match: 'exact', value: '', name: '', filters: [] })
const placeholderOf = (d: Draft) => (d.kind === 'event' ? 'signup' : d.kind === 'outbound' ? 'strava.com' : d.match === 'exact' ? '/pricing' : d.match === 'contains' ? '/blog/' : '^/docs/.*')
const glyphCls = 'h-4 w-4 shrink-0 text-neutral-500'
/** A suggestion's mark: an event, a link to another site, the home page or a page. */
function glyphOf(k: Kind, v: string) {
  if (k === 'event') return <Lightning className={glyphCls} aria-hidden="true" />
  if (k === 'outbound') return <ArrowSquareOut className={glyphCls} aria-hidden="true" />
  return v === '/' ? <House className={glyphCls} aria-hidden="true" /> : <FileText className={glyphCls} aria-hidden="true" />
}
const KIND_OPTIONS = iconed(KINDS, (k) => glyphOf(k as Kind, ''))
const MATCH_OPTIONS = opsOf(MATCHES)
const ONLY_IS_OPTIONS = opsOf(ONLY_IS)
const FILTER_OP_OPTIONS = opsOf(FILTER_OPS)

/** A card the server can measure: a value, no refused pattern, and a property on every filter. */
const measurable = (d: Draft) => !!d.value.trim() && !problemOf(d) && !(d.kind === 'event' && d.filters.some((f) => !f.key.trim()))

interface Props {
  isOpen: boolean
  onClose: () => void
  onSubmit: (data: CreateFunnelRequest) => Promise<void>
  initialData?: Funnel
  /** Create-mode seed (from a journey, or a link with steps); ignored when editing. */
  prefill?: FunnelPrefill
  siteId: string
  /** The page's dates: the counts line measures over them. */
  dateRange?: { start: string; end: string }
  /** Sent instead of the dates when the server resolves the view (All time). */
  apiPeriod?: string
  /** Editing only: closes the popup and asks the page's own delete question (with its Undo). */
  onDelete?: () => void
  /** The site's Outbound links switch (Settings, General). An outbound step says where to turn it on when it is off. */
  outboundOn?: boolean
}

export default function FunnelEditor({ isOpen, onClose, onSubmit, initialData, prefill, siteId, dateRange, apiPeriod, onDelete, outboundOn = true }: Props) {
  const creating = !initialData
  const nextId = useRef(0)
  const [name, setName] = useState(initialData?.name ?? prefill?.name ?? '')
  const description = initialData?.description ?? prefill?.description ?? ''
  const [drafts, setDrafts] = useState<Draft[]>(() => {
    const from = initialData?.steps ?? prefill?.steps
    if (from?.length) return from.map((st) => draftOf(st, nextId.current++))
    // A new funnel opens with two blank steps: a funnel needs at least two.
    return [blank(nextId.current++), blank(nextId.current++)]
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  // R177: the visits the funnel counts, null for every visit (the Visits card, ./visits.tsx).
  const [visits, setVisitsState] = useState<DimensionFilter[] | null>(() => visitsOf(initialData))
  const setVisits = (v: DimensionFilter[] | null) => { setVisitsState(v); clear('visits') }
  // The visits as the server measures and stores them: [] for every visit.
  const sentVisits = useMemo(() => cleanVisits(visits), [visits])
  const [saving, setSaving] = useState(false)

  // ── What the site offers, once per open: its pages, events and outbound destinations (the last 30 days) ──
  const [pages, setPages] = useState<Suggestion[] | null>(null)
  const [events, setEvents] = useState<Suggestion[] | null>(null)
  const [links, setLinks] = useState<Suggestion[] | null>(null)
  const [failed, setFailed] = useState({ pages: false, events: false, links: false })
  // undefined while it loads, null when it failed (the ready-made funnels then use pages and events alone).
  const [flow, setFlow] = useState<JourneyFlow | null | undefined>(undefined)
  useEffect(() => {
    if (!isOpen || !siteId) return
    let alive = true
    const r = getDateRange(30)
    const fail = (k: 'pages' | 'events' | 'links', set: (v: Suggestion[]) => void) => () => { if (alive) { setFailed((f) => ({ ...f, [k]: true })); set([]) } }
    getTopPages(siteId, r.start, r.end, 50)
      .then((ps) => { if (alive) setPages(ps.map((p) => ({ value: p.path, count: p.pageviews }))) })
      .catch(fail('pages', setPages))
    getGoalStats(siteId, r.start, r.end, 50)
      // Named as the dashboard names them ("Welcome step view", "Clicks"); a link to another site has its own Type.
      .then((gs) => { if (alive) setEvents(gs.filter((g) => g.event_name !== OUTBOUND_EVENT).map((g) => ({ value: g.event_name, label: eventName(g), count: g.count }))) })
      .catch(fail('events', setEvents))
    getEventPropertyValues(siteId, OUTBOUND_EVENT, 'url', r.start, r.end, 50)
      .then((vs) => {
        if (!alive) return
        const byHost = new Map<string, number>()
        for (const v of vs) { const h = hostOf(v.value); if (h) byHost.set(h, (byHost.get(h) ?? 0) + v.count) }
        setLinks([...byHost].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count))
      })
      .catch(fail('links', setLinks))
    if (creating) getJourneyFlow(siteId, r.start, r.end, { depth: 3 }).then((f) => { if (alive) setFlow(f) }).catch(() => { if (alive) setFlow(null) })
    return () => { alive = false }
  }, [isOpen, siteId, creating])
  const ready = useMemo<ReadyMade[]>(() => (creating && flow !== undefined && events && pages ? readyMadeFunnels(flow, events, pages) : []), [creating, flow, events, pages])
  const blankFunnel = creating && !name.trim() && drafts.every((d) => !d.value.trim() && !d.name.trim())

  // ── The measurement while editing (F13: a newer one cancels the one in flight) ──
  const [preview, setPreview] = useState<{ status: 'idle' | 'loading' | 'ready' | 'error'; stats?: FunnelStats }>({ status: 'idle' })
  const shape = JSON.stringify([sentVisits, drafts.map((d) => { const s = apiStepOf(d, []); return [s.category, s.type, s.value, s.property_filters] })])
  const usable = drafts.length >= 2 && drafts.every(measurable)
  useEffect(() => {
    if (!isOpen || !dateRange || !usable) { setPreview({ status: 'idle' }); return }
    const ctrl = new AbortController()
    setPreview((p) => ({ status: p.stats ? 'ready' : 'loading', stats: p.stats }))
    const t = setTimeout(() => {
      previewFunnel(siteId, drafts.map((d) => apiStepOf(d, events ?? [])), dateRange.start, dateRange.end, apiPeriod, ctrl.signal, sentVisits)
        .then((stats) => { if (!ctrl.signal.aborted) setPreview({ status: 'ready', stats }) })
        .catch(() => { if (!ctrl.signal.aborted) setPreview({ status: 'error' }) })
    }, 600)
    return () => { clearTimeout(t); ctrl.abort() }
    // `shape` stands for the steps as the server sees them: a renamed step measures nothing new.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, siteId, dateRange?.start, dateRange?.end, apiPeriod, shape, usable])

  // ── Cards ──
  const clear = (key: string) => setErrors((prev) => { if (!(key in prev)) return prev; const n = { ...prev }; delete n[key]; return n })
  const update = (id: number, patch: Partial<Draft>) => { setDrafts((ds) => ds.map((d) => (d.id === id ? { ...d, ...patch } : d))); clear(`step-${id}`) }
  const add = () => setDrafts((ds) => (ds.length >= MAX_STEPS ? ds : [...ds, blank(nextId.current++)]))
  const remove = (id: number) => { setDrafts((ds) => (ds.length <= 2 ? ds : ds.filter((d) => d.id !== id))); clear(`step-${id}`) }
  const move = (id: number, by: -1 | 1) => setDrafts((ds) => {
    const i = ds.findIndex((d) => d.id === id), j = i + by
    if (i < 0 || j < 0 || j >= ds.length) return ds
    const n = [...ds];[n[i], n[j]] = [n[j], n[i]]
    return n
  })
  const startFrom = (r: ReadyMade) => { setName(r.name); setDrafts(r.steps.map((st) => draftOf(st, nextId.current++))); setErrors({}) }

  // An open suggestion list claims Escape before the dialog does.
  const openPanels = useRef(0)
  const onPanelOpenChange = useCallback((open: boolean) => { openPanels.current += open ? 1 : -1 }, [])
  const fields = useRef(new Map<string, HTMLInputElement>())
  const register = (key: string) => (el: HTMLInputElement | null) => { if (el) fields.current.set(key, el); else fields.current.delete(key) }

  const submit = async () => {
    const found = validate(name, drafts)
    // A condition without a value is said where it is, never dropped in silence.
    if (visits !== null && (visits.length === 0 || visits.some((f) => !f.values.some((x) => x.trim())))) found.visits = 'Every condition needs a value, or choose All visits.'
    setErrors(found)
    const first = ['name', 'visits', ...drafts.map((d) => `step-${d.id}`)].find((k) => k in found)
    if (first) { fields.current.get(first)?.focus(); return }
    setSaving(true)
    try {
      await onSubmit({ name: name.trim(), description, steps: drafts.map((d) => apiStepOf(d, events ?? [])), visits: sentVisits })
      onClose()
    } catch {
      toast.error("Couldn't save the funnel. Try again.")
    } finally {
      setSaving(false)
    }
  }

  const when = periodWords(dateRange, apiPeriod)
  const counts = (() => {
    if (!usable) return <p className="text-sm text-neutral-500">Fill in two steps to see how many visitors this funnel counts.</p>
    if (preview.status === 'error') return <p className="text-sm text-neutral-500">{"Pulse couldn't measure this funnel just now. You can still save it."}</p>
    const st = preview.stats?.steps
    if (!st?.length || !when) return preview.status === 'loading' ? <p className="text-sm text-neutral-500">Measuring…</p> : null
    const a = st[0].visitors, b = st[st.length - 1].visitors
    if (!a) return <p className="text-sm text-neutral-400" data-editor-counts="">{when}, no visitor started this funnel.</p>
    return (
      <p className="text-sm text-neutral-400" data-editor-counts="">
        {when}, <span className="font-semibold tabular-nums text-white">{formatNumber(a)}</span> {a === 1 ? 'visitor' : 'visitors'} started this funnel
        and <span className="font-semibold tabular-nums text-white">{formatFunnelPct((b / a) * 100)}</span> completed it.
      </p>
    )
  })()

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent
        className="flex max-h-[88vh] w-full flex-col gap-0 p-0 sm:max-w-3xl"
        onOpenAutoFocus={(ev) => { ev.preventDefault(); fields.current.get('name')?.focus() }}
        onEscapeKeyDown={(ev) => { if (openPanels.current > 0) ev.preventDefault() }}
        data-funnel-editor=""
      >
        <div className={`shrink-0 border-b px-6 py-4 pe-14 ${LINE}`}>
          <DialogTitle className="flex items-center gap-2 text-lg font-semibold text-white">
            <FunnelIcon className="h-5 w-5 shrink-0 text-neutral-400" aria-hidden="true" />
            {creating ? 'Create funnel' : 'Edit funnel'}
          </DialogTitle>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {blankFunnel && ready.length > 0 && (
            <div className="flex flex-wrap items-center gap-2" data-editor-ready="">
              <span className="text-sm text-neutral-400">Start from</span>
              {ready.map((r) => (
                <button
                  key={r.name}
                  type="button"
                  onClick={() => startFrom(r)}
                  className="inline-flex h-8 max-w-full items-center rounded-none border border-white/[0.08] px-3 text-sm text-neutral-300 transition-colors duration-fast ease-apple hover:border-white/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
                  data-editor-ready-item=""
                >
                  <Path className="me-1.5 h-3.5 w-3.5 shrink-0 text-neutral-500" aria-hidden="true" />
                  <span className="truncate" translate="no">{r.name}</span>
                </button>
              ))}
            </div>
          )}

          <div>
            <label htmlFor="funnel-editor-name" className="mb-1.5 block text-sm font-medium text-neutral-300">Name</label>
            <Input
              id="funnel-editor-name"
              ref={register('name')}
              value={name}
              onChange={(ev) => { setName(ev.target.value); clear('name') }}
              placeholder="Signup flow"
              maxLength={100}
              aria-invalid={!!errors.name}
              icon={<TextAa className="h-4 w-4" aria-hidden="true" />}
              className={cn('pl-10', errors.name && 'border-red-500/60')}
            />
            {errors.name && <p className="mt-1 text-xs text-red-400">{errors.name}</p>}
          </div>

          <VisitsCard siteId={siteId} value={visits} onChange={setVisits} onPanelOpenChange={onPanelOpenChange} error={errors.visits} />

          <div className="space-y-3" data-editor-cards="">
            {drafts.map((d, i) => {
              const problem = problemOf(d)
              const error = errors[`step-${d.id}`]
              const said = problem ?? error
              const ops = d.kind === 'page' ? MATCH_OPTIONS : ONLY_IS_OPTIONS
              return (
                <div key={d.id} className={`space-y-3 border bg-white/[0.02] p-4 ${LINE}`} data-editor-card={i}>
                  <div className="flex items-end gap-1">
                    <div className="min-w-0 flex-1">
                      <label htmlFor={`funnel-editor-step-${d.id}`} className={LABEL}>Step {i + 1} name</label>
                      <div className="relative">
                        <span className="pointer-events-none absolute inset-y-0 start-0 flex w-10 items-center justify-center" aria-hidden="true">{glyphOf(d.kind, d.value.trim())}</span>
                        <input
                          id={`funnel-editor-step-${d.id}`}
                          value={d.name}
                          onChange={(ev) => update(d.id, { name: ev.target.value })}
                          placeholder={defaultName(d, events ?? []) || 'Name this step'}
                          maxLength={100}
                          className={cn(FIELD, 'pl-10')}
                        />
                      </div>
                    </div>
                    <button type="button" aria-label={`Move step ${i + 1} up`} disabled={i === 0} onClick={() => move(d.id, -1)} className={ICON_BTN}>
                      <CaretUp className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button type="button" aria-label={`Move step ${i + 1} down`} disabled={i === drafts.length - 1} onClick={() => move(d.id, 1)} className={ICON_BTN}>
                      <CaretDown className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button type="button" aria-label={`Remove step ${i + 1}`} disabled={drafts.length <= 2} onClick={() => remove(d.id)} className={cn(ICON_BTN, 'hover:text-red-400')}>
                      <Trash className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <div className="min-w-0" data-editor-type={i}>
                      <span className={LABEL}>Type</span>
                      {/* The typed value survives a change of type: a mis-press must not throw work away. */}
                      <Select variant="input" fullWidth value={d.kind} onChange={(v) => update(d.id, { kind: v as Kind, match: v === 'page' ? d.match : 'exact' })} options={KIND_OPTIONS} />
                    </div>
                    <div className="min-w-0" data-editor-operator={i}>
                      <span className={LABEL}>Operator</span>
                      <Select variant="input" fullWidth disabled={ops.length === 1} value={d.kind === 'page' ? d.match : 'exact'} onChange={(v) => update(d.id, { match: v as Match })} options={ops} />
                    </div>
                    <div className="min-w-0" data-editor-value={i}>
                      <label htmlFor={`funnel-editor-value-${d.id}`} className={LABEL}>Value</label>
                      <SuggestInput
                        id={`funnel-editor-value-${d.id}`}
                        value={d.value}
                        onChange={(v) => update(d.id, { value: v })}
                        placeholder={placeholderOf(d)}
                        ariaLabel={`Step ${i + 1} value`}
                        invalid={!!said}
                        items={d.kind === 'page' ? pages : d.kind === 'event' ? events : links}
                        failed={d.kind === 'page' ? failed.pages : d.kind === 'event' ? failed.events : failed.links}
                        glyph={(v) => glyphOf(d.kind, v)}
                        leading={glyphOf(d.kind, d.value.trim())}
                        registerRef={register(`step-${d.id}`)}
                        onPanelOpenChange={onPanelOpenChange}
                        emptyText="No matches. You can type any value."
                        failedText="Couldn't load suggestions. You can still type any value."
                      />
                    </div>
                  </div>
                  {said && <p className="text-xs text-red-400" data-editor-problem={i}>{said}</p>}
                  {d.kind === 'outbound' && !outboundOn && (
                    <p className="text-xs text-neutral-400" data-editor-outbound-off={i}>Outbound links are off for this site, so this step counts nobody yet. Turn them on in Settings → General.</p>
                  )}

                  {d.kind === 'event' && (
                    <>
                      {d.filters.map((f, j) => {
                        const setF = (patch: Partial<StepPropertyFilter>) => update(d.id, { filters: d.filters.map((x, k) => (k === j ? { ...x, ...patch } : x)) })
                        return (
                          <div key={j} className="grid grid-cols-1 gap-2 sm:grid-cols-3" data-editor-filter={j}>
                            <div className="min-w-0">
                              <label htmlFor={`funnel-editor-fkey-${d.id}-${j}`} className={LABEL}>Property</label>
                              <div className="relative">
                                <span className="pointer-events-none absolute inset-y-0 start-0 flex w-10 items-center justify-center" aria-hidden="true"><Tag className={glyphCls} /></span>
                                <input id={`funnel-editor-fkey-${d.id}-${j}`} value={f.key} onChange={(ev) => setF({ key: ev.target.value })} placeholder="plan" className={cn(FIELD, 'pl-10')} />
                              </div>
                            </div>
                            <div className="min-w-0">
                              <span className={LABEL}>Operator</span>
                              <Select variant="input" fullWidth value={f.operator} onChange={(v) => setF({ operator: v as StepPropertyFilter['operator'] })} options={FILTER_OP_OPTIONS} />
                            </div>
                            <div className="min-w-0">
                              <label htmlFor={`funnel-editor-fval-${d.id}-${j}`} className={LABEL}>Value</label>
                              {/* The remove button sits inside the value field, so a filter's fields line up under the step's. */}
                              <div className="relative">
                                <input id={`funnel-editor-fval-${d.id}-${j}`} value={f.value} onChange={(ev) => setF({ value: ev.target.value })} placeholder="pro" className={cn(FIELD, 'pe-10')} />
                                <button
                                  type="button"
                                  aria-label={`Remove filter ${j + 1} from step ${i + 1}`}
                                  onClick={() => update(d.id, { filters: d.filters.filter((_, k) => k !== j) })}
                                  className="absolute inset-y-0 end-0 flex w-10 items-center justify-center text-neutral-500 transition-colors duration-fast ease-apple hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
                                >
                                  <X className="h-4 w-4" aria-hidden="true" />
                                </button>
                              </div>
                            </div>
                          </div>
                        )
                      })}
                      {d.filters.length < MAX_FILTERS && (
                        <div className="flex justify-center">
                          <button
                            type="button"
                            onClick={() => update(d.id, { filters: [...d.filters, { key: '', operator: 'is', value: '' }] })}
                            className="inline-flex h-8 items-center gap-1.5 px-2 text-sm text-neutral-400 transition-colors duration-fast ease-apple hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
                            data-editor-add-filter={i}
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />Add filter
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )
            })}
          </div>

          <div className="flex justify-center">
            <button
              type="button"
              disabled={drafts.length >= MAX_STEPS}
              onClick={add}
              className="inline-flex h-9 items-center gap-1.5 px-3 text-sm font-medium text-neutral-300 transition-colors duration-fast ease-apple hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange disabled:text-neutral-600"
              data-editor-add-step=""
            >
              {drafts.length >= MAX_STEPS ? `A funnel has at most ${MAX_STEPS} steps` : <><Plus className="h-4 w-4" aria-hidden="true" />Add step</>}
            </button>
          </div>

          {counts && <div className="flex items-start gap-2"><ChartBar className="mt-0.5 h-4 w-4 shrink-0 text-neutral-500" aria-hidden="true" />{counts}</div>}
        </div>

        <div className={`flex shrink-0 items-center gap-2 border-t px-6 py-3 ${LINE}`}>
          {!creating && onDelete && (
            <Button variant="ghost" size="sm" className="gap-1.5 text-red-400 hover:text-red-300 [&_svg]:size-3.5" onClick={() => { onClose(); onDelete() }} disabled={saving}>
              <Trash aria-hidden="true" />Delete funnel
            </Button>
          )}
          <span className="ms-auto" />
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant="default" onClick={submit} disabled={saving}>
            {saving ? <Spinner className="h-4 w-4" /> : creating ? <Plus className="h-4 w-4" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />}
            {creating ? 'Create funnel' : 'Save changes'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
