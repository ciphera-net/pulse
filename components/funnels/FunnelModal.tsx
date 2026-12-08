'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { DURATION_FAST, EASE_APPLE } from '@/lib/motion'
import { Button, Spinner, toast } from '@ciphera-net/facet'
import { CaretUp, CaretDown, CircleNotch, FileText, House, Lightning, Plus, Trash } from '@phosphor-icons/react'
import type { Funnel, FunnelStep, StepPropertyFilter, CreateFunnelRequest } from '@/lib/api/funnels'
import { previewFunnel, type FunnelStats } from '@/lib/api/funnels'
import { FunnelColumns } from '@/components/funnels/FunnelColumns'
import { getTopPages, getGoalStats } from '@/lib/api/stats'
import { getDateRange } from '@/lib/utils/dateRanges'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { SegmentedControl } from '@ciphera-net/facet'
import Select from '@/components/ui/select'
import { formatCompactNumber } from '@/lib/utils/format'
import { TermInfoTip } from '@/components/dashboard/MetricInfoTip'

// ---------------------------------------------------------------------------
// Create/Edit funnel on the real dialog primitive (focus trap, focus return,
// Esc, aria and the sanctioned shadow come free). Path and event inputs get
// data-aware suggestion panels fed once per open from the dashboard's own
// endpoints (free text always allowed), and validation is inline with
// focus-to-field. There is no conversion-window control: a conversion
// completes within one session (identity resets at the SITE's own midnight,
// site-local since 26-08-2026), so a window was a promise the data model
// could not keep. Duplicate steps are legal — the engine matches per-step
// booleans, so revisit funnels (/ → /pricing → /) work (31-08 overhaul).
// ---------------------------------------------------------------------------

type StepWithoutOrder = Omit<FunnelStep, 'order'>

// * One control spec for the whole modal: h-10, border-border, sharp, and the
// * same ring-2 brand-orange focus the Segmented and Select controls use.
const inputClass =
  'h-10 w-full rounded-none border border-border bg-transparent px-3 text-sm text-white placeholder:text-neutral-600 transition-colors ease-apple focus:outline-none focus:ring-2 focus:ring-brand-orange [--field-ink:rgb(var(--white))]'
const invalidClass = 'border-red-500/60'
const labelClass = 'mb-1.5 block text-sm font-medium text-neutral-300'

const MAX_STEPS = 8
const MAX_FILTERS = 10

/** A step whose label is still the auto "Step N" default (no custom rename). */
const isDefaultStepName = (n: string) => /^Step \d+$/.test(n.trim())

interface SuggestItem {
  value: string
  label?: string
  count: number
}

export interface FunnelPrefill {
  name?: string
  description?: string
  steps?: StepWithoutOrder[]
}

interface FunnelModalProps {
  isOpen: boolean
  onClose: () => void
  onSubmit: (data: CreateFunnelRequest) => Promise<void>
  initialData?: Funnel
  /** Create-mode seed (e.g. from a journeys lens) — ignored when editing. */
  prefill?: FunnelPrefill
  siteId: string
  /** The page's current range — the live preview measures over it. */
  dateRange?: { start: string; end: string }
  /** Sent instead of the dates when the SERVER resolves the view (All time). */
  apiPeriod?: string
}

// ─── Suggestion input ───────────────────────────────────────────────
// Also the beta editor's Value field (deck/FunnelEditor.tsx), which passes its own `id` and messages.

export function SuggestInput({
  value,
  onChange,
  placeholder,
  ariaLabel,
  id,
  emptyText = 'No matches — free text is fine.',
  failedText = 'Couldn’t load suggestions — you can still type freely.',
  invalid,
  items,
  failed,
  glyph,
  registerRef,
  onPanelOpenChange,
  leading,
}: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  ariaLabel: string
  /** An icon inside the field, before the text (the value's own mark). */
  leading?: React.ReactNode
  /** For a visible label's htmlFor. */
  id?: string
  /** What the panel says when nothing matches, and when the suggestions failed to load. */
  emptyText?: string
  failedText?: string
  invalid?: boolean
  /** null while the once-per-open fetch is in flight. */
  items: SuggestItem[] | null
  failed?: boolean
  glyph: (value: string) => React.ReactNode
  registerRef?: (el: HTMLInputElement | null) => void
  /** Lets the dialog keep Escape for the panel while one is open. */
  onPanelOpenChange?: (open: boolean) => void
}) {
  const [open, setOpen] = useState(false)
  const [highlight, setHighlight] = useState(0)
  const [showSpinner, setShowSpinner] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  // * Blur schedules a delayed close so row clicks land first; refocusing
  // * within that window must cancel it or the fresh panel closes itself.
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!open) return
    onPanelOpenChange?.(true)
    return () => onPanelOpenChange?.(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(
    () => () => {
      if (blurTimer.current) clearTimeout(blurTimer.current)
    },
    [],
  )

  // * 150ms rule — fast fetches never flash the spinner row
  useEffect(() => {
    if (!open || items !== null) {
      setShowSpinner(false)
      return
    }
    const t = setTimeout(() => setShowSpinner(true), 150)
    return () => clearTimeout(t)
  }, [open, items])

  const query = value.trim().toLowerCase()
  const filtered = (items ?? []).filter(
    (it) => !query || it.value.toLowerCase().includes(query) || it.label?.toLowerCase().includes(query),
  )

  useEffect(() => {
    setHighlight((h) => Math.min(Math.max(h, 0), Math.max(filtered.length - 1, 0)))
  }, [filtered.length])

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-index="${highlight}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [highlight])

  const pick = (v: string) => {
    onChange(v)
    setOpen(false)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlight((h) => Math.min(h + 1, filtered.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlight((h) => Math.max(h - 1, 0))
    } else if (e.key === 'Enter') {
      if (filtered[highlight]) {
        e.preventDefault()
        pick(filtered[highlight].value)
      }
    } else if (e.key === 'Escape') {
      // * Close the panel only — preventDefault keeps the dialog open
      e.preventDefault()
      setOpen(false)
    }
  }

  // w-full below sm so the value field claims its own line in the wrapped step
  // row. Inline (Segmented + matcher Select + this input) needs ~340px; a phone
  // leaves ~248px, which squeezed THIS field — the one you actually type in —
  // down to a ~4px sliver.
  return (
    <div className="relative w-full min-w-0 sm:w-auto sm:flex-1">
      {leading && (
        <span className="pointer-events-none absolute inset-y-0 start-0 z-10 flex w-10 items-center justify-center text-neutral-500 [&>img]:h-4 [&>img]:w-4 [&>span]:h-4 [&>span]:w-4 [&>svg]:h-4 [&>svg]:w-4" aria-hidden="true">{leading}</span>
      )}
      <input
        ref={registerRef}
        id={id}
        value={value}
        onChange={(e) => {
          onChange(e.target.value)
          setOpen(true)
          setHighlight(0)
        }}
        onFocus={() => {
          if (blurTimer.current) clearTimeout(blurTimer.current)
          setOpen(true)
        }}
        onBlur={() => {
          blurTimer.current = setTimeout(() => setOpen(false), 120)
        }}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className={`${inputClass} ${invalid ? invalidClass : ''}${leading ? ' pl-10' : ''}`}
      />
      {open && (
        <div
          ref={listRef}
          role="listbox"
          aria-label={`${ariaLabel} suggestions`}
          // No padding: a menu's rows reach its edges (the rule is written at the date picker's rows).
          data-menu-list=""
          // SOLID, on purpose, where every other pop-up is glass: this list opens INSIDE the dialog, which is glass,
          // and it hangs out of the dialog's box. A blur inside an element that has a backdrop filter of its own
          // reaches that element's box and no further: the part of a see-through list below the dialog would show
          // the page sharp through its fill (measured in Chrome, lib/ui/__tests__/popups-are-glass.test.ts).
          className="absolute left-0 right-0 top-full z-20 mt-1 max-h-56 overflow-y-auto rounded-none border border-border bg-popover shadow-lg"
        >
          {showSpinner ? (
            <div className="flex items-center justify-center py-4">
              <CircleNotch className="h-4 w-4 animate-spin text-neutral-500" />
            </div>
          ) : failed ? (
            <p className="px-3 py-2 text-xs text-neutral-500">{failedText}</p>
          ) : filtered.length > 0 ? (
            filtered.slice(0, 50).map((it, i) => (
              <button
                key={it.value}
                type="button"
                role="option"
                aria-selected={i === highlight}
                data-index={i}
                onMouseEnter={() => setHighlight(i)}
                onMouseDown={(e) => {
                  e.preventDefault() // keep input focus
                  pick(it.value)
                }}
                className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors duration-fast ease-apple ${
                  i === highlight ? 'bg-neutral-800 text-white' : 'text-neutral-300'
                }`}
              >
                <span className="shrink-0">{glyph(it.value)}</span>
                <span className="min-w-0 flex-1 truncate" title={it.value}>
                  {it.label ?? it.value}
                </span>
                <span className="shrink-0 text-xs tabular-nums text-neutral-500">
                  {formatCompactNumber(it.count)}
                </span>
              </button>
            ))
          ) : items !== null ? (
            <p className="px-3 py-2 text-xs text-neutral-500">{emptyText}</p>
          ) : null}
        </div>
      )}
    </div>
  )
}

/** A step as the validation checked it: its value, and its property filters' keys and values, without the spaces
 *  around them (a pasted " /pricing" would otherwise be saved as typed and never match). The server trims too. */
export function trimmedStep<T extends { value: string; property_filters?: { key: string; value: string }[] }>(step: T): T {
  return {
    ...step,
    value: step.value.trim(),
    ...(step.property_filters ? { property_filters: step.property_filters.map((f) => ({ ...f, key: f.key.trim(), value: f.value.trim() })) } : {}),
  }
}

// ─── Modal ──────────────────────────────────────────────────────────

export default function FunnelModal({ isOpen, onClose, onSubmit, initialData, prefill, siteId, dateRange, apiPeriod }: FunnelModalProps) {
  const [name, setName] = useState(initialData?.name ?? prefill?.name ?? '')
  const [description, setDescription] = useState(initialData?.description ?? prefill?.description ?? '')
  const [steps, setSteps] = useState<StepWithoutOrder[]>(
    initialData?.steps.map(({ order: _order, ...rest }) => rest) ??
      prefill?.steps ?? [
        { name: 'Step 1', value: '/', type: 'exact' },
        { name: 'Step 2', value: '', type: 'exact' },
      ],
  )
  const [saving, setSaving] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})

  const initialStepCount = initialData?.steps.length ?? prefill?.steps?.length ?? 2

  // ── Live preview: what this definition would have measured ─────────
  // Debounced POST /funnels/preview over the page's current range — the same
  // engine the page uses, run before the funnel exists. Invalid steps 400
  // server-side and land in the quiet 'error' state; the inline field errors
  // carry the explanation.
  const [preview, setPreview] = useState<FunnelStats | null>(null)
  const [previewState, setPreviewState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')

  useEffect(() => {
    if (!isOpen || !dateRange) return
    const usable = steps.filter((st) => st.value.trim() !== '')
    if (usable.length === 0) {
      setPreview(null)
      setPreviewState('idle')
      return
    }
    for (const st of usable) {
      if ((st.category || 'page') === 'page' && st.type === 'regex') {
        try {
          new RegExp(st.value)
        } catch {
          setPreview(null)
          setPreviewState('idle')
          return
        }
      }
    }
    let cancelled = false
    setPreviewState((prev) => (prev === 'ready' ? 'ready' : 'loading'))
    const t = setTimeout(async () => {
      try {
        const stats = await previewFunnel(
          siteId,
          usable.map((st) => ({ ...trimmedStep(st), name: isDefaultStepName(st.name) ? st.value.trim() || st.name : st.name })),
          dateRange.start,
          dateRange.end,
          apiPeriod,
        )
        if (!cancelled) {
          setPreview(stats)
          setPreviewState('ready')
        }
      } catch {
        if (!cancelled) {
          setPreview(null)
          setPreviewState('error')
        }
      }
    }, 600)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [isOpen, dateRange, apiPeriod, steps, siteId])
  const stepIdCounter = useRef(initialStepCount)
  const [stepIds, setStepIds] = useState<number[]>(() =>
    Array.from({ length: initialStepCount }, (_, i) => i),
  )
  // * Radix's escape listener runs on document capture — this counter lets an
  // * open suggestion panel claim Escape before the dialog dismisses.
  const openPanels = useRef(0)
  const onPanelOpenChange = useCallback((open: boolean) => {
    openPanels.current += open ? 1 : -1
  }, [])
  const fieldRefs = useRef(new Map<string, HTMLInputElement>())
  const registerField = (key: string) => (el: HTMLInputElement | null) => {
    if (el) fieldRefs.current.set(key, el)
    else fieldRefs.current.delete(key)
  }

  // * Suggestions fetched once per open — top pages + event names, 30d window
  const [pageItems, setPageItems] = useState<SuggestItem[] | null>(null)
  const [goalItems, setGoalItems] = useState<SuggestItem[] | null>(null)
  const [pagesFailed, setPagesFailed] = useState(false)
  const [goalsFailed, setGoalsFailed] = useState(false)

  useEffect(() => {
    if (!isOpen || !siteId) return
    let alive = true
    const range = getDateRange(30)
    getTopPages(siteId, range.start, range.end, 50)
      .then((pages) => {
        if (alive) setPageItems(pages.map((p) => ({ value: p.path, count: p.pageviews })))
      })
      .catch(() => {
        if (alive) {
          setPagesFailed(true)
          setPageItems([])
        }
      })
    getGoalStats(siteId, range.start, range.end, 50)
      .then((goals) => {
        if (alive)
          setGoalItems(
            goals.map((g) => ({
              value: g.event_name,
              label: g.display_name ?? g.event_name,
              count: g.count,
            })),
          )
      })
      .catch(() => {
        if (alive) {
          setGoalsFailed(true)
          setGoalItems([])
        }
      })
    return () => {
      alive = false
    }
  }, [isOpen, siteId])

  const clearError = (key: string) =>
    setErrors((prev) => {
      if (!(key in prev)) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })

  // ── Step operations ────────────────────────────────────────────────
  const addStep = () => {
    if (steps.length >= MAX_STEPS) return
    stepIdCounter.current += 1
    setStepIds((p) => [...p, stepIdCounter.current])
    setSteps((p) => [...p, { name: `Step ${p.length + 1}`, value: '', type: 'exact' }])
  }
  const removeStep = (i: number) => {
    if (steps.length <= 1) return
    setStepIds((p) => p.filter((_, j) => j !== i))
    setSteps((p) => p.filter((_, j) => j !== i))
  }
  const updateStep = (i: number, patch: Partial<StepWithoutOrder>) => {
    setSteps((p) => {
      const n = [...p]
      const s = { ...n[i], ...patch }
      n[i] = s
      return n
    })
    clearError(`step-${i}`)
  }
  const setCategory = (i: number, category: 'page' | 'event') => {
    setSteps((p) => {
      const n = [...p]
      // * The typed value SURVIVES the toggle — wiping it threw away work on a
      // * mis-click with no undo. Property filters only exist for event steps,
      // * so those still clear on the way to 'page'.
      const s = { ...n[i], category }
      if (category === 'page') s.property_filters = undefined
      else s.type = 'exact'
      n[i] = s
      return n
    })
    clearError(`step-${i}`)
  }
  const moveStep = (i: number, d: -1 | 1) => {
    const t = i + d
    if (t < 0 || t >= steps.length) return
    setSteps((p) => {
      const n = [...p]
      ;[n[i], n[t]] = [n[t], n[i]]
      return n
    })
    setStepIds((p) => {
      const n = [...p]
      ;[n[i], n[t]] = [n[t], n[i]]
      return n
    })
  }
  const addFilter = (si: number) => {
    setSteps((p) => {
      const n = [...p]
      const s = { ...n[si] }
      const f = [...(s.property_filters || [])]
      if (f.length >= MAX_FILTERS) return p
      f.push({ key: '', operator: 'is', value: '' })
      s.property_filters = f
      n[si] = s
      return n
    })
  }
  const updateFilter = (si: number, fi: number, field: keyof StepPropertyFilter, val: string) => {
    setSteps((p) => {
      const n = [...p]
      const s = { ...n[si] }
      const f = [...(s.property_filters || [])]
      f[fi] = { ...f[fi], [field]: val }
      s.property_filters = f
      n[si] = s
      return n
    })
    clearError(`step-${si}`)
  }
  const removeFilter = (si: number, fi: number) => {
    setSteps((p) => {
      const n = [...p]
      const s = { ...n[si] }
      const f = [...(s.property_filters || [])].filter((_, j) => j !== fi)
      s.property_filters = f.length > 0 ? f : undefined
      n[si] = s
      return n
    })
  }

  // ── Validation: inline field errors, focus the first failure ──────
  // * No duplicate-step rule any more: the engine matches per-step booleans
  // * (31-08 overhaul), so a revisit funnel like / → /pricing → / completes
  // * its later duplicate step on a strictly-later matching event.
  const validate = useCallback((): boolean => {
    const next: Record<string, string> = {}
    if (!name.trim()) next['name'] = 'Give the funnel a name.'
    if (steps.length < 2) {
      // * A one-step "funnel" is a counter, not a funnel — the server rejects
      // * it too. (Goals are the single-event device.)
      next['step-0'] = 'A funnel needs at least two steps.'
    }
    steps.forEach((step, i) => {
      if (next[`step-${i}`]) return
      const cat = step.category || 'page'
      if (!step.value.trim()) {
        next[`step-${i}`] = cat === 'event' ? 'Enter an event name.' : 'Enter a path.'
        return
      }
      if (cat === 'page' && step.type === 'exact' && !step.value.trim().startsWith('/')) {
        // * Exact page steps match the stored path verbatim, and stored paths
        // * always start with '/' — anything else silently matches nothing.
        next[`step-${i}`] = 'A path starts with / — e.g. /pricing.'
        return
      }
      if (cat === 'page' && step.type === 'regex') {
        try {
          new RegExp(step.value)
        } catch {
          next[`step-${i}`] = 'This regex doesn’t compile.'
          return
        }
      }
      if (cat === 'event' && step.property_filters?.some((f) => !f.key.trim())) {
        next[`step-${i}`] = 'Every property filter needs a key.'
      }
    })
    setErrors(next)
    const first = ['name', ...steps.map((_, i) => `step-${i}`)].find((k) => k in next)
    if (first) fieldRefs.current.get(first)?.focus()
    return Object.keys(next).length === 0
  }, [name, steps])

  const handleSubmit = async () => {
    if (!validate()) return
    setSaving(true)
    try {
      await onSubmit({
        name,
        description,
        // * A step is defined by its target — the label defaults to the value.
        // * Custom names from older funnels (non "Step N") are preserved on edit.
        steps: steps.map((s, i) => ({
          ...trimmedStep(s),
          order: i,
          name: isDefaultStepName(s.name) ? s.value.trim() || s.name : s.name,
        })),
      })
      onClose()
    } catch {
      toast.error('Failed to save funnel')
    } finally {
      setSaving(false)
    }
  }

  const pathGlyph = (v: string) => {
    const cls = 'h-4 w-4 shrink-0 text-neutral-500'
    return v === '/' ? <House className={cls} /> : <FileText className={cls} />
  }
  const eventGlyph = () => <Lightning className="h-4 w-4 shrink-0 text-neutral-500" />

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent
        className="flex max-h-[85vh] w-full flex-col gap-0 p-0 sm:max-w-2xl"
        onEscapeKeyDown={(e) => {
          if (openPanels.current > 0) e.preventDefault()
        }}
      >
        {/* Header */}
        <div className="shrink-0 border-b border-border px-6 py-4">
          <DialogTitle className="text-lg font-semibold text-white">
            {initialData ? 'Edit funnel' : 'Create funnel'}
          </DialogTitle>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <div className="space-y-5">
            <div>
              <label htmlFor="funnel-name" className={labelClass}>Name</label>
              <input
                id="funnel-name"
                ref={registerField('name')}
                value={name}
                onChange={(e) => {
                  setName(e.target.value)
                  clearError('name')
                }}
                placeholder="e.g. Signup flow"
                maxLength={100}
                className={`${inputClass} ${errors['name'] ? invalidClass : ''}`}
              />
              {errors['name'] && <p className="mt-1 text-xs text-red-400">{errors['name']}</p>}
            </div>

            <div>
              <label htmlFor="funnel-description" className={labelClass}>
                Description <span className="font-normal text-neutral-600">optional</span>
              </label>
              <input
                id="funnel-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Tracks users from landing page to signup"
                className={inputClass}
              />
            </div>

            <div>
              {/* ONE glyph. Two ⓘ side by side on a single label are
                  indistinguishable to the reader — they read as a rendering
                  bug, not as two facts. funnel_first_match_wins belongs on the
                  surface where a duplicate step actually bites (the editor
                  already refuses to save one, with its own error), not stacked
                  on the label that explains what a step is. */}
              <label className="mb-1.5 flex h-5 items-center gap-1 text-sm font-medium text-neutral-300">
                Steps
                <TermInfoTip term="funnel_step_definition" />
              </label>
              <div className="space-y-1.5">
                <AnimatePresence initial={false}>
                  {steps.map((step, i) => {
                    const cat = step.category || 'page'
                    const stepError = errors[`step-${i}`]
                    const filters = step.property_filters ?? []
                    return (
                      <motion.div
                        key={stepIds[i]}
                        // 🔴 Clip ONLY while the height animates. A permanent
                        // `overflow-hidden` here clipped the SuggestInput
                        // listbox — absolutely positioned inside this wrapper —
                        // to the step's box: one row visible, the rest behind
                        // the next step (pulse#758). A z-index cannot undo a
                        // clip. Non-animatable values apply at the START of an
                        // animation (so exit clips before the collapse begins),
                        // `transitionEnd` at its END; a step present at open
                        // (AnimatePresence initial={false}) resolves straight to
                        // the animate target, transitionEnd included.
                        initial={{ height: 0, opacity: 0, overflow: 'hidden' }}
                        animate={{ height: 'auto', opacity: 1, transitionEnd: { overflow: 'visible' } }}
                        exit={{ height: 0, opacity: 0, overflow: 'hidden' }}
                        transition={{ duration: DURATION_FAST, ease: EASE_APPLE }}
                      >
                        <div className="flex items-start gap-2.5 rounded-none border border-border bg-neutral-900/30 p-2 pl-2.5">
                          {/* Number chip — aligned to the control row */}
                          <span className="mt-2.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-none bg-neutral-800 text-[11px] font-medium tabular-nums text-neutral-400">
                            {i + 1}
                          </span>

                          {/* Type + matcher + value on one line; filters below */}
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <SegmentedControl
                                aria-label={`Step ${i + 1} type`}
                                value={cat}
                                onChange={(v) => setCategory(i, v as 'page' | 'event')}
                                options={[
                                  { value: 'page', label: 'Page' },
                                  { value: 'event', label: 'Event' },
                                ]}
                              />
                              {cat === 'page' && (
                                <Select
                                  variant="input"
                                  className="w-32 shrink-0"
                                  value={step.type}
                                  onChange={(v) => updateStep(i, { type: v })}
                                  options={[
                                    { value: 'exact', label: 'Exact' },
                                    { value: 'contains', label: 'Contains' },
                                    { value: 'regex', label: 'Regex' },
                                  ]}
                                />
                              )}
                              {cat === 'page' ? (
                                <SuggestInput
                                  value={step.value}
                                  onChange={(v) => updateStep(i, { value: v })}
                                  placeholder={step.type === 'exact' ? '/pricing' : 'pricing'}
                                  ariaLabel={`Step ${i + 1} path`}
                                  invalid={!!stepError}
                                  items={pageItems}
                                  failed={pagesFailed}
                                  glyph={pathGlyph}
                                  registerRef={registerField(`step-${i}`)}
                                  onPanelOpenChange={onPanelOpenChange}
                                />
                              ) : (
                                <SuggestInput
                                  value={step.value}
                                  onChange={(v) => updateStep(i, { value: v })}
                                  placeholder="e.g. signup, purchase"
                                  ariaLabel={`Step ${i + 1} event`}
                                  invalid={!!stepError}
                                  items={goalItems}
                                  failed={goalsFailed}
                                  glyph={eventGlyph}
                                  registerRef={registerField(`step-${i}`)}
                                  onPanelOpenChange={onPanelOpenChange}
                                />
                              )}
                            </div>

                            {cat === 'event' && filters.length > 0 && (
                              <div className="space-y-1.5">
                                {filters.map((f, fi) => (
                                  <div key={fi} className="flex flex-wrap items-center gap-1.5">
                                    <input
                                      value={f.key}
                                      onChange={(e) => updateFilter(i, fi, 'key', e.target.value)}
                                      placeholder="property"
                                      aria-label={`Step ${i + 1} filter ${fi + 1} key`}
                                      className={`${inputClass} w-full sm:w-auto sm:flex-1`}
                                    />
                                    <Select
                                      variant="input"
                                      className="w-40 shrink-0"
                                      value={f.operator}
                                      onChange={(v) => updateFilter(i, fi, 'operator', v)}
                                      options={[
                                        { value: 'is', label: 'is' },
                                        { value: 'is_not', label: 'is not' },
                                        { value: 'contains', label: 'contains' },
                                        { value: 'not_contains', label: 'does not contain' },
                                      ]}
                                    />
                                    <input
                                      value={f.value}
                                      onChange={(e) => updateFilter(i, fi, 'value', e.target.value)}
                                      placeholder="value"
                                      aria-label={`Step ${i + 1} filter ${fi + 1} value`}
                                      className={`${inputClass} min-w-0 flex-1`}
                                    />
                                    <button
                                      type="button"
                                      aria-label="Remove property filter"
                                      onClick={() => removeFilter(i, fi)}
                                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-none text-neutral-500 transition-colors duration-fast ease-apple hover:text-red-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
                                    >
                                      <Trash className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}
                            {cat === 'event' && filters.length < MAX_FILTERS && (
                              <button
                                type="button"
                                onClick={() => addFilter(i)}
                                className="inline-flex items-center gap-1 text-xs text-neutral-500 transition-colors duration-fast ease-apple hover:text-neutral-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
                              >
                                <Plus className="h-3 w-3" /> Filter by property
                              </button>
                            )}
                            {stepError && <p className="text-xs text-red-400">{stepError}</p>}
                          </div>

                          {/* Reorder + delete — aligned to the control row */}
                          <div className="mt-1 flex shrink-0 items-center gap-0.5">
                            <div className="flex flex-col">
                              <button
                                type="button"
                                aria-label={`Move step ${i + 1} up`}
                                onClick={() => moveStep(i, -1)}
                                disabled={i === 0}
                                className="flex h-6 w-9 md:h-4 md:w-6 items-center justify-center rounded-none text-neutral-500 transition-colors duration-fast ease-apple hover:text-neutral-200 disabled:opacity-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
                              >
                                <CaretUp className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Move step ${i + 1} down`}
                                onClick={() => moveStep(i, 1)}
                                disabled={i === steps.length - 1}
                                className="flex h-6 w-9 md:h-4 md:w-6 items-center justify-center rounded-none text-neutral-500 transition-colors duration-fast ease-apple hover:text-neutral-200 disabled:opacity-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
                              >
                                <CaretDown className="h-3 w-3" />
                              </button>
                            </div>
                            <button
                              type="button"
                              aria-label={`Remove step ${i + 1}`}
                              onClick={() => removeStep(i)}
                              disabled={steps.length <= 1}
                              className="flex h-8 w-8 items-center justify-center rounded-none text-neutral-500 transition-colors duration-fast ease-apple hover:text-red-400 disabled:opacity-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
                            >
                              <Trash className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      </motion.div>
                    )
                  })}
                </AnimatePresence>

                {steps.length < MAX_STEPS ? (
                  <button
                    type="button"
                    onClick={addStep}
                    className="flex h-10 w-full items-center justify-center gap-2 rounded-none border border-dashed border-border text-sm text-neutral-500 transition-colors duration-fast ease-apple hover:border-neutral-600 hover:text-neutral-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add step
                  </button>
                ) : (
                  // * Say the cap out loud — the button used to just vanish,
                  // * which read as a bug, not a limit.
                  <p className="py-1 text-center text-xs text-neutral-600">
                    {MAX_STEPS} steps is the maximum.
                  </p>
                )}
              </div>
            </div>

            {/* Live preview — measured, not promised */}
            {dateRange && previewState !== 'idle' && (
              <div className="rounded-none border border-border bg-black/20 p-3">
                <div className="mb-1.5 flex items-center justify-between gap-3">
                  {/* Name the actual window — "selected range" pointed at a
                      control hidden behind the modal. */}
                  <span className="text-xs tabular-nums text-neutral-500">
                    Preview · {dateRange.start} → {dateRange.end}
                  </span>
                  {previewState === 'ready' && preview && preview.steps.length > 0 && (
                    <span className="shrink-0 text-xs tabular-nums text-neutral-500">
                      {preview.steps[preview.steps.length - 1].visitors} of {preview.steps[0].visitors} entered
                    </span>
                  )}
                </div>
                {previewState === 'error' ? (
                  <p className="text-xs text-neutral-500">Preview unavailable.</p>
                ) : previewState === 'loading' && !preview ? (
                  <p className="text-xs text-neutral-600">Measuring…</p>
                ) : preview && preview.steps.length > 0 && preview.steps[0].visitors > 0 ? (
                  <FunnelColumns steps={preview.steps} compact />
                ) : (
                  <p className="text-xs text-neutral-500">No visitors matched this funnel in the selected range.</p>
                )}
              </div>
            )}

            {/* No conversion window — session identity resets at the site's
                own midnight, so a conversion either completes within the
                session or not at all. Saying so beats offering a dial that
                cannot do anything. ("Session", not "visit": a 40-minute break
                starts a new visit without breaking a funnel.) */}
            <p className="text-xs text-neutral-500">
              A conversion counts when a visitor completes every step within one session.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="flex shrink-0 justify-end gap-2 border-t border-border px-6 py-3">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="default" onClick={handleSubmit} disabled={saving}>
            {saving && <Spinner className="h-4 w-4" />}
            {initialData ? 'Save changes' : 'Create funnel'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
