'use client'

import type { ReactNode } from 'react'
import { Spinner } from '@ciphera-net/facet'
import { cdnUrl } from '@/lib/cdn'

/**
 * The /connect page's own frame and its parts, shared by the two cards it draws: an assistant's consent
 * (`?request=<id>`, app/connect/page.tsx) and a WordPress site's connection (`?wordpress=<id>`,
 * components/connect/WordPressConnect.tsx). One narrow card on the dark ground, the marks above it, no app shell.
 */

export function PulseMark() {
  // eslint-disable-next-line @next/next/no-img-element -- the same CDN mark the sidebar renders
  return <img src={cdnUrl('/pulse_icon_no_margins.png')} alt="Pulse" className="h-9 w-9 shrink-0 object-contain" />
}

export function ConnectFrame({ mark, children }: { mark: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-neutral-950 p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-3">{mark}</div>
        <section className="rounded-none border border-border bg-card">{children}</section>
      </div>
    </div>
  )
}

/** While a request is read. */
export function ConnectLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-neutral-950">
      <div className="flex flex-col items-center gap-3">
        <Spinner className="h-6 w-6 text-neutral-500" />
        <p className="text-sm text-neutral-500">Loading the connection request&hellip;</p>
      </div>
    </div>
  )
}

/**
 * Leave for the address the SERVER built (the assistant's redirect, or the WordPress plugin's own admin page), the
 * only way either card ever leaves for another site. Refuses any scheme that is not http or https; false when it
 * did not leave.
 */
export function leaveFor(redirect: string): boolean {
  try {
    const u = new URL(redirect)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false
    window.location.assign(u.toString())
    return true
  } catch {
    return false
  }
}
