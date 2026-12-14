'use client'
// The maintenance notice as a visitor would see it (beta uptime-module, phase 5; round 8, R43): drawn by the notice's own
// drawing (tracker/noticeDraw.ts, which notice.js bundles), in place, so the preview is the notice. The times are the
// viewer's own, as a visitor sees them in theirs.
import { useEffect, useRef } from 'react'
import { drawNotice, type NoticeLook } from '@/tracker/noticeDraw'

export function NoticePreview({ startMs, endMs, text, link = false, look, now }: { startMs: number; endMs: number; text: string; link?: boolean; look: NoticeLook; now: number }) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // The preview draws the link (round 8's "Status page") without an address of its own: the popup goes nowhere.
    if (host.current) drawNotice(host.current, { startMs, endMs, text, now, statusUrl: link ? 'preview' : null }, { look, preview: true })
  }, [startMs, endMs, text, link, look, now])
  return <div ref={host} className="min-h-[44px]" data-maint-preview={look} />
}
