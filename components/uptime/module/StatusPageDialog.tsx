'use client'
// A site's public status page, set up from the Uptime page's top bar (beta uptime-module, phase 6; round 10,
// rulings R25 to R30), in the popup the add check and maintenance forms are (R15): publish or not, the address with Copy
// and Open, what the page shows (the checks, planned work, past incidents), and the badge's look (R26: Figure, Words or
// Days, on the orange tabs, R20) and colours (R65, R69: Dark or Light, a second row of tabs) with its preview and the
// code a site pastes. From the lab's Pulse/docs/data/23-11-2026-uptime-page/lab/round/v10/StatusSetup.tsx.
//
// "Your own domain" (R25, release step 3) is ./StatusDomainCard: it saves at once and keeps the popup open. No Logo
// part (R30): the page shows the site's favicon, which Sigil finds by itself.
import { useEffect, useMemo, useState } from 'react'
import { ArrowSquareOut, Check, Globe } from '@phosphor-icons/react'
import { Button } from '@ciphera-net/facet'
import { BlockTabs } from '@/components/dashboard/BlockTabs'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { ApiError } from '@/lib/api/client'
import { checkUptimeStatusDomain, isStatusBadgeTheme, saveUptimeStatusPage, type StatusBadgeLook, type StatusBadgeTheme, type UptimeStatusPageView } from '@/lib/api/statusPage'
import type { MonitorStatus, UptimeIncident, UptimeMaintenanceWindow } from '@/lib/api/uptime'
import { previewBadge } from '@/components/uptime/status/preview'
import { cn } from '@/lib/utils'
import { CheckIcon } from './CheckIcon'
import { CopyBox, ToggleRow } from './FormParts'
import { StatusDomainCard } from './StatusDomainCard'
import type { CheckInfo } from './model'
import { Own } from '@/lib/own-words'

const LINE = 'border-white/[0.08]'
const LABEL = 'mb-1 block text-xs font-medium text-neutral-400'
const HEAD = 'mb-2 text-sm font-medium text-neutral-300'
const CARD = `border bg-white/[0.02] p-4 ${LINE}`
const ERROR = 'ml-1 mt-1 text-xs font-medium text-destructive'

/** R26: the three badges, in the order they were shown, each with the line that says what it carries. */
const BADGE_LOOKS: { value: StatusBadgeLook; label: string; line: string }[] = [
  { value: 'figure', label: 'Figure', line: 'Uptime and the last 90 days as one figure.' },
  { value: 'words', label: 'Words', line: "A dot and the page's headline, or what is wrong." },
  { value: 'days', label: 'Days', line: 'The figure and the last 90 days as small bars.' },
]
/** R69: the badge's colours, as the Growth report picks its PDF's, under one line for both. */
const BADGE_THEMES: { value: StatusBadgeTheme; label: string }[] = [
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
]

interface Form { on: boolean; ids: string[]; maintenance: boolean; history: boolean; look: StatusBadgeLook; theme: StatusBadgeTheme }

/** Why the server refused the settings, by the field it names ('' for the whole page). */
function refusalOf(e: unknown): { field: string; error: string } {
  if (e instanceof ApiError && e.data && typeof e.data.error === 'string') return { field: typeof e.data.field === 'string' ? e.data.field : '', error: e.data.error }
  return { field: '', error: "Couldn't save the status page. Try again in a moment." }
}

export interface StatusPageDialogProps {
  open: boolean
  onClose: () => void
  siteId: string
  site: { name: string; domain: string }
  tz: string | null
  now: number
  /** The site's day today. */
  today: string
  /** The page's settings; undefined while they load. */
  view: UptimeStatusPageView | undefined
  /** The settings could not be read. */
  failed: boolean
  /** The checks the page can show, in the dashboard's order (a domain expiry check has no days to show). */
  checks: CheckInfo[]
  /** The dashboard's own reads of the site, for the badge's preview. */
  monitors: readonly MonitorStatus[]
  incidents: readonly UptimeIncident[]
  windows: readonly UptimeMaintenanceWindow[]
  onSaved: (view: UptimeStatusPageView) => void
  /** The page as saved by a step that keeps the popup open (the own domain's Connect, Remove and Check now). */
  onChanged: (view: UptimeStatusPageView) => void
}

export function StatusPageDialog({ open, onClose, siteId, site, tz, now, today, view, failed, checks, monitors, incidents, windows, onSaved, onChanged }: StatusPageDialogProps) {
  const fresh = (): Form | null => (view ? {
    on: view.page.published,
    // A check deleted since the page was saved drops out; a page never saved shows every check.
    ids: view.page.monitor_ids.filter((id) => checks.some((c) => c.id === id)),
    maintenance: view.page.show_maintenance,
    history: view.page.show_history,
    look: view.page.badge_look,
    theme: isStatusBadgeTheme(view.page.badge_theme) ? view.page.badge_theme : 'dark',
  } : null)
  const [f, setF] = useState<Form | null>(fresh)
  const [busy, setBusy] = useState(false)
  const [refusal, setRefusal] = useState<{ field: string; error: string } | null>(null)
  useEffect(() => {
    if (!open) return
    setF(fresh())
    setBusy(false)
    setRefusal(null)
  }, [open, view]) // eslint-disable-line react-hooks/exhaustive-deps
  const set = (patch: Partial<Form>) => setF((was) => (was ? { ...was, ...patch } : was))
  const toggleCheck = (id: string) => setF((was) => (was ? { ...was, ids: was.ids.includes(id) ? (was.ids.length > 1 ? was.ids.filter((x) => x !== id) : was.ids) : [...was.ids, id] } : was))
  const errorOf = (field: string) => (refusal && refusal.field === field ? refusal.error : null)

  const look = BADGE_LOOKS.find((l) => l.value === f?.look) ?? BADGE_LOOKS[0]
  const address = view?.address ?? ''
  // The badge links to the page on its own domain once that is connected (round 10).
  const base = view?.domain_address || address
  // A light badge names its colours in its address; a dark one is the badge as it always was.
  const colours = f?.theme === 'light' ? '&theme=light' : ''
  const snippet = `<a href="${base}"><img src="${base}/badge.svg?look=${look.value}${colours}" alt="Uptime" height="24"></a>`
  const preview = useMemo(() => {
    if (!f) return null
    const svg = previewBadge({ site: { ...site, timezone: tz || 'UTC' }, monitors, incidents, windows, ids: f.ids, showHistory: f.history, showMaintenance: f.maintenance, look: f.look, theme: f.theme, today, now })
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  }, [f, site, tz, monitors, incidents, windows, today, now])

  const save = async () => {
    if (!f) return
    setBusy(true)
    setRefusal(null)
    try {
      const saved = await saveUptimeStatusPage(siteId, { published: f.on, monitor_ids: f.ids, show_maintenance: f.maintenance, show_history: f.history, badge_look: f.look, badge_theme: f.theme })
      onSaved(saved)
      onClose()
    } catch (e) {
      setRefusal(refusalOf(e))
      setBusy(false)
    }
  }
  // The own domain's Connect and Remove save the page as the form stands, and keep the popup open.
  const saveDomain = async (domain: string) => {
    if (!f) return
    setRefusal(null)
    onChanged(await saveUptimeStatusPage(siteId, { published: f.on, monitor_ids: f.ids, show_maintenance: f.maintenance, show_history: f.history, badge_look: f.look, badge_theme: f.theme, domain }))
  }
  const checkDomain = async () => {
    const { found, view: fresh } = await checkUptimeStatusDomain(siteId)
    onChanged(fresh)
    return found
  }
  const named = refusal && !['published', 'monitor_ids', 'badge_look', 'badge_theme', 'domain'].includes(refusal.field) ? refusal : null
  const ready = !!f && f.ids.length > 0 && !busy

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="flex max-h-[88vh] w-full flex-col gap-0 p-0 sm:max-w-3xl" data-status-setup={f?.on ? 'on' : 'off'}>
        <div className={`shrink-0 border-b px-6 py-4 pe-14 ${LINE}`}>
          <DialogTitle className="flex items-center gap-2 text-lg font-semibold text-white">
            <Globe className="h-5 w-5 shrink-0 text-neutral-400" aria-hidden="true" />
            Status page
          </DialogTitle>
        </div>
        <form className="flex min-h-0 flex-1 flex-col" onSubmit={(e) => { e.preventDefault(); if (ready) void save() }}>
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5" data-status-body="">
            {!f && (failed
              ? <p className="text-sm text-neutral-400" data-status-failed="">Couldn&apos;t read the status page&apos;s settings. Try again in a moment.</p>
              : <div className="skeleton h-24 w-full" data-status-loading="" />)}
            {f && view && (
              <>
                <section data-status-part="publish">
                  <div className={CARD} data-status-card="publish">
                    <ToggleRow
                      id="publish"
                      name="Publish a status page"
                      line={view.can_publish || f.on ? 'Anyone with its address can see it. It shows only what you pick here.' : 'Pulse can publish the page once your site has sent its first pageview.'}
                      on={f.on}
                      disabled={!view.can_publish && !f.on}
                      onChange={() => set({ on: !f.on })}
                    />
                    {errorOf('published') && <p className={ERROR}>{errorOf('published')}</p>}
                  </div>
                </section>

                {f.on && (
                  <>
                    <section data-status-part="address">
                      <p className={HEAD}>Address</p>
                      <div className={cn(CARD, 'space-y-3')} data-status-card="address">
                        <CopyBox id="status-address" value={address} />
                        {/* The page answers once it is saved published, so Open waits for that. */}
                        {view.page.published && (
                          <a href={address} target="_blank" rel="noopener noreferrer" className="group inline-flex items-center gap-1.5 text-sm text-neutral-400 transition-colors duration-fast ease-apple hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange" data-status-open="">
                            <ArrowSquareOut className="h-4 w-4 transition-colors duration-fast ease-apple group-hover:text-brand-ink" aria-hidden="true" />Open the page
                          </a>
                        )}
                      </div>
                    </section>

                    <section data-status-part="domain">
                      <p className={HEAD}>Your own domain</p>
                      <StatusDomainCard siteDomain={site.domain} view={view} onSave={saveDomain} onCheck={checkDomain} onOtherRefusal={setRefusal} />
                    </section>

                    <section data-status-part="shows">
                      <p className={HEAD}>What it shows</p>
                      <div className={cn(CARD, 'space-y-4')} data-status-card="shows">
                        <div>
                          <p className={LABEL}>Checks</p>
                          <div className="flex flex-wrap gap-2" data-status-checks="">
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
                                  data-status-check={c.id}
                                >
                                  <CheckIcon check={c} />
                                  <Own>{c.name}</Own>
                                  {on && <Check weight="bold" className="h-3 w-3 text-brand-ink" aria-hidden="true" />}
                                </button>
                              )
                            })}
                          </div>
                          {errorOf('monitor_ids') && <p className={ERROR}>{errorOf('monitor_ids')}</p>}
                        </div>
                        <ToggleRow id="maintenance" name="Planned maintenance" line="Work going on, and work planned for the next seven days." on={f.maintenance} onChange={() => set({ maintenance: !f.maintenance })} />
                        <ToggleRow id="history" name="Past incidents" line="The last three months, each with its times and length." on={f.history} onChange={() => set({ history: !f.history })} />
                      </div>
                    </section>

                    <section data-status-part="badge">
                      <p className={HEAD}>Badge</p>
                      <div className={cn(CARD, 'space-y-3')} data-status-card="badge">
                        <div data-status-badge-tabs="">
                          <p className={LABEL}>Look</p>
                          <BlockTabs aria-label="The badge's look" tabs={BADGE_LOOKS} value={f.look} onChange={(v) => set({ look: v })} />
                          <p className="mt-1.5 text-xs text-neutral-500">{look.line}</p>
                          {errorOf('badge_look') && <p className={ERROR}>{errorOf('badge_look')}</p>}
                        </div>
                        <div data-status-badge-colours="">
                          <p className={LABEL}>Colours</p>
                          <BlockTabs aria-label="The badge's colours" tabs={BADGE_THEMES} value={f.theme} onChange={(v) => set({ theme: v })} />
                          <p className="mt-1.5 text-xs text-neutral-500">Light sits on a white website. Dark sits on a dark one.</p>
                          {errorOf('badge_theme') && <p className={ERROR}>{errorOf('badge_theme')}</p>}
                        </div>
                        {preview && (
                          <div className="flex min-h-10 items-center" data-status-badge={f.look} data-status-badge-theme={f.theme}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={preview} alt="" height={24} className="h-6 w-auto" />
                          </div>
                        )}
                        <div>
                          <p className={LABEL}>Put this on your site</p>
                          <CopyBox id="status-badge-code" value={snippet} lines={2} />
                        </div>
                        <p className="text-xs text-neutral-500">The badge links to your status page and shows the last 90 days. Pulse updates it every few minutes.</p>
                      </div>
                    </section>
                  </>
                )}
              </>
            )}
          </div>
          <div className={`flex shrink-0 items-center gap-2 border-t px-6 py-3 ${LINE}`}>
            <span className="min-w-0 flex-1 text-xs text-red-400" aria-live="polite">{named?.error}</span>
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="default" disabled={!ready} isLoading={busy} data-status-save="">Save</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
