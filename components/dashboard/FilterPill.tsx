'use client'

import { motion } from 'framer-motion'
import { X } from '@phosphor-icons/react'
import { type DimensionFilter, OPERATOR_LABELS } from '@/lib/filters'
import { labelOf, valueName } from '@/components/dashboard/filter/search/values'
import { EASE_APPLE } from '@/lib/motion'
import { languageGroupKey } from '@/lib/dashboard/language'
import { dimensionValueName } from '@/lib/dimensions/valueName'
import { ownKind, ownWords } from '@/lib/own-words'

interface FilterPillProps {
  filter: DimensionFilter
  /** Receives the pill's label element so the filter popover can anchor to it. */
  onEdit: (anchor: HTMLElement) => void
  onRemove: () => void
}

export default function FilterPill({ filter, onEdit, onRemove }: FilterPillProps) {
  // The event filter's kinds by the names the dashboard gives them ("Outbound link", "Signup: Plan"), never their keys.
  const dim = labelOf(filter.dimension)
  // Every value as the dashboard names it ("Desktop", "Belgium", an outbound link without its scheme), and the values
  // of a merged row (they read the same) once.
  const names = [...new Set(filter.values.map(v => valueName(filter.dimension, v)))]
  const op = OPERATOR_LABELS[filter.operator]
  // PULSE-173: a grouped-language row's click produces one filter carrying
  // every member locale of the group (e.g. ["en-US","en-GB","en",…]) — showing
  // "en-US +8" would name one arbitrary member and hide that the filter is
  // really "the English group", so the LANGUAGE NAME (not a member) is the
  // honest label THERE. But the chip is editable after that click (the
  // filter popover's ValuePicker lets a reader add a free-text value, e.g.
  // "fr-FR", to an existing language filter) and at that point the values no
  // longer share one base language, so naming the group would be wrong too —
  // every member's group key (languageGroupKey, mirroring the backend's
  // LanguageGroupKey) must agree before the name branch is trusted. A mixed
  // set, and a single-value language filter (the ungrouped click), both fall
  // through to the generic branch below, which names each locale on its own
  // ("English (United States) +1").
  const isHomogeneousLanguageGroup = filter.dimension === 'language' && filter.values.length > 1
    && filter.values.every(v => languageGroupKey(v) === languageGroupKey(filter.values[0]))
  const val = isHomogeneousLanguageGroup
    ? dimensionValueName('language', languageGroupKey(filter.values[0]))
    : names.length > 1
      ? `${names[0]} +${names.length - 1}`
      : names[0]

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      transition={{ duration: 0.15, ease: EASE_APPLE }}
      // * h-10 matches the Filter button and date-range control — the pill sits
      // * in the same toolbar row and must share its rhythm.
      className="inline-flex items-center h-10 rounded-none bg-brand-orange/10 text-brand-ink text-sm font-medium border border-brand-orange/20"
    >
      <button
        onClick={e => onEdit(e.currentTarget)}
        className="flex items-center gap-1.5 px-3 h-full hover:bg-brand-orange/10 transition-colors cursor-pointer"
      >
        <span className="text-brand-ink/70" translate={ownKind(filter.dimension)}>{dim}</span>
        <span className="text-brand-ink/50">{op}</span>
        <span className="max-w-[140px] truncate" translate={ownWords(filter.dimension, filter.values[0])}>{val}</span>
      </button>
      <button
        onClick={(e) => { e.stopPropagation(); onRemove() }}
        className="flex items-center justify-center w-8 h-full hover:bg-red-500/20 hover:text-red-400 transition-colors cursor-pointer border-l border-brand-orange/20"
        aria-label={`Remove ${dim} filter`}
      >
        <X className="w-3.5 h-3.5" weight="bold" />
      </button>
    </motion.div>
  )
}
