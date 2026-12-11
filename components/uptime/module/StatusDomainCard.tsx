'use client'
// The status page on the site's own domain (beta uptime-module, phase 6 release step 3; owner rulings R25 and R41),
// the "Your own domain" part of the status page popup: the domain, then the record to add (a CNAME to
// domains.pulse.ciphera.net) and whether Pulse has connected it. From the lab's DomainCard in
// Pulse/docs/data/23-11-2026-uptime-page/lab/round/v10/StatusSetup.tsx (round 10, version 2).
//
// Connect and "Remove the domain" save at once and keep the popup open (as a new webhook's save does, R52), so the
// record to add is on screen the moment Pulse starts looking for it. Pulse itself only looks: the connector (the
// pulse-status-domains job, the one holder of the Bunny key) adds the hostname and its certificate within two minutes
// of finding the record. "Check now" asks whether the record is there now.
import { useEffect, useState } from 'react'
import { Copy, Globe } from '@phosphor-icons/react'
import { Button, Input } from '@ciphera-net/facet'
import { ApiError } from '@/lib/api/client'
import { STATUS_DOMAIN_TARGET, type UptimeStatusPageView } from '@/lib/api/statusPage'
import { cn } from '@/lib/utils'
import { INK } from './status'

const LINE = 'border-white/[0.08]'
const LABEL = 'mb-1 block text-xs font-medium text-neutral-400'
const CARD = `border bg-white/[0.02] p-4 ${LINE}`
const ERROR = 'ml-1 mt-1 text-xs font-medium text-destructive'

/** "Check now"'s answer, until the domain or the popup changes. */
type CheckResult = 'found' | 'missing' | 'failed'

const CHECK_LINES: Record<CheckResult, string> = {
  found: 'Pulse found the record. Your domain connects in a few minutes.',
  missing: "Pulse can't find the record yet. A new record can take a while to show up.",
  failed: "Couldn't check the record. Try again in a moment.",
}

/** A domain whose labels are too few to be a subdomain (shop.example): the hint shows while it is typed. */
function looksLikeRoot(name: string): boolean {
  const labels = name.split('.').filter(Boolean)
  return labels.length > 0 && labels.length < 3
}

/** The words the server refused a domain with, or the card's own for a failed save. */
function refusalOf(e: unknown): { field: string; error: string } {
  if (e instanceof ApiError && e.data && typeof e.data.error === 'string') return { field: typeof e.data.field === 'string' ? e.data.field : '', error: e.data.error }
  return { field: '', error: "Couldn't save the status page. Try again in a moment." }
}

export interface StatusDomainCardProps {
  /** The site's own domain, for the field's example. */
  siteDomain: string
  view: UptimeStatusPageView
  /** Saves the page with this domain ('' removes it). Throws the server's refusal. */
  onSave: (domain: string) => Promise<void>
  /** "Check now": whether Pulse finds the record now. */
  onCheck: () => Promise<boolean>
  /** A refusal on another of the page's fields, for the popup to show. */
  onOtherRefusal: (r: { field: string; error: string }) => void
}

export function StatusDomainCard({ siteDomain, view, onSave, onCheck, onOtherRefusal }: StatusDomainCardProps) {
  const saved = view.page.domain ?? null
  const state = saved ? (view.page.domain_state ?? 'waiting') : 'none'
  const [text, setText] = useState('')
  const [busy, setBusy] = useState<'save' | 'check' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [check, setCheck] = useState<CheckResult | null>(null)
  useEffect(() => {
    setText('')
    setError(null)
    setCheck(null)
  }, [saved])

  const name = text.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/\.$/, '')
  const root = !saved && looksLikeRoot(name)
  const example = `status.${siteDomain.replace(/^www\./, '')}`
  const live = state === 'live'
  // * Check now while the domain waits for its record (R59's lines are for that state). A refused certificate means
  // * Pulse found the record already, so there it would only promise a connection the next try may not make.
  const waiting = state === 'waiting'

  const save = async (domain: string) => {
    setBusy('save')
    setError(null)
    try {
      await onSave(domain)
    } catch (e) {
      const r = refusalOf(e)
      if (r.field === 'domain' || r.field === '') setError(r.error)
      else onOtherRefusal(r)
    } finally {
      setBusy(null)
    }
  }
  const lookNow = async () => {
    setBusy('check')
    setCheck(null)
    try {
      setCheck((await onCheck()) ? 'found' : 'missing')
    } catch {
      setCheck('failed')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className={cn(CARD, 'space-y-3')} data-status-card="domain">
      <div>
        <label htmlFor="status-domain" className={LABEL}>Domain</label>
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <Input
              id="status-domain"
              value={saved ?? text}
              onChange={(e) => { setText(e.target.value); setError(null) }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (!saved && name && !root && !busy) void save(name) } }}
              placeholder={example}
              icon={<Globe className="h-4 w-4" aria-hidden="true" />}
              className="pl-10"
              readOnly={!!saved}
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          {!saved && (
            <Button type="button" variant="secondary" className="shrink-0" disabled={!name || root || !!busy} isLoading={busy === 'save'} onClick={() => void save(name)} data-status-connect="">
              Connect
            </Button>
          )}
        </div>
        {root && <p className={ERROR} data-status-domain-root="">Use a subdomain, such as status.{name}.</p>}
        {error && <p className={ERROR} data-status-domain-error="">{error}</p>}
      </div>
      {!saved && !root && <p className="text-xs text-neutral-500">Show the page on a domain of yours, such as status.yourshop.com. Pulse gets the certificate for it.</p>}
      {saved && (
        <>
          <div>
            <p className={LABEL}>Add this record where your domain&apos;s DNS is managed</p>
            <div className="border border-border text-sm" data-status-record="">
              <div className="grid grid-cols-[72px_minmax(0,1fr)_minmax(0,2fr)] gap-3 border-b border-border px-3 py-1.5 text-xs text-neutral-500"><span>Type</span><span>Name</span><span>Value</span></div>
              <div className="grid grid-cols-[72px_minmax(0,1fr)_minmax(0,2fr)] items-center gap-3 px-3 py-2">
                <span className="font-mono text-[13px] text-neutral-300">CNAME</span>
                <span className="truncate font-mono text-[13px] text-neutral-300" data-status-record-name="">{view.domain_record_name || saved.split('.').slice(0, -2).join('.')}</span>
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-mono text-[13px] text-neutral-300" data-status-record-value="">{view.domain_target || STATUS_DOMAIN_TARGET}</span>
                  <button type="button" aria-label="Copy the value" onClick={() => { void navigator.clipboard?.writeText(view.domain_target || STATUS_DOMAIN_TARGET).catch(() => undefined) }} className="shrink-0 text-neutral-500 transition-colors duration-fast ease-apple hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"><Copy className="h-4 w-4" aria-hidden="true" /></button>
                </span>
              </div>
            </div>
          </div>
          <p className="flex items-start gap-2 text-sm" data-status-domain-state={state}>
            <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: live ? INK.up : state === 'failed' ? INK.down : INK.unseen }} aria-hidden="true" />
            {live
              ? <span className="text-neutral-300">Connected. Your page is at <span className="font-mono text-[13px] text-white">https://{saved}</span>, with its own certificate.</span>
              : state === 'failed'
                ? <span className="text-neutral-300">Pulse found the record but couldn&apos;t get a certificate for this domain. It tries again every 30 minutes.</span>
                : <span className="text-neutral-300">Waiting for the record. Pulse looks for it every few minutes.</span>}
          </p>
          {check && waiting && <p className="text-xs text-neutral-400" aria-live="polite" data-status-check-result={check}>{CHECK_LINES[check]}</p>}
          <div className="flex items-center gap-4">
            {waiting && (
              <Button type="button" variant="secondary" size="sm" disabled={!!busy} isLoading={busy === 'check'} onClick={() => void lookNow()} data-status-check-dns="">
                Check now
              </Button>
            )}
            <button
              type="button"
              disabled={!!busy}
              onClick={() => void save('')}
              className="text-sm text-neutral-400 transition-colors duration-fast ease-apple hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange disabled:text-neutral-600"
              data-status-domain-remove=""
            >
              Remove the domain
            </button>
          </div>
        </>
      )}
    </div>
  )
}
