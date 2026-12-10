'use client'
// The add check popup and, opened on a check, its edit (beta uptime-module; owner ruling R15: one popup), drawn as the
// Funnels page's create popup is
// (components/funnels/deck/FunnelEditor.tsx, R154, R155): the app's Dialog, the titled head, fields with their marks,
// cards for groups, Cancel and the add button in the foot. From the lab's round 6
// (Pulse/docs/data/23-11-2026-uptime-page/lab/round/v6/CheckForm.tsx).
//
// It offers what the checker runs today (Pulse/docs/plans/07-12-2026-uptime-module-build-plan.md): a page check (phase
// 1), a word on a page and an API's answer (phase 2: the word or the text in a field beside the address, round 6's
// "Must say" and "The answer must contain"), a port (Host and Port) and a DNS record (Domain, Record, Must point to), how
// often within the team's plan (owner ruling R33), from where (phase 4, R40: round 6's five places as toggles, Geneva on
// free and up to three of five otherwise, a new check starting from Geneva, Frankfurt and Virginia), and a heartbeat (phase 3: "Expect a ping", "It may be late by", and the address its job calls, with Copy; the popup
// makes the address's token so it shows before the check is saved, and a heartbeat is not checked from anywhere), and a
// domain's expiry (phase 3: "Domain" and "Warn me" 7, 14 or 30 days before; the registry is read once a day, so it has
// no interval and no places). Its Alerts part (phase 7, AlertsCard: who gets the emails, and Slack, Discord and a
// webhook) is saved after the check, through its own route; a domain's expiry has no outages, so it has no Alerts part
// (its warning goes to the team). A save that made a new webhook does not close the popup (owner ruling R52): the page
// keeps it open as the check's edit, which reads the alerts again and shows the webhook's signing secret at once.
//
// The server is what enforces the plan (pulse-backend internal/api/uptime_checks.go): a limit it answers is shown as a
// limit, in its own words, with the way to a bigger plan.
//
// Opened on a check (`editing`), the same popup changes it, as the maintenance popup changes a window (owner ruling R21):
// its title says so, its fields hold the check and the foot saves. Its Pause and Delete are on the page's actions line
// (R34), not in the popup. A check keeps its kind: Edit check shows no kind tiles (the server refuses a change).
// The whole check is sent (the server's PATCH takes it as the popup holds it): its expected answer, timeout, places
// and whether it runs are kept as they are.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { BracketsCurly, Browser, CalendarX, Check, Copy, Globe, Heartbeat, Plug, Plus, TextAa } from '@phosphor-icons/react'
import { Button, Input, Switcher, toast } from '@ciphera-net/facet'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import Select from '@/components/ui/select'
import { CountryFlag } from '@/components/search/rowPrimitives'
import { ApiError } from '@/lib/api/client'
import {
  createUptimeCheck, getUptimeAlerts, heartbeatAddress, newHeartbeatToken, saveUptimeAlerts, updateUptimeCheck,
  type UptimeAlertKind, type UptimeAlerts, type UptimeCheckKind, type UptimeMonitor, type UptimePlace,
} from '@/lib/api/uptime'
import { cn } from '@/lib/utils'
import { AlertsCard, alertsInputOf, alertsRefusal, alertsStateOf, type AlertsState } from './AlertsCard'
import { PLACES } from './Blocks'

const LINE = 'border-white/[0.08]'
const LABEL = 'mb-1 block text-xs font-medium text-neutral-400'
const HEAD = 'mb-2 text-sm font-medium text-neutral-300'
const ICON = 'h-4 w-4 shrink-0'
const ERROR = 'mt-1.5 text-xs text-red-400'

/** The kinds the checker runs today, in the popup's order. A kind joins this list with the phase that runs it. */
const KINDS: { value: UptimeCheckKind; name: string; line: string; icon: ReactNode }[] = [
  { value: 'page', name: 'Page', line: 'Checks that the page answers.', icon: <Browser className={ICON} /> },
  { value: 'keyword', name: 'Word on a page', line: 'Checks that the page says what it should.', icon: <TextAa className={ICON} /> },
  { value: 'api', name: 'API', line: 'Checks what an endpoint answers.', icon: <BracketsCurly className={ICON} /> },
  { value: 'port', name: 'Port', line: 'Checks that a server takes connections.', icon: <Plug className={ICON} /> },
  { value: 'dns', name: 'DNS', line: 'Checks where a name points.', icon: <Globe className={ICON} /> },
  { value: 'heartbeat', name: 'Heartbeat', line: 'Your job tells Pulse it ran.', icon: <Heartbeat className={ICON} /> },
  { value: 'expiry', name: 'Domain expiry', line: 'Warns you before the domain lapses.', icon: <CalendarX className={ICON} /> },
]
/** The records a DNS check can ask for (pulse-backend database.UptimeDNSRecords). */
const RECORDS = ['A', 'AAAA', 'CNAME', 'MX', 'TXT'].map((r) => ({ value: r, label: r }))
/** The longest word and API text the server takes (pulse-backend internal/api/uptime_checks.go). */
const MAX_WORD = 200
const MAX_ANSWER = 500

/** A text setting from a check's stored settings, '' when it has none. */
const textOf = (config: UptimeMonitor['config'] | undefined, key: string) => {
  const v = config?.[key]
  return typeof v === 'string' ? v : ''
}
const NAME_HINT: Partial<Record<UptimeCheckKind, string>> = { page: 'Home page', keyword: 'Checkout', api: 'Shop API', port: 'Mail server', dns: 'DNS', heartbeat: 'Nightly backup', expiry: 'Domain' }

const EVERY = [
  { value: '60', label: '1 minute' },
  { value: '300', label: '5 minutes' },
  { value: '900', label: '15 minutes' },
  { value: '3600', label: '1 hour' },
]
const NUMBER_WORDS = ['no', 'one', 'two', 'three']
/** A heartbeat's "Expect a ping" and "It may be late by", as round 6 drew them (the server takes these, migration 313). */
const PINGS = [
  { value: '300', label: 'Every 5 minutes' },
  { value: '3600', label: 'Every hour' },
  { value: '86400', label: 'Every day' },
]
const LATE = [
  { value: '300', label: '5 minutes' },
  { value: '900', label: '15 minutes' },
  { value: '3600', label: '1 hour' },
]
/** A domain's "Warn me", as round 6 drew it (the server takes 7, 14 or 30: migration 314). */
const WARN = [
  { value: '7', label: '7 days before' },
  { value: '14', label: '14 days before' },
  { value: '30', label: '30 days before' },
]

/** Why the server refused the check, by the field it names ('' for the whole check, as a limit on how many). */
type Refusal = { field: string; error: string; limit: boolean }

function refusalOf(e: unknown, editing: boolean): Refusal {
  if (e instanceof ApiError && e.data && typeof e.data.error === 'string') {
    return { field: typeof e.data.field === 'string' ? e.data.field : '', error: e.data.error, limit: e.data.code === 'PLAN_LIMIT_EXCEEDED' }
  }
  return { field: '', error: editing ? "Couldn't save the check. Try again in a moment." : "Couldn't add the check. Try again in a moment.", limit: false }
}

/** A field with its label above, as the funnel editor draws one, and the server's words under it when it refused. */
function Field({ id, label, error, children, className }: { id: string; label: string; error?: string | null; children: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0', className)}>
      <label htmlFor={id} className={LABEL}>{label}</label>
      {children}
      {error && <p className={ERROR} id={`${id}-error`}>{error}</p>}
    </div>
  )
}

/** A limit, said as one: the server's words and the way to a bigger plan. */
function LimitLine({ words, plans = true }: { words: string; plans?: boolean }) {
  return (
    <p className="mt-2 text-xs text-neutral-400" data-form-limit="">
      {words}
      {plans && <>{' '}<Link href="/switch" className="font-medium text-brand-ink underline-offset-2 hover:underline">See plans</Link></>}
    </p>
  )
}

function KindTiles({ kind, onKind }: { kind: UptimeCheckKind; onKind: (k: UptimeCheckKind) => void }) {
  return (
    <div role="radiogroup" aria-label="What to check" className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-form-kinds="">
      {KINDS.map((k) => {
        const on = k.value === kind
        return (
          <button
            key={k.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onKind(k.value)}
            className={cn(
              'flex min-h-[84px] flex-col items-start gap-1.5 border px-3 py-2.5 text-left transition-colors duration-fast ease-apple focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange',
              on ? 'border-white/40 bg-white/[0.04]' : `${LINE} hover:border-white/20`,
            )}
            data-form-kind={k.value}
          >
            <span className={cn('flex items-center gap-2 text-sm', on ? 'font-medium text-white' : 'text-neutral-300')}>
              <span className={on ? 'text-brand-ink' : 'text-neutral-500'} aria-hidden="true">{k.icon}</span>
              {k.name}
            </span>
            <span className="text-xs leading-snug text-neutral-500">{k.line}</span>
          </button>
        )
      })}
    </div>
  )
}

/**
 * A heartbeat's fields (round 6): how often its job calls, how late it may be, and the address it calls with Copy.
 * "Copied" shows only once the clipboard took the address, and a refused copy says so (the app's CopyBlock rule).
 */
function HeartbeatFields({ ping, onPing, late, onLate, address, errors }: {
  ping: string
  onPing: (v: string) => void
  late: string
  onLate: (v: string) => void
  address: string
  errors: { ping: string | null; late: string | null; address: string | null }
}) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  const copy = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable')
      await navigator.clipboard.writeText(address)
    } catch {
      toast.error("Couldn't copy. Select the address and copy it yourself.")
      return
    }
    setCopied(true)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setCopied(false), 2000)
  }
  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field id="check-ping" label="Expect a ping" error={errors.ping}>
          <Select id="check-ping" variant="input" fullWidth value={ping} onChange={onPing} options={PINGS} />
        </Field>
        <Field id="check-late" label="It may be late by" error={errors.late}>
          <Select id="check-late" variant="input" fullWidth value={late} onChange={onLate} options={LATE} />
        </Field>
      </div>
      <div data-form-heartbeat="">
        <p className={LABEL}>Your job calls this address each time it runs</p>
        <div className="flex items-center gap-2">
          <code className="flex h-10 min-w-0 flex-1 select-all items-center truncate border border-border px-3 font-mono text-[13px] text-neutral-300" data-form-heartbeat-address="">{address}</code>
          <Button type="button" variant="secondary" className="shrink-0 gap-1.5" onClick={() => void copy()} aria-label="Copy the address" data-form-heartbeat-copy="">
            {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
            {copied ? 'Copied' : 'Copy'}
          </Button>
        </div>
        {errors.address
          ? <p className={ERROR} data-form-heartbeat-error="">{errors.address}</p>
          : <p className="mt-1.5 text-xs text-neutral-500">If no call comes in time, Pulse counts the job as down.</p>}
        <span aria-live="polite" className="sr-only">{copied ? 'Address copied' : ''}</span>
      </div>
    </>
  )
}

export interface CheckDialogProps {
  open: boolean
  onClose: () => void
  siteId: string
  /** The site's domain: a check asks an address on it or on one of its subdomains. */
  domain: string
  /** The team's plan, for its limits; null while it loads (the server still enforces them). */
  planMinInterval: number | null
  /** The places the plan lets a check name (R40: Geneva on free, all five otherwise); null while it loads. */
  planPlaces?: readonly string[] | null
  /** How many places one check may name (1 on free, 3 otherwise); null while the plan loads. */
  planMaxPlaces?: number | null
  /**
   * Called with the check the server added or changed, once it is saved. `keepOpen` when the save made a new webhook:
   * the page then keeps the popup open as that check's Edit check, so the webhook's signing secret shows at once (owner
   * ruling R52); any other save closes it.
   */
  onSaved: (m: UptimeMonitor, opts?: { keepOpen?: boolean }) => void
  /** The check to change; none adds a new one. */
  editing?: UptimeMonitor | null
}

/** A new check's places, round 6's three (Geneva, Frankfurt, Virginia) as far as the plan allows; Geneva while it loads. */
function startingPlaces(planPlaces: readonly string[] | null | undefined, most: number | null | undefined): UptimePlace[] {
  if (!planPlaces || !most) return ['gva']
  const three: UptimePlace[] = ['gva', 'fra', 'iad']
  const ok = three.filter((p) => planPlaces.includes(p)).slice(0, most)
  return ok.length > 0 ? ok : ['gva']
}

/** The server's own limit words (pulse-backend internal/api/uptime_checks.go), said before it has to. */
const PLACES_PLAN_WORDS = 'Your plan checks from Geneva. Upgrade to check from up to three of five places.'
const PLACES_MOST_WORDS = 'A check runs from three places at most.'

export function CheckDialog({ open, onClose, siteId, domain, planMinInterval, planPlaces = null, planMaxPlaces = null, onSaved, editing = null }: CheckDialogProps) {
  const [kind, setKind] = useState<UptimeCheckKind>('page')
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  // What a word on a page must say, and what an API's answer must contain.
  const [word, setWord] = useState('')
  const [contains, setContains] = useState('')
  // A port check's port, and a DNS check's record and what it must point to.
  const [port, setPort] = useState('')
  const [record, setRecord] = useState('A')
  const [pointsTo, setPointsTo] = useState('')
  // A heartbeat's timing (round 6's two choices) and its token, made here so its address shows before the check is saved.
  const [ping, setPing] = useState('86400')
  const [late, setLate] = useState('900')
  const [token, setToken] = useState('')
  // A domain's "Warn me", in days.
  const [warn, setWarn] = useState('14')
  const [every, setEvery] = useState('300')
  // Where the check runs from, and the limit a press on a place just met (said at once, as the interval's is).
  const [places, setPlaces] = useState<UptimePlace[]>(['gva'])
  const [placesLimit, setPlacesLimit] = useState<{ words: string; plans: boolean } | null>(null)
  const [saving, setSaving] = useState(false)
  const [refusal, setRefusal] = useState<Refusal | null>(null)
  // The Alerts part (phase 7): its state, what the server holds (undefined while it loads, null for a new check), and
  // the check this popup already added when its alerts were refused after it (a second Save changes that check).
  const [alerts, setAlerts] = useState<AlertsState>(() => alertsStateOf(null))
  const [storedAlerts, setStoredAlerts] = useState<UptimeAlerts | null | undefined>(null)
  const [alertsLoadFailed, setAlertsLoadFailed] = useState(false)
  const [alertErrors, setAlertErrors] = useState<Partial<Record<UptimeAlertKind | 'email', string>>>({})
  const [added, setAdded] = useState<UptimeMonitor | null>(null)

  // The plan's places by their content: the form starts over only when the places themselves change, never because a
  // page handed a new list with the same places (each background refresh of the page did, and wiped what was typed:
  // 09-12-2026).
  const placesKey = planPlaces ? planPlaces.join(',') : null

  // Each time it opens: the check it changes, or an empty form at the plan's shortest interval (every minute on
  // Business, as the round drew it).
  useEffect(() => {
    const plan = placesKey ? placesKey.split(',') : null
    if (!open) return
    setKind(((editing?.kind as UptimeCheckKind | undefined) || 'page'))
    setName(editing?.name ?? '')
    setUrl(editing?.url ?? '')
    setWord(textOf(editing?.config, 'word'))
    setContains(textOf(editing?.config, 'contains'))
    setPort(typeof editing?.config?.port === 'number' ? String(editing.config.port) : '')
    setRecord(textOf(editing?.config, 'record') || 'A')
    setPointsTo(textOf(editing?.config, 'points_to'))
    setPing(editing?.kind === 'heartbeat' ? String(editing.check_interval_seconds) : '86400')
    setLate(typeof editing?.config?.grace === 'number' ? String(editing.config.grace) : '900')
    setToken(editing?.heartbeat_token || newHeartbeatToken())
    setWarn(typeof editing?.config?.warn === 'number' ? String(editing.config.warn) : '14')
    setEvery(String(editing?.kind === 'heartbeat' ? (planMinInterval ?? 300) : (editing?.check_interval_seconds ?? planMinInterval ?? 300)))
    setPlaces(editing?.places && editing.places.length > 0 ? (editing.places as UptimePlace[]) : startingPlaces(plan, planMaxPlaces))
    setPlacesLimit(null)
    setRefusal(null)
    setSaving(false)
    setAlerts(alertsStateOf(null))
    setAlertErrors({})
    setAlertsLoadFailed(false)
    setAdded(null)
    setStoredAlerts(editing ? undefined : null)
  }, [open, planMinInterval, placesKey, planMaxPlaces, editing])

  // An edited check's alerts, read each time the popup opens on it.
  useEffect(() => {
    if (!open || !editing) return
    let live = true
    getUptimeAlerts(siteId, editing.id).then(
      (a) => { if (live) { setStoredAlerts(a); setAlerts(alertsStateOf(a)) } },
      () => { if (live) setAlertsLoadFailed(true) },
    )
    return () => { live = false }
  }, [open, editing, siteId])

  // The plan's interval, said before the server has to: the shortest interval it allows, as the server words it.
  const beat = kind === 'heartbeat'
  // A domain's registry is read once a day, whatever the plan (the server sets it).
  const daily = kind === 'expiry'
  const tooOften = planMinInterval != null && !beat && !daily && Number(every) < planMinInterval
    ? `Your plan checks at most every ${planMinInterval / 60} minutes. Upgrade to check every minute.`
    : null
  const errorOf = (field: string) => (refusal && refusal.field === field ? refusal.error : null)
  // A place is turned off unless it is the last one on, and turned on within the plan's places and its count; a press
  // past either says the limit (the server holds the same rule). The places go out in round 6's order.
  const togglePlace = (id: UptimePlace) => {
    if (places.includes(id)) {
      if (places.length > 1) setPlaces(places.filter((p) => p !== id))
      setPlacesLimit(null)
      return
    }
    // Geneva alone is the free plan's limit (a bigger plan has more); three is every plan's, so it points at no plan.
    if (planPlaces && !planPlaces.includes(id)) { setPlacesLimit({ words: PLACES_PLAN_WORDS, plans: true }); return }
    if (planMaxPlaces != null && places.length >= planMaxPlaces) { setPlacesLimit({ words: PLACES_MOST_WORDS, plans: false }); return }
    setPlaces(PLACES.map((p) => p.id as UptimePlace).filter((p) => p === id || places.includes(p)))
    setPlacesLimit(null)
  }
  // The kind's own setting, as the server stores it; a page check has none.
  const portNumber = Number(port.trim())
  const config = kind === 'keyword' ? { word: word.trim() }
    : kind === 'api' ? { contains: contains.trim() }
      : kind === 'port' ? { port: portNumber }
        : kind === 'dns' ? { record, points_to: pointsTo.trim() }
          : beat ? { grace: Number(late) }
            : daily ? { warn: Number(warn) }
              : null
  const settingMissing = kind === 'keyword' ? word.trim() === ''
    : kind === 'api' ? contains.trim() === ''
      : kind === 'port' ? !(port.trim() !== '' && Number.isInteger(portNumber) && portNumber >= 1 && portNumber <= 65535)
        : kind === 'dns' ? pointsTo.trim() === ''
          : false
  // A heartbeat asks no address: its job calls Pulse.
  const ready = name.trim() !== '' && (beat || url.trim() !== '') && !settingMissing && !tooOften && !saving

  const submit = async () => {
    if (!ready) return
    // A destination switched on needs an address it takes: said under its field before anything is saved.
    const wrong = daily ? null : alertsRefusal(alerts)
    if (wrong) {
      setAlertErrors({ [wrong.kind]: wrong.error })
      return
    }
    setSaving(true)
    setRefusal(null)
    setAlertErrors({})
    // The check this save changes: the one opened, or the one this popup added before its alerts were refused.
    const target = editing ?? added
    try {
      const input = {
        name: name.trim(), kind, url: beat ? '' : url.trim(), ...(config ? { config } : {}), places,
        check_interval_seconds: Number(beat ? ping : daily ? '86400' : every), ...(beat ? { heartbeat_token: token } : {}),
      }
      const m = target
        ? await updateUptimeCheck(siteId, target.id, { ...input, expected_status_code: target.expected_status_code, timeout_seconds: target.timeout_seconds, enabled: target.enabled })
        : await createUptimeCheck(siteId, input)
      // Then its alerts, unless they could not be read (nothing in the part could change) or nothing changed.
      const changes = daily || alertsLoadFailed ? null : alertsInputOf(alerts, storedAlerts ?? null)
      if (changes) {
        try {
          const saved = await saveUptimeAlerts(siteId, m.id, changes)
          setStoredAlerts(saved)
          // A webhook secret the popup has not shown (a new webhook) keeps it open on the check (R52).
          if (saved.webhook?.secret && saved.webhook.secret !== storedAlerts?.webhook?.secret) {
            setSaving(false)
            onSaved(m, { keepOpen: true })
            return
          }
        } catch (e) {
          // The check is saved; its alerts are not. The popup stays open on it, with the server's words, so a second
          // Save changes this check instead of adding another.
          if (!target) setAdded(m)
          const r = refusalOf(e, true)
          if (r.field === 'email' || r.field === 'slack' || r.field === 'discord' || r.field === 'webhook') {
            setAlertErrors({ [r.field]: r.error })
          } else {
            setRefusal({ field: '', error: "Couldn't save the alerts. Try again in a moment.", limit: false })
          }
          setSaving(false)
          return
        }
      }
      onSaved(m)
    } catch (e) {
      const r = refusalOf(e, !!editing)
      // The address's token refused (409 when another heartbeat holds it): a new address in its place, and a word to
      // copy it again, so the job is never set up with an address that is not this check's.
      if (r.field === 'heartbeat_token') {
        setToken(newHeartbeatToken())
        if (e instanceof ApiError && e.status === 409) r.error = 'That address was taken. Here is a new one: copy it again, then save.'
      }
      setRefusal(r)
      setSaving(false)
    }
  }

  const named = refusal && !['name', 'url', 'word', 'contains', 'port', 'record', 'points_to', 'check_interval_seconds', 'places', 'grace', 'heartbeat_token', 'warn'].includes(refusal.field) ? refusal : null
  // The address: on the site's domain, as round 6 drew it for each kind (an API on a subdomain of the site).
  const root = domain.replace(/^www\./, '')
  const addressHint = kind === 'keyword' ? `https://${domain}/checkout` : kind === 'api' ? `https://api.${root}/health`
    : kind === 'port' ? `mail.${root}` : kind === 'dns' || daily ? root : `https://${domain}/`
  // A port check asks a host, a DNS check and a domain's expiry a domain (round 6's labels); the other kinds an address.
  const addressLabel = kind === 'port' ? 'Host' : kind === 'dns' || daily ? 'Domain' : 'Address'
  const address = (
    <Field id="check-address" label={addressLabel} error={errorOf('url')}>
      <Input id="check-address" value={url} onChange={(e) => setUrl(e.target.value)} placeholder={addressHint} inputMode="url" autoComplete="off" spellCheck={false} icon={<Globe className="h-4 w-4" aria-hidden="true" />} className="pl-10" aria-invalid={!!errorOf('url')} />
    </Field>
  )
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="flex max-h-[88vh] w-full flex-col gap-0 p-0 sm:max-w-3xl" data-check-form={editing ? 'edit' : 'add'}>
        <div className={`shrink-0 border-b px-6 py-4 pe-14 ${LINE}`}>
          <DialogTitle className="flex items-center gap-2 text-lg font-semibold text-white">
            <Heartbeat className="h-5 w-5 shrink-0 text-neutral-400" aria-hidden="true" />
            {editing ? 'Edit check' : 'Add check'}
          </DialogTitle>
        </div>
        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(e) => { e.preventDefault(); void submit() }}
        >
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5" data-form-body="">
            <section className="space-y-3" data-form-part="what">
              <p className={HEAD}>What to check</p>
              {/* A check keeps its kind: the tiles are Add check's alone. Choosing one in Edit check turned the check
                  itself into another kind, its history with it (09-12-2026); the server refuses that too. */}
              {KINDS.length > 1 && !editing && <KindTiles kind={kind} onKind={setKind} />}
              <div className={`space-y-3 border bg-white/[0.02] p-4 ${LINE}`} data-form-card="what">
                <Field id="check-name" label="Name" error={errorOf('name')}>
                  <Input id="check-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={NAME_HINT[kind] ?? 'Home page'} maxLength={100} icon={<TextAa className="h-4 w-4" aria-hidden="true" />} className="pl-10" aria-invalid={!!errorOf('name')} />
                </Field>
                {kind === 'keyword' ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {address}
                    <Field id="check-says" label="Must say" error={errorOf('word')}>
                      <Input id="check-says" value={word} onChange={(e) => setWord(e.target.value)} placeholder="Pay now" maxLength={MAX_WORD} autoComplete="off" aria-invalid={!!errorOf('word')} />
                    </Field>
                  </div>
                ) : kind === 'api' ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {address}
                    <Field id="check-answer" label="The answer must contain" error={errorOf('contains')}>
                      <Input id="check-answer" value={contains} onChange={(e) => setContains(e.target.value)} placeholder='"status":"ok"' maxLength={MAX_ANSWER} autoComplete="off" spellCheck={false} aria-invalid={!!errorOf('contains')} />
                    </Field>
                  </div>
                ) : kind === 'port' ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_140px]">
                    {address}
                    <Field id="check-port" label="Port" error={errorOf('port')}>
                      <Input id="check-port" value={port} onChange={(e) => setPort(e.target.value)} placeholder="587" inputMode="numeric" autoComplete="off" maxLength={5} aria-invalid={!!errorOf('port')} />
                    </Field>
                  </div>
                ) : kind === 'dns' ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_120px_1fr]">
                    {address}
                    <Field id="check-record" label="Record" error={errorOf('record')}>
                      <Select id="check-record" variant="input" fullWidth value={record} onChange={setRecord} options={RECORDS} />
                    </Field>
                    <Field id="check-points" label="Must point to" error={errorOf('points_to')}>
                      <Input id="check-points" value={pointsTo} onChange={(e) => setPointsTo(e.target.value)} placeholder="203.0.113.7" autoComplete="off" spellCheck={false} maxLength={255} aria-invalid={!!errorOf('points_to')} />
                    </Field>
                  </div>
                ) : daily ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {address}
                    <Field id="check-warn" label="Warn me" error={errorOf('warn')}>
                      <Select id="check-warn" variant="input" fullWidth value={warn} onChange={setWarn} options={WARN} />
                    </Field>
                  </div>
                ) : beat ? (
                  <HeartbeatFields
                    ping={ping}
                    onPing={setPing}
                    late={late}
                    onLate={setLate}
                    address={heartbeatAddress(token)}
                    errors={{ ping: errorOf('check_interval_seconds'), late: errorOf('grace'), address: errorOf('heartbeat_token') }}
                  />
                ) : address}
              </div>
            </section>
            <section data-form-part="where">
              {beat ? (
                <p className={`border bg-white/[0.02] p-4 text-sm text-neutral-400 ${LINE}`} data-form-card="where">A heartbeat comes to Pulse, so it is not checked from anywhere. Its timing is set above.</p>
              ) : daily ? (
                <p className={`border bg-white/[0.02] p-4 text-sm text-neutral-400 ${LINE}`} data-form-card="where">Pulse reads the domain&apos;s expiry date once a day.</p>
              ) : (
                <div className={`space-y-4 border bg-white/[0.02] p-4 ${LINE}`} data-form-card="where">
                  <div>
                    <p className={HEAD}>How often</p>
                    <Switcher size="sm" aria-label="How often" options={EVERY} value={every} onChange={setEvery} />
                    {tooOften ? <LimitLine words={tooOften} /> : refusal?.field === 'check_interval_seconds' && (refusal.limit ? <LimitLine words={refusal.error} /> : <p className={ERROR}>{refusal.error}</p>)}
                  </div>
                  <div>
                    <p className={HEAD}>From where</p>
                    <div className="flex flex-wrap gap-2" data-form-places="">
                      {PLACES.map((p) => {
                        const on = places.includes(p.id)
                        return (
                          <button
                            key={p.id}
                            type="button"
                            aria-pressed={on}
                            onClick={() => togglePlace(p.id)}
                            className={cn(
                              'inline-flex h-9 items-center gap-2 border px-3 text-sm transition-colors duration-fast ease-apple focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange',
                              on ? 'border-white/40 bg-white/[0.04] text-white' : `${LINE} text-neutral-400 hover:border-white/20 hover:text-neutral-300`,
                            )}
                            data-form-place={p.id}
                          >
                            <CountryFlag alpha3={p.alpha3} />
                            {p.name}
                            {on && <Check weight="bold" className="h-3 w-3 text-brand-ink" aria-hidden="true" />}
                          </button>
                        )
                      })}
                    </div>
                    <p className="mt-2 text-xs text-neutral-500">
                      {places.length === 1 ? 'With one place, an outage counts when that place sees it.'
                        : places.length === 2 ? 'An outage counts when both places see it.'
                          : `An outage counts when at least two of the ${NUMBER_WORDS[places.length] ?? places.length} places see it.`}
                    </p>
                    {placesLimit ? <LimitLine words={placesLimit.words} plans={placesLimit.plans} /> : refusal?.field === 'places' && (refusal.limit ? <LimitLine words={refusal.error} /> : <p className={ERROR}>{refusal.error}</p>)}
                  </div>
                </div>
              )}
            </section>
            {!daily && (
              <section data-form-part="alerts">
                <p className={HEAD}>Alerts</p>
                <AlertsCard
                  state={alerts}
                  onChange={(s) => { setAlerts(s); setAlertErrors({}) }}
                  stored={storedAlerts}
                  siteId={siteId}
                  monitorId={(editing ?? added)?.id}
                  errors={alertErrors}
                  loadFailed={alertsLoadFailed}
                />
              </section>
            )}
          </div>
          <div className={`flex shrink-0 items-center gap-2 border-t px-6 py-3 ${LINE}`}>
            <div className="min-w-0 flex-1" aria-live="polite">
              {named && (named.limit ? <LimitLine words={named.error} /> : <p className="text-xs text-red-400">{named.error}</p>)}
            </div>
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="default" disabled={!ready} isLoading={saving} data-form-submit="">{editing || added ? 'Save' : <><Plus className="h-4 w-4" aria-hidden="true" />Add check</>}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
