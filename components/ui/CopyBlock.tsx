'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { CheckIcon, CopyIcon, toast } from '@ciphera-net/facet'
import { cn } from '@/lib/utils'

/**
 * Copy's own look: the header's Copy, and every action set beside it or in the block's foot "in Copy's own style"
 * (12 px medium grey words, a 14 px mark), so an action added to the block cannot drift from Copy.
 */
export const COPY_ACTION =
  'flex items-center gap-1.5 shrink-0 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer ease-apple'

/**
 * A block of text to paste somewhere else — a tracking snippet, a terminal command, a config
 * file — with a Copy button in its header. Extracted from the old install panel when the MCP page
 * (PULSE-54) became its second consumer, so the two could not drift apart.
 *
 * "Copied" is shown only once the clipboard write has RESOLVED. A browser that refuses the
 * clipboard gets an error toast asking the person to select the text themselves, instead of a
 * success message for a copy that never happened (the snippet block used to report success
 * unconditionally).
 */
export function CopyBlock({
  label,
  copyName,
  adornment,
  code,
  copiedToast,
  onCopy,
  actions,
  foot,
  labelWraps = false,
  className,
}: {
  /** The header's small caps label, e.g. "Terminal", "mcp.json", "Tracking script". */
  label: string
  /**
   * What the Copy button says it copies, to assistive technology. Defaults to the label; pass
   * something unique when two blocks on one page share a label (two "Terminal" steps).
   */
  copyName?: string
  /** Anything drawn after the label (the snippet block's tier badge). */
  adornment?: ReactNode
  /** The exact text copied, and shown. */
  code: string
  /** The success toast; omit for none. */
  copiedToast?: string
  /** Called after a successful copy (the snippet block records it). */
  onCopy?: () => void
  /**
   * Other actions drawn before Copy, in Copy's own style (the install step's "Email to developer"). Without them the
   * header is exactly what it always was.
   */
  actions?: ReactNode
  /**
   * Actions in the block's own foot, under its text and behind the header's hairline, in Copy's own style (step 8's
   * file: "Download as a patch" and "Copy the terminal command", R233). Without them the block ends at its text.
   */
  foot?: ReactNode
  /**
   * The label wraps onto more lines instead of being cut with an ellipsis: a file's path that must be read whole (a
   * monorepo's `apps/web/src/instrumentation-client.js` on a phone, the GitHub preview). Without it the label stays on
   * one line, as it always has.
   */
  labelWraps?: boolean
  className?: string
}) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  const copy = useCallback(async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable')
      await navigator.clipboard.writeText(code)
    } catch {
      toast.error("Couldn't copy. Select the text and copy it yourself.")
      return
    }
    setCopied(true)
    if (copiedToast) toast.success(copiedToast)
    onCopy?.()
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setCopied(false), 2000)
  }, [code, copiedToast, onCopy])

  const copyButton = (
    <button
      type="button"
      onClick={copy}
      aria-label={`Copy ${copyName ?? label}`}
      className={COPY_ACTION}
    >
      {copied ? (
        <>
          <CheckIcon className="w-3.5 h-3.5" />
          Copied
        </>
      ) : (
        <>
          <CopyIcon className="w-3.5 h-3.5" />
          Copy
        </>
      )}
      {/* The aria-label names the button, so the visible Copy/Copied swap is not read out;
          announce the outcome instead (the invite-link button's device). Empty until the
          write resolves, so a refused copy announces nothing but its error toast. */}
      <span aria-live="polite" className="sr-only">{copied ? `${copyName ?? label} copied` : ''}</span>
    </button>
  )

  return (
    <div className={cn('rounded-none border border-border bg-background', className)}>
      <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          {/* A plain string, never cn(): tailwind-merge reads text-micro-label and text-muted-foreground as one group. */}
          <span className={`text-micro-label uppercase text-muted-foreground ${labelWraps ? 'min-w-0 [overflow-wrap:anywhere]' : 'truncate'}`} data-copy-block-label="">
            {label}
          </span>
          {adornment}
        </div>
        {actions ? (
          // * ml-4 keeps the actions clear of the label's badge on a phone, where justify-between has no room left to
          // * spread (measured 29-11-2026 at 390 px: the badge touched the first action's icon).
          <div className="ml-4 flex items-center gap-4 shrink-0">
            {actions}
            {copyButton}
          </div>
        ) : (
          copyButton
        )}
      </div>
      <pre translate="no" className="px-4 py-4 text-[13px] leading-relaxed font-mono text-muted-foreground whitespace-pre-wrap break-words overflow-x-auto selection:bg-primary/30">
        {code}
      </pre>
      {foot && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-border px-4 py-2.5" data-copy-block-foot="">
          {foot}
        </div>
      )}
    </div>
  )
}
