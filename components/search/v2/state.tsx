'use client'
// The rebuilt Search page's state (beta new-search; plan Pulse/docs/plans/03-12-2026-search-page-overhaul-plan.md):
// the kind of Google result and the page's filters, both in the address so a view survives a refresh and can be
// linked to, and the question every block asks the server.
//
// The filter is the dashboard's own (rulings R187, R188): its Filter button and panel and its box of the filters that
// are on, offering four kinds here: Keyword, Page, Country and Device. A press on a keyword or a page (a tile, a
// frame's bar, a row) filters the page by it, in place of an earlier filter of that kind. Every block reads the server
// under the same filters, and the server answers them all from the same rows, so the page shows one count.
import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react'
import { useSearchParams } from 'next/navigation'
import FiltersBox from '@/components/dashboard/filter/search/FiltersBox'
import SearchFilter from '@/components/dashboard/filter/search/SearchFilter'
import { parseFiltersFromURL, serializeFilters, type DimensionFilter, type FilterSuggestion } from '@/lib/filters'
import { useQueryParamsWriter } from '@/lib/hooks/useQueryParamsWriter'
import { useSiteRef } from '@/lib/scope/SiteScope'
import { alpha3ToAlpha2 } from '@/lib/utils/countryCodes'
import { getSearchGroupV2, getSearchKeywordsV2, SEARCH_TYPES, type SearchQueryV2, type SearchType } from '@/lib/api/searchV2'

export const KEYWORD = 'keyword'
/** The kinds the Search page filters by, in the panel's order. */
export const SEARCH_KINDS = [KEYWORD, 'page', 'country', 'device'] as const
const KINDS: ReadonlySet<string> = new Set(SEARCH_KINDS)

/** The kind of Google result in the address: `?type=image`; Web writes nothing. */
export function useSearchType(): [SearchType, (type: SearchType) => void] {
  const params = useSearchParams()
  const write = useQueryParamsWriter()
  const raw = params.get('type')
  const type = (SEARCH_TYPES as readonly string[]).includes(raw ?? '') ? (raw as SearchType) : 'web'
  const set = useCallback((t: SearchType) => write({ type: t === 'web' ? null : t }), [write])
  return [type, set]
}

/**
 * The page's filters as the address holds them, the Search kinds only: a filter of another kind (a link made on the
 * dashboard) is left out here, as the Search reads would refuse it. The mode is always Match all: the Search reads
 * keep what fits every filter.
 */
export function searchFiltersOf(raw: string | null): DimensionFilter[] {
  return raw ? parseFiltersFromURL(raw).filter((f) => KINDS.has(f.dimension)) : []
}

/** The one value of a filter that names exactly one (`is` with one value), else null. */
const single = (f: DimensionFilter | undefined) => (f && f.operator === 'is' && f.values.length === 1 ? f.values[0] : null)

export interface SearchState {
  siteId: string
  type: SearchType
  setType: (type: SearchType) => void
  filters: DimensionFilter[]
  /** The question every block asks: null until the page has a range to ask for. */
  query: SearchQueryV2 | null
  /** A press on a tile, a bar or a row: this kind is filtered by this value, in place of an earlier filter of the kind. */
  press: (dimension: string, value: string) => void
  apply: (filter: DimensionFilter, editingIndex: number | null) => void
  remove: (index: number) => void
  clear: () => void
  /** A saved set, put on in place of the filters that are on (the dashboard's rule for a saved set). */
  put: (filters: DimensionFilter[]) => void
  /** A keyword or a page is asked for (not only a country or a device). */
  narrowed: boolean
  /** The one keyword the page is filtered by, if exactly one: Keywords by page LIGHTS it in the field (R187). */
  keyword: string | null
  /** The question Keywords by page asks: the filters without that one keyword, so its field stays drawn around it. */
  fieldQuery: SearchQueryV2 | null
  /** The one page the page is filtered by, if exactly one and nothing else narrows. */
  page: string | null
}

const Context = createContext<SearchState | null>(null)

export function useSearchState(): SearchState {
  const s = useContext(Context)
  if (!s) throw new Error('useSearchState outside SearchStateProvider')
  return s
}

export function SearchStateProvider({ siteId, start, end, children }: { siteId: string; start: string; end: string; children: ReactNode }) {
  const params = useSearchParams()
  const write = useQueryParamsWriter()
  const [type, setType] = useSearchType()
  const raw = params.get('filters')
  const filters = useMemo(() => searchFiltersOf(raw), [raw])

  const set = useCallback((next: DimensionFilter[]) => write({ filters: serializeFilters(next) || null }), [write])
  const press = useCallback((dimension: string, value: string) => set([...filters.filter((f) => f.dimension !== dimension), { dimension, operator: 'is', values: [value] }]), [filters, set])
  // The dashboard's own rules (DashboardSurface): an edit takes its filter's place; a new one is added unless the same
  // filter is already on.
  const apply = useCallback((filter: DimensionFilter, editingIndex: number | null) => {
    if (editingIndex !== null) return set(filters.map((f, i) => (i === editingIndex ? filter : f)))
    const same = filters.some((f) => f.dimension === filter.dimension && f.operator === filter.operator && f.values.join(';') === filter.values.join(';'))
    if (!same) set([...filters, filter])
  }, [filters, set])
  const remove = useCallback((index: number) => set(filters.filter((_, i) => i !== index)), [filters, set])
  const clear = useCallback(() => set([]), [set])
  const put = useCallback((next: DimensionFilter[]) => set(next.filter((f) => KINDS.has(f.dimension))), [set])

  const value = useMemo<SearchState>(() => {
    const query = start && end ? { start, end, type, filters } : null
    const keywordFilters = filters.filter((f) => f.dimension === KEYWORD)
    const keyword = keywordFilters.length === 1 ? single(keywordFilters[0]) : null
    const others = keyword ? filters.filter((f) => f !== keywordFilters[0]) : filters
    const narrowing = others.filter((f) => f.dimension === KEYWORD || f.dimension === 'page')
    const pageFilters = others.filter((f) => f.dimension === 'page')
    return {
      siteId, type, setType, filters, query, press, apply, remove, clear, put,
      narrowed: filters.some((f) => f.dimension === KEYWORD || f.dimension === 'page'),
      keyword,
      fieldQuery: query && keyword ? { ...query, filters: others } : query,
      page: narrowing.length === 1 && pageFilters.length === 1 ? single(pageFilters[0]) : null,
    }
  }, [siteId, start, end, type, setType, filters, press, apply, remove, clear, put])
  return <Context.Provider value={value}>{children}</Context.Provider>
}

const NO_PAGE_VALUES = {}

/**
 * The two parts of the dashboard's top bar that filter, in its order: the box of the filters that are on, then the
 * Filter button. The panel suggests from the page's own lists, under the other filters that are on.
 */
export function SearchFilterControls() {
  const s = useSearchState()
  const ref = useSiteRef(s.siteId)
  const suggestions = useCallback(async (dimension: string): Promise<FilterSuggestion[]> => {
    if (!s.query) return []
    const q = { ...s.query, filters: s.filters.filter((f) => f.dimension !== dimension) }
    if (dimension === KEYWORD) {
      const r = await getSearchKeywordsV2(ref, q, 'top', 100)
      return r.rows.map((row) => ({ value: row.key, label: row.key, count: row.now.clicks }))
    }
    const group = dimension === 'page' ? 'pages' : dimension === 'country' ? 'countries' : dimension === 'device' ? 'devices' : null
    if (!group) return []
    const r = await getSearchGroupV2(ref, q, group, 100)
    // The page's values are the dashboard's own: a country by its two letters, a device in lowercase.
    return r.rows.map((row) => {
      const value = dimension === 'country' ? alpha3ToAlpha2(row.key) ?? row.key.toUpperCase() : dimension === 'device' ? row.key.toLowerCase() : row.key
      return { value, label: value, count: row.now.clicks }
    })
  }, [s.query, s.filters, ref])
  return (
    <>
      <FiltersBox filters={s.filters} onApply={s.apply} onRemove={s.remove} onClearAll={s.clear} pageValues={NO_PAGE_VALUES} />
      <SearchFilter
        filters={s.filters}
        onApply={s.apply}
        fetchSuggestions={suggestions}
        pageValues={NO_PAGE_VALUES}
        onApplySet={s.put}
        only={SEARCH_KINDS}
        placeholder="Filter by keyword, page, country or device"
      />
    </>
  )
}
