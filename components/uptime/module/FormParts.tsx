'use client'
// Two parts the Uptime module's popups share (beta uptime-module): a row with a switch, as the add check form's alerts
// rows are, and a box of text to copy with Copy beside it, as the heartbeat address's field is (round 6). The status
// page popup (phase 6) and the maintenance popup's "On your site" card (R43) draw them.
import { useEffect, useState } from 'react'
import { Check, Copy } from '@phosphor-icons/react'
import { Button, Toggle } from '@ciphera-net/facet'
import { cn } from '@/lib/utils'

/** A row with a name, a line under it and a Toggle at its end. */
export function ToggleRow({ id, name, line, on, disabled, onChange }: { id: string; name: string; line?: string; on: boolean; disabled?: boolean; onChange: () => void }) {
  return (
    <div className="flex items-center gap-3" data-form-toggle={id}>
      <span className="min-w-0 flex-1">
        <span id={`toggle-${id}`} className="block text-sm text-neutral-300">{name}</span>
        {line && <span className="mt-0.5 block text-xs text-neutral-500">{line}</span>}
      </span>
      <Toggle checked={on} onChange={onChange} disabled={disabled} aria-labelledby={`toggle-${id}`} />
    </div>
  )
}

/** Text to copy, in mono (it is an address or code), with Copy beside it. */
export function CopyBox({ id, value, lines = 1 }: { id: string; value: string; lines?: 1 | 2 }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const t = window.setTimeout(() => setCopied(false), 1500)
    return () => window.clearTimeout(t)
  }, [copied])
  return (
    <div className="flex items-start gap-2">
      <code id={id} className={cn('flex min-w-0 flex-1 border border-border px-3 font-mono text-[13px] text-neutral-300', lines === 1 ? 'h-10 items-center truncate' : 'min-h-10 items-center whitespace-pre-wrap [overflow-wrap:anywhere] py-2.5 leading-relaxed')}>{value}</code>
      <Button type="button" variant="secondary" className="shrink-0 gap-1.5" onClick={() => { void navigator.clipboard?.writeText(value).then(() => setCopied(true), () => undefined) }} data-copy={id}>
        {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}{copied ? 'Copied' : 'Copy'}
      </Button>
    </div>
  )
}
