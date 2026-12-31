'use client'

// The visits a funnel counts (R177, 03-12-2026; plan Pulse/docs/plans/24-11-2026-funnels-overhaul-plan.md, "Ask 45"):
// every visit, or only the visits that meet every condition saved with the funnel (a field, an operator, a value),
// such as the visits from Google Ads (UTM source is google, UTM medium is cpc). The conditions are stored on the funnel
// in the dashboard filter's own shape (Funnel.visits) and the server applies them to every count of that funnel, on top
// of the page's filters, as a whole-visit filter of their own. A saved filter of the site fills them in with one press.
// Drawn here: the editor's Visits card, the tag beside a funnel's name, and the head of an opened funnel's steps.

import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Asterisk, BookmarkSimple, Equals, FunnelSimple, MagnifyingGlass, NotEquals, Plus, Prohibit, Users, X } from '@phosphor-icons/react'
import Select from '@/components/ui/select'
import { SuggestInput } from '@/components/funnels/FunnelModal'
import { DimensionIcon, valueIcon } from '@/components/dashboard/filter/search/SearchFilter'
import { OPERATOR_LABELS, type DimensionFilter } from '@/lib/filters'
import { useSavedFilters, type SavedSet } from '@/lib/swr/savedFilters'
import { useFilterSuggestions } from '@/lib/hooks/useFilterSuggestions'
import { getDateRange } from '@/lib/utils/dateRanges'
import { cn } from '@/lib/utils'
import type { Funnel } from '@/lib/api/funnels'
import { ownWords } from '@/lib/own-words'

/**
 * The fields a visit can be picked by: what every event of a visit carries, so one whole-visit condition keeps the
 * visits it names (the server's own list, pulse-backend funnelVisitDimensions). Named as the Funnels page's breakdown
 * names them (FunnelStepStrip). A page or an event is a step's business.
 */
export const VISIT_FIELDS: { value: string; label: string }[] = [
  { value: 'utm_source', label: 'UTM source' },
  { value: 'utm_medium', label: 'UTM medium' },
  { value: 'utm_campaign', label: 'UTM campaign' },
  { value: 'utm_term', label: 'UTM term' },
  { value: 'utm_content', label: 'UTM content' },
  { value: 'referrer', label: 'Referrer' },
  { value: 'channel', label: 'Channel' },
  { value: 'country', label: 'Country' },
  { value: 'region', label: 'Region' },
  { value: 'city', label: 'City' },
  { value: 'device', label: 'Device' },
  { value: 'browser', label: 'Browser' },
  { value: 'os', label: 'OS' },
  { value: 'language', label: 'Language' },
  { value: 'timezone', label: 'Timezone' },
  { value: 'screen_resolution', label: 'Screen size' },
]
const FIELD_KEYS = new Set(VISIT_FIELDS.map((f) => f.value))
export const MAX_CONDITIONS = 10
const fieldName = (d: string) => VISIT_FIELDS.find((f) => f.value === d)?.label ?? d
const OPS = (['is', 'is_not', 'contains', 'not_contains'] as const).map((value) => ({ value, label: OPERATOR_LABELS[value] }))

const ICON = 'h-4 w-4 shrink-0'
/** An operator's mark (R177): is, is not, contains, does not contain, matches the pattern. */
export const OP_ICONS: Record<string, ReactNode> = {
  is: <Equals className={ICON} />,
  exact: <Equals className={ICON} />,
  is_not: <NotEquals className={ICON} />,
  contains: <MagnifyingGlass className={ICON} />,
  not_contains: <Prohibit className={ICON} />,
  regex: <Asterisk className={ICON} />,
}
/** The options with their marks (R177: every list of the funnel editor carries icons). */
export const iconed = <T extends { value: string; label: string }>(options: T[], mark: (value: string) => ReactNode) =>
  options.map((o) => ({ ...o, icon: mark(o.value) }))

/** The funnel's conditions, or null when it counts every visit. */
export function visitsOf(f: Pick<Funnel, 'visits'> | undefined | null): DimensionFilter[] | null {
  const v = f?.visits
  return v && v.length ? v : null
}

/** The conditions as the funnel is sent: each value trimmed, a condition without one left out; [] for every visit. */
export function cleanVisits(v: DimensionFilter[] | null): DimensionFilter[] {
  return (v ?? []).map((f) => ({ ...f, values: f.values.map((x) => x.trim()).filter(Boolean) })).filter((f) => f.values.length > 0)
}

/** "UTM source is google and UTM medium is cpc". */
export function describe(filters: DimensionFilter[]): string {
  const one = (f: DimensionFilter) => `${fieldName(f.dimension)} ${OPERATOR_LABELS[f.operator] ?? f.operator} ${f.values.join(' or ')}`
  if (filters.length <= 1) return filters.map(one).join('')
  return `${filters.slice(0, -1).map(one).join(', ')} and ${one(filters[filters.length - 1])}`
}

/** The same words as they are drawn: the customer's values left as they are on a translated page (lib/own-words). */
function Described({ filters }: { filters: DimensionFilter[] }) {
  return filters.map((f, i) => (
    <Fragment key={i}>
      {i === 0 ? '' : i === filters.length - 1 ? ' and ' : ', '}
      {fieldName(f.dimension)} {OPERATOR_LABELS[f.operator] ?? f.operator} <span translate={ownWords(f.dimension, f.values[0])}>{f.values.join(' or ')}</span>
    </Fragment>
  ))
}

/**
 * The saved filters a funnel can take as they are: every condition on a visit field, all of them to be met, one value
 * each. Another saved filter (a page, an event, any-of, several values) would lose part of itself in the rows.
 */
export function fitsAFunnel(s: SavedSet): boolean {
  return s.mode !== 'any' && s.filters.length <= MAX_CONDITIONS && s.filters.every((f) => FIELD_KEYS.has(f.dimension) && f.values.length === 1 && f.operator in OPERATOR_LABELS)
}

const LINE = 'border-white/[0.08]'
const LABEL = 'mb-1 block text-xs font-medium text-neutral-400'
const CHIP = 'inline-flex h-8 max-w-full items-center gap-1.5 rounded-none border border-white/[0.08] px-3 text-sm text-neutral-300 transition-colors duration-fast ease-apple hover:border-white/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange'
const ADD = 'inline-flex h-8 items-center gap-1.5 px-2 text-sm text-neutral-400 transition-colors duration-fast ease-apple hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange'

type Values = Record<string, { value: string; label?: string; count: number }[] | 'failed'>

/** The values a field takes on the site over the last 30 days, the most visits first (the filter box's own reads). */
function useFieldValues(siteId: string) {
  const range = useMemo(() => getDateRange(30), [])
  const fetchValues = useFilterSuggestions(siteId, range)
  const [cache, setCache] = useState<Values>({})
  const ask = (dim: string) => {
    if (cache[dim]) return
    setCache((c) => ({ ...c, [dim]: [] }))
    fetchValues(dim)
      .then((rows) => setCache((c) => ({ ...c, [dim]: rows.map((r) => ({ value: r.value, label: r.label && r.label !== r.value ? r.label : undefined, count: r.count ?? 0 })) })))
      .catch(() => setCache((c) => ({ ...c, [dim]: 'failed' })))
  }
  return { cache, ask }
}

/** One condition: its field, its operator and its value, with the x that removes it. */
function ConditionRow({ f, index, onChange, onRemove, onPanelOpenChange, values }: {
  f: DimensionFilter; index: number; onChange: (f: DimensionFilter) => void; onRemove?: () => void
  onPanelOpenChange: (open: boolean) => void; values: ReturnType<typeof useFieldValues>
}) {
  const items = values.cache[f.dimension]
  const value = f.values[0] ?? ''
  // The field's values are read once, after the row is drawn (never while drawing: that would change the card).
  useEffect(() => { if (values.cache[f.dimension] === undefined) values.ask(f.dimension) })
  const id = `funnel-editor-visit-${index}`
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" data-editor-visit-condition={index}>
      <div className="min-w-0">
        <span className={LABEL}>Field</span>
        <Select variant="input" fullWidth value={f.dimension} onChange={(v) => onChange({ ...f, dimension: v, values: [''] })} options={iconed(VISIT_FIELDS, (d) => <DimensionIcon dimension={d} className={ICON} />)} />
      </div>
      <div className="min-w-0">
        <span className={LABEL}>Operator</span>
        <Select variant="input" fullWidth value={f.operator} onChange={(v) => onChange({ ...f, operator: v as DimensionFilter['operator'] })} options={iconed(OPS, (o) => OP_ICONS[o])} />
      </div>
      <div className="min-w-0">
        <label htmlFor={id} className={LABEL}>Value</label>
        <div className="relative">
          <SuggestInput
            id={id}
            value={value}
            onChange={(v) => onChange({ ...f, values: [v] })}
            placeholder={f.dimension.startsWith('utm_') ? 'google' : f.dimension === 'country' ? 'BE' : ''}
            ariaLabel={`${fieldName(f.dimension)} value`}
            items={items === 'failed' ? [] : items ?? null}
            failed={items === 'failed'}
            glyph={(v) => <span className="flex h-4 w-4 shrink-0 items-center justify-center [&>img]:h-4 [&>img]:w-4 [&>svg]:h-4 [&>svg]:w-4">{valueIcon(f.dimension, v)}</span>}
            leading={value.trim() ? valueIcon(f.dimension, value.trim()) : <DimensionIcon dimension={f.dimension} className={ICON} />}
            onPanelOpenChange={onPanelOpenChange}
            emptyText="No matches. You can type any value."
            failedText="Couldn't load suggestions. You can still type any value."
          />
          {onRemove && (
            <button type="button" aria-label={`Remove condition ${index + 1}`} onClick={onRemove} className="absolute inset-y-0 end-0 z-10 flex w-10 items-center justify-center text-neutral-500 transition-colors duration-fast ease-apple hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange">
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

const blankCondition = (): DimensionFilter => ({ dimension: 'utm_source', operator: 'is', values: [''] })

/** The editor's Visits card: All visits, or the conditions a visit must meet; a fitting saved filter fills them in. */
export function VisitsCard({ siteId, value, onChange, onPanelOpenChange, error }: {
  siteId: string; value: DimensionFilter[] | null; onChange: (v: DimensionFilter[] | null) => void
  onPanelOpenChange: (open: boolean) => void; error?: string
}) {
  const values = useFieldValues(siteId)
  const saved = useSavedFilters()
  const fitting = saved.sets.filter(fitsAFunnel)
  const some = value !== null
  const empty = !value || value.every((f) => !(f.values[0] ?? '').trim())
  return (
    <div className={`space-y-3 border bg-white/[0.02] p-4 ${LINE}`} data-editor-visits="">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <div className="min-w-0">
          <span className={LABEL}>Visits</span>
          <Select
            variant="input"
            fullWidth
            value={some ? 'some' : 'all'}
            onChange={(v) => onChange(v === 'all' ? null : value ?? [blankCondition()])}
            options={iconed([{ value: 'all', label: 'All visits' }, { value: 'some', label: 'Only some visits' }], (v) => (v === 'all' ? <Users className={ICON} /> : <FunnelSimple className={ICON} />))}
          />
        </div>
        <p className="self-end pb-2.5 text-sm text-neutral-500 sm:col-span-2">{some ? 'The funnel counts only the visits that meet every condition.' : 'The funnel counts every visit.'}</p>
      </div>
      {some && empty && fitting.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" data-editor-visits-start="">
          <span className="text-sm text-neutral-400">Start from</span>
          {fitting.map((s) => (
            <button key={s.id} type="button" className={CHIP} onClick={() => onChange(s.filters.map((f) => ({ ...f, values: [...f.values] })))} data-editor-visits-saved={s.name}>
              <BookmarkSimple className="h-3.5 w-3.5 text-neutral-500" weight="bold" aria-hidden="true" />
              <span className="truncate">{s.name}</span>
            </button>
          ))}
        </div>
      )}
      {some && value!.map((f, j) => (
        <ConditionRow key={j} f={f} index={j} values={values} onPanelOpenChange={onPanelOpenChange}
          onChange={(n) => onChange(value!.map((x, k) => (k === j ? n : x)))}
          onRemove={value!.length > 1 ? () => onChange(value!.filter((_, k) => k !== j)) : undefined} />
      ))}
      {error && <p className="text-xs text-red-400" data-editor-visits-problem="">{error}</p>}
      {some && value!.length < MAX_CONDITIONS && (
        <div className="flex justify-center">
          <button type="button" className={ADD} onClick={() => onChange([...(value ?? []), blankCondition()])} data-editor-visits-add="">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />Add condition
          </button>
        </div>
      )}
    </div>
  )
}

/** The tag beside a funnel's name (the row, the dashboard block): its first condition, and how many more. */
export function VisitsTag({ funnel, className }: { funnel: Pick<Funnel, 'visits'>; className?: string }) {
  const v = visitsOf(funnel)
  if (!v) return null
  const text = v.length > 1 ? <>{fieldName(v[0].dimension)} <span translate={ownWords(v[0].dimension, v[0].values[0])}>{v[0].values[0]}</span> +{v.length - 1}</> : <Described filters={v} />
  return (
    <span className={cn('inline-flex h-5 shrink-0 items-center gap-1 border border-white/[0.08] px-1.5 text-[11px] text-neutral-400', className)} title={`Counts only visits where ${describe(v)}`} data-funnel-visits-tag="">
      <FunnelSimple className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span className="truncate">{text}</span>
    </span>
  )
}

/** The head of an opened funnel's steps: which visits it counts. */
export function VisitsLine({ funnel }: { funnel: Pick<Funnel, 'visits'> }) {
  const v = visitsOf(funnel)
  if (!v) return null
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-neutral-300" data-funnel-visits-line="">
      <FunnelSimple className="h-3.5 w-3.5 shrink-0 text-neutral-500" aria-hidden="true" />
      <span className="min-w-0">Only visits where <Described filters={v} /></span>
      <span className="text-neutral-600" aria-hidden="true">·</span>
    </span>
  )
}
