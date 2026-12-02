'use client'

import Link from 'next/link'
import { CheckCircle, WarningCircle } from '@phosphor-icons/react'
import { LiveDot } from '@/components/dashboard/RealtimeOrb'
import { docsUrl } from '@/lib/docs'
import type { CheckLine } from './install-check'

const LINK = 'text-xs font-medium text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

const LINE_INK: Record<CheckLine['tone'], string> = {
  pass: 'text-primary',
  fail: 'text-destructive',
  waiting: 'text-muted-foreground',
}

const SETTINGS_FIX: Record<'script' | 'directives', string> = {
  script: 'Add the script →',
  directives: 'Add the directives →',
}

/**
 * One step of the install check: KitRow's state row, closer together (option B, 16-11-2026). Shared by Settings →
 * General → Tracking script and the dashboard's install banner (option A, 02-12-2026), so the two show the same rows.
 * `siteId` is needed only for the banner's links to Settings, which open on that site.
 */
export function CheckLineRow({ line, siteId }: { line: CheckLine; siteId?: string }) {
  return (
    <div data-install-check-step={line.key} data-tone={line.tone} className="flex items-start gap-3 py-2">
      <span className={`flex h-5 w-4 shrink-0 items-center justify-center [&_svg]:h-4 [&_svg]:w-4 ${LINE_INK[line.tone]}`}>
        {line.tone === 'pass' ? <CheckCircle weight="fill" /> : line.tone === 'fail' ? <WarningCircle weight="fill" /> : <LiveDot live={false} />}
      </span>
      <div className="min-w-0">
        <span className="block text-sm font-medium text-foreground">{line.label}</span>
        <p className="mt-0.5 max-w-[56ch] text-xs text-muted-foreground">
          {line.caption}
          {(line.fix === 'script' || line.fix === 'directives') && (
            <>
              {' '}
              <Link
                href="/settings/site/general"
                onClick={() => { if (siteId) sessionStorage.setItem('pulse_active_site', siteId) }}
                className={LINK}
              >
                {SETTINGS_FIX[line.fix]}
              </Link>
            </>
          )}
          {(line.fix === 'csp' || line.fix === 'troubleshooting') && (
            <>
              {' '}
              <a href={docsUrl(line.fix)} target="_blank" rel="noopener noreferrer" className={LINK}>
                How to fix it
              </a>
            </>
          )}
        </p>
      </div>
    </div>
  )
}
