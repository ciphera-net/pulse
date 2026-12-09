'use client'
// The add check popup's Alerts part (beta uptime-module, phase 7; owner rulings R42, R46 to R48 of 09-12-2026): round 6's
// card (Pulse/docs/data/23-11-2026-uptime-page/lab/round/v6/CheckForm.tsx, Alerts): Email with who gets it, then Slack,
// Discord and Webhook, each a switch that opens its address field, and the line under them. The popup holds the state
// (CheckDialog saves the check, then these); this draws it.
//
// The lines beyond round 6 are R47's ("Phase 7's copy round" in Pulse/docs/plans/07-12-2026-uptime-module-build-plan.md):
// "Send a test" beside a saved destination and its answer, the address refusals, a webhook's secret once saved, and
// R48's "Another member" in the Email select when another member chose "Only me".
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Copy, DiscordLogo, EnvelopeSimple, SlackLogo, WebhooksLogo } from '@phosphor-icons/react'
import { Button, Input, Toggle, toast } from '@ciphera-net/facet'
import Select from '@/components/ui/select'
import { ApiError } from '@/lib/api/client'
import {
  alertAddressRefusal, alertTestLine, testUptimeAlert, UPTIME_ALERT_KINDS, UPTIME_ALERT_NAMES,
  type UptimeAlertKind, type UptimeAlerts, type UptimeAlertsInput,
} from '@/lib/api/uptime'
import { cn } from '@/lib/utils'

const LINE = 'border-white/[0.08]'
const ICON = 'h-4 w-4 shrink-0'
const ERROR = 'mt-1.5 text-xs text-red-400'
/** The gap a destination waits between two tests (the server's own throttle is five seconds a check and destination). */
const TEST_GAP_MS = 5000

/** Who gets the emails, as round 6 drew the select. */
const WHO = [
  { value: 'team', label: 'Everyone on the team' },
  { value: 'admins', label: "The team's admins" },
  { value: 'me', label: 'Only me' },
]
/** R48: another member chose "Only me". Kept as the reader found it, never offered otherwise. */
const ANOTHER = { value: 'member', label: 'Another member' }

const PLACEHOLDERS: Record<UptimeAlertKind, string> = {
  slack: 'https://hooks.slack.com/services/T000/B000/XXXX',
  discord: 'https://discord.com/api/webhooks/0000/XXXX',
  webhook: 'https://example.com/uptime-hook',
}
const ICONS: Record<UptimeAlertKind, ReactNode> = {
  slack: <SlackLogo className={ICON} />,
  discord: <DiscordLogo className={ICON} />,
  webhook: <WebhooksLogo className={ICON} />,
}

export type AlertsEmail = 'team' | 'admins' | 'me' | 'member'

/** The Alerts part as the popup holds it. An address is what is typed; '' keeps a stored one. */
export interface AlertsState {
  emailOn: boolean
  email: AlertsEmail
  on: Record<UptimeAlertKind, boolean>
  address: Record<UptimeAlertKind, string>
}

/** The state a check's stored alerts open with, or a new check's (email to the team, no destination). */
export function alertsStateOf(a: UptimeAlerts | null): AlertsState {
  const on = { slack: false, discord: false, webhook: false }
  const address = { slack: '', discord: '', webhook: '' }
  for (const k of UPTIME_ALERT_KINDS) {
    const d = a?.[k]
    if (d) {
      on[k] = d.on
      address[k] = d.address
    }
  }
  const email = a?.email ?? 'team'
  return { emailOn: email !== 'off', email: email === 'off' ? 'team' : email, on, address }
}

/**
 * What to save, from the state and what the server held (null for a new check): null when nothing changed. A
 * destination switched off with nothing stored is left out; one switched on sends its address when it is new.
 */
export function alertsInputOf(s: AlertsState, stored: UptimeAlerts | null): UptimeAlertsInput | null {
  const input: UptimeAlertsInput = {}
  const email = s.emailOn ? s.email : 'off'
  if (email !== (stored?.email ?? 'team')) input.email = email
  for (const k of UPTIME_ALERT_KINDS) {
    const was = stored?.[k] ?? null
    const typed = s.address[k].trim()
    if (!was) {
      if (s.on[k] && typed !== '') input[k] = { on: true, address: typed }
      continue
    }
    const changed = typed !== '' && typed !== was.address
    if (changed || s.on[k] !== was.on) input[k] = changed ? { on: s.on[k], address: typed } : { on: s.on[k] }
  }
  return Object.keys(input).length > 0 ? input : null
}

/** The first problem the state has before a save: a destination switched on with no address or a wrong one. */
export function alertsRefusal(s: AlertsState): { kind: UptimeAlertKind; error: string } | null {
  for (const k of UPTIME_ALERT_KINDS) {
    if (!s.on[k]) continue
    const error = alertAddressRefusal(k, s.address[k])
    if (error) return { kind: k, error }
  }
  return null
}

/** A webhook's secret with Copy (R47), as the heartbeat's address is drawn: "Copied" only once the clipboard took it. */
function SecretBox({ secret }: { secret: string }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  const copy = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable')
      await navigator.clipboard.writeText(secret)
    } catch {
      toast.error("Couldn't copy. Select the secret and copy it yourself.")
      return
    }
    setCopied(true)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setCopied(false), 2000)
  }
  return (
    <div className="mt-2.5" data-form-alert-secret="">
      <p className="mb-1 text-xs text-neutral-500">Pulse signs every call with this secret.</p>
      <div className="flex items-center gap-2">
        <code className="flex h-10 min-w-0 flex-1 select-all items-center truncate border border-border px-3 font-mono text-[13px] text-neutral-300">{secret}</code>
        <Button type="button" variant="secondary" className="shrink-0 gap-1.5" onClick={() => void copy()} aria-label="Copy the secret">
          {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <span aria-live="polite" className="sr-only">{copied ? 'Secret copied' : ''}</span>
    </div>
  )
}

/** "Send a test" beside a saved destination, and its answer's line (R47). */
function SendTest({ siteId, monitorId, kind, address }: { siteId: string; monitorId: string; kind: UptimeAlertKind; address: string | undefined }) {
  const [line, setLine] = useState<{ words: string; ok: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [resting, setResting] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  const send = async () => {
    setBusy(true)
    setLine(null)
    try {
      const r = await testUptimeAlert(siteId, monitorId, kind, address)
      setLine({ words: alertTestLine(kind, r), ok: r.sent })
    } catch (e) {
      const words = e instanceof ApiError && e.data && typeof e.data.error === 'string' ? e.data.error : 'Pulse could not reach this address.'
      setLine({ words, ok: false })
    } finally {
      setBusy(false)
      setResting(true)
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => setResting(false), TEST_GAP_MS)
    }
  }
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
      <Button type="button" variant="secondary" size="sm" onClick={() => void send()} isLoading={busy} disabled={busy || resting} data-form-alert-test={kind}>Send a test</Button>
      <span aria-live="polite" className={cn('text-xs', line?.ok ? 'text-neutral-400' : 'text-red-400')} data-form-alert-test-line={kind}>{line?.words ?? ''}</span>
    </div>
  )
}

export interface AlertsCardProps {
  state: AlertsState
  onChange: (s: AlertsState) => void
  /** What the server holds for the check being edited; null for a new check, undefined while it loads. */
  stored: UptimeAlerts | null | undefined
  /** The check being edited (its tests go to it); none for a new check, which has no test until it is saved. */
  siteId: string
  monitorId?: string
  /** The server's or the popup's refusal, by destination ('email' for the email choice). */
  errors: Partial<Record<UptimeAlertKind | 'email', string>>
  /** The stored alerts could not be read: nothing can be changed until they are. */
  loadFailed?: boolean
}

export function AlertsCard({ state, onChange, stored, siteId, monitorId, errors, loadFailed = false }: AlertsCardProps) {
  const loading = stored === undefined && !loadFailed
  const set = (patch: Partial<AlertsState>) => onChange({ ...state, ...patch })
  const who = state.email === 'member' ? [...WHO, ANOTHER] : WHO
  const rows: { id: UptimeAlertKind | 'email'; name: string; icon: ReactNode; on: boolean; toggle: () => void; field: ReactNode }[] = [
    {
      id: 'email', name: 'Email', icon: <EnvelopeSimple className={ICON} />, on: state.emailOn,
      toggle: () => set({ emailOn: !state.emailOn }),
      field: <Select id="alert-email-who" variant="input" fullWidth value={state.email} onChange={(v) => set({ email: v as AlertsEmail })} options={who} />,
    },
    ...UPTIME_ALERT_KINDS.map((k) => {
      const saved = stored?.[k] ?? null
      const typed = state.address[k].trim()
      // A test goes to the address as saved; a webhook's call is signed with its saved secret, so it needs both.
      const unchanged = !!saved && (typed === '' || typed === saved.address)
      return {
        id: k, name: UPTIME_ALERT_NAMES[k], icon: ICONS[k], on: state.on[k],
        toggle: () => set({ on: { ...state.on, [k]: !state.on[k] } }),
        field: (
          <>
            <Input
              id={`alert-${k}-address`}
              aria-label={k === 'webhook' ? 'Webhook address' : `${UPTIME_ALERT_NAMES[k]} webhook address`}
              value={state.address[k]}
              onChange={(e) => set({ address: { ...state.address, [k]: e.target.value } })}
              placeholder={PLACEHOLDERS[k]}
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={!!errors[k]}
            />
            {errors[k] && <p className={ERROR} data-form-alert-error={k}>{errors[k]}</p>}
            {monitorId && unchanged && <SendTest siteId={siteId} monitorId={monitorId} kind={k} address={undefined} />}
            {monitorId && !unchanged && k !== 'webhook' && typed !== '' && !alertAddressRefusal(k, typed) && (
              <SendTest siteId={siteId} monitorId={monitorId} kind={k} address={typed} />
            )}
            {k === 'webhook' && unchanged && saved?.secret && <SecretBox secret={saved.secret} />}
          </>
        ),
      }
    }),
  ]
  return (
    <div className={cn('border bg-white/[0.02]', LINE, loading && 'opacity-60')} data-form-card="alerts" aria-busy={loading || undefined}>
      {rows.map((r, i) => (
        <div key={r.id} className={cn('px-4 py-3', i > 0 && `border-t ${LINE}`)} data-form-alert={r.id}>
          <div className="flex items-center gap-3">
            <span className="text-neutral-500" aria-hidden="true">{r.icon}</span>
            <span id={`alert-${r.id}`} className="flex-1 text-sm text-neutral-300">{r.name}</span>
            <Toggle checked={r.on} onChange={r.toggle} aria-labelledby={`alert-${r.id}`} disabled={loading || loadFailed} />
          </div>
          {r.on && <div className="mt-2.5 ps-7">{r.field}</div>}
          {r.id === 'email' && errors.email && <p className={cn(ERROR, 'ps-7')}>{errors.email}</p>}
        </div>
      ))}
      <p className={`border-t px-4 py-3 text-xs text-neutral-500 ${LINE}`}>
        {loadFailed ? "Couldn't load the alerts. Try again in a moment." : 'Pulse alerts once when a check goes down and once when it comes back up.'}
      </p>
    </div>
  )
}
