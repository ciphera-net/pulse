'use client'
// What the checker saw on the check that opened an incident (beta uptime-module, phase 2; rulings R17, R23, R24):
// the request's steps as the timeline round 9 picked (R24, "line": each step's bar starts where the one before ended,
// on a time axis; the failed step in Pulse's down colour with what went wrong in its place), and, when an answer came
// back, the raw answer behind "Show the raw answer" (R17: words first, never the raw answer). From the lab's round 9
// (Pulse/docs/data/23-11-2026-uptime-page/lab/round/v9/Timing.tsx) and round 7 (v7/IncidentView.tsx). When an answer
// came back and the runner drew the page (pulse-backend performance.IncidentPictures, at most one an hour for a check),
// round 7's picture stands where the steps were, and the steps join the raw answer behind its toggle.
//
// The steps are what pulse-backend internal/uptime/seen.go measures; the greys are the themed neutrals, so the failed
// step's coral is the only colour.
import { useState } from 'react'
import { CaretRight } from '@phosphor-icons/react'
import { fmtMs } from '@/components/uptime/uptimeMetrics'
import type { UptimeCheckSeen, UptimeStepName } from '@/lib/api/uptime'
import { cn } from '@/lib/utils'
import { INK } from './status'

const LINE = 'border-white/[0.08]'

/** Each step's name, as round 9 drew them. */
export const STEP_LABEL: Record<UptimeStepName, string> = {
  dns: 'DNS lookup',
  connect: 'Connecting',
  tls: 'TLS handshake',
  wait: 'First byte',
  download: 'Download',
}

export interface StepPart { step: UptimeStepName; label: string; ms: number; start: number; failed: boolean; note: string | null }

const timedOut = (error: string) => /deadline|timeout|timed out/i.test(error)

/** What went wrong at the failed step, in the words round 9 drew ("no answer in 30 s"). Pure. */
export function failedNote(step: UptimeStepName, error: string | null, timeoutSeconds: number): string {
  const err = error ?? ''
  switch (step) {
    case 'dns':
      return 'the name did not resolve'
    case 'connect':
      if (/does not point to a public address/i.test(err)) return 'not a public address'
      return /refused/i.test(err) ? 'the server refused the connection' : 'could not connect'
    case 'tls':
      return 'the handshake failed'
    case 'wait':
      return timedOut(err) ? `no answer in ${timeoutSeconds} s` : 'the connection broke'
    case 'download':
      return 'the answer stopped arriving'
  }
}

/** The steps laid end to end: where each starts on the request's time axis, and the request's whole length. Pure. */
export function partsOf(seen: Pick<UptimeCheckSeen, 'steps'>, error: string | null, timeoutSeconds: number): { parts: StepPart[]; total: number } {
  let at = 0
  const parts = seen.steps.map((s) => {
    const part: StepPart = {
      step: s.step,
      label: STEP_LABEL[s.step] ?? s.step,
      ms: Math.max(0, s.ms),
      start: at,
      failed: !!s.failed,
      note: s.failed ? failedNote(s.step, error, timeoutSeconds) : null,
    }
    at += part.ms
    return part
  })
  return { parts, total: at }
}

/** The line under the steps: how long the request took, or how it ended. Pure. */
export function summaryOf(parts: StepPart[], total: number, error: string | null, timeoutSeconds: number): string {
  const failed = parts.find((p) => p.failed)
  if (failed?.step === 'wait' && timedOut(error ?? '')) return `Pulse stopped waiting after ${timeoutSeconds} seconds.`
  if (failed?.step === 'connect' && /refused/i.test(error ?? '')) return `The server refused the connection after ${fmtMs(total)}.`
  if (failed) return `The request stopped after ${fmtMs(total)}.`
  return `The request took ${fmtMs(total)} from start to end.`
}

/** The steps as round 9's timeline: each bar starts where the one before ended, on one time axis. */
export function StepsTimeline({ seen, error, timeoutSeconds }: { seen: Pick<UptimeCheckSeen, 'steps'>; error: string | null; timeoutSeconds: number }) {
  const { parts, total } = partsOf(seen, error, timeoutSeconds)
  if (parts.length === 0) return null
  const NAME = 'w-24 shrink-0 sm:w-28'
  const VALUE = 'w-28 shrink-0 text-right sm:w-40'
  return (
    <div data-timing="line">
      {parts.map((p) => {
        const left = total > 0 ? (p.start / total) * 100 : 0
        const width = total > 0 ? Math.max(0.8, (p.ms / total) * 100) : 0.8
        return (
          <div key={p.step} className="flex h-8 items-center gap-3 text-sm" data-timing-step={p.step} data-timing-failed={p.failed ? '' : undefined}>
            <span className={cn(NAME, 'truncate text-neutral-300')}>{p.label}</span>
            <span className="relative h-2.5 min-w-0 flex-1" aria-hidden="true">
              <span
                className={cn('absolute inset-y-0', !p.failed && 'bg-neutral-400')}
                style={{ left: `${Math.min(left, 99.2)}%`, width: `${width}%`, ...(p.failed ? { background: INK.down } : {}) }}
              />
            </span>
            <span className={cn(VALUE, 'truncate tabular-nums', !p.failed && 'text-neutral-400')} style={p.failed ? { color: INK.down } : undefined}>
              {p.failed ? p.note : fmtMs(p.ms)}
            </span>
          </div>
        )
      })}
      <div className="flex items-center gap-3">
        <span className={NAME} />
        <div className="min-w-0 flex-1 border-t border-white/[0.12] pt-1">
          <div className="flex justify-between text-xs tabular-nums text-neutral-500"><span>0 ms</span><span>{fmtMs(total)}</span></div>
        </div>
        <span className={VALUE} />
      </div>
      <p className="mt-3 text-xs text-neutral-500" data-timing-summary="">{summaryOf(parts, total, error, timeoutSeconds)}</p>
    </div>
  )
}

/** The answer as the checker received it: the status line, the headers, the start of the body. */
function RawAnswer({ seen }: { seen: UptimeCheckSeen }) {
  return (
    <div className={`mt-3 border-t pt-3 ${LINE}`} data-seen="answer">
      <div className="font-mono text-[12.5px] leading-relaxed">
        {seen.status_line && <p className="text-white">{seen.status_line}</p>}
        {(seen.headers ?? []).map(([k, v], i) => (
          <p key={`${k}-${i}`} className="truncate"><span className="text-neutral-500">{k}:</span> <span className="text-neutral-300">{v}</span></p>
        ))}
        {seen.body ? <pre className="mt-3 whitespace-pre-wrap break-all text-neutral-400">{seen.body}</pre> : null}
      </div>
      {seen.body_cut && <p className="mt-2 text-xs text-neutral-500" data-seen-cut="">Pulse keeps the first 2 KB of an answer.</p>}
    </div>
  )
}

/**
 * The page the checker got, as the runner drew it just after the check (round 7): a frame with the address and where
 * and when, the top of the page inside (the picture is the desktop view, 1350 px wide, scaled to the frame).
 */
function Picture({ src, width, height, address, caption }: { src: string; width: number | null; height: number | null; address: string; caption: string }) {
  return (
    <figure className={`flex h-[240px] flex-col border ${LINE}`} data-seen-picture="">
      <figcaption className={`flex items-center gap-3 border-b px-3 py-1.5 text-xs text-neutral-500 ${LINE}`}>
        <span className="min-w-0 truncate font-mono" translate="no">{address}</span>
        <span className="ms-auto shrink-0">{caption}</span>
      </figcaption>
      <div className="relative min-h-0 flex-1 overflow-hidden bg-white">
        {/* eslint-disable-next-line @next/next/no-img-element -- a data URL the server sends; next/image adds nothing here */}
        <img src={src} alt="The page the checker got when the incident began" width={width ?? undefined} height={height ?? undefined} className="block h-auto w-full" />
      </div>
    </figure>
  )
}

/**
 * Under the plain sentence: the picture of the page the checker got when there is one, else the steps; for an answer,
 * the raw answer behind its toggle (with the steps, when the picture stands in their place). When nothing came back the
 * steps are all there is to see. `address` and `caption` (where and when: "Geneva, 14:02") frame the picture.
 */
export function SeenDetails({ seen, error, timeoutSeconds, address, caption }: { seen: UptimeCheckSeen; error: string | null; timeoutSeconds: number; address: string; caption: string }) {
  const [raw, setRaw] = useState(false)
  const answered = seen.status_line != null
  // Round 7: the picture of the page it got; when nothing came back, the request's steps up to where it stopped.
  const picture = answered && seen.picture ? seen.picture : null
  const steps = <StepsTimeline seen={seen} error={error} timeoutSeconds={timeoutSeconds} />
  return (
    <div className="mt-3" data-seen-details="">
      {picture ? <Picture src={picture} width={seen.picture_width ?? null} height={seen.picture_height ?? null} address={address} caption={caption} /> : steps}
      {answered && (
        <>
          <button
            type="button"
            onClick={() => setRaw((v) => !v)}
            aria-expanded={raw}
            className="mt-3 inline-flex items-center gap-1.5 text-sm text-neutral-400 transition-colors duration-fast ease-apple hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
            data-seen-raw-toggle=""
          >
            <CaretRight weight="bold" className={cn('h-3 w-3 transition-transform duration-fast ease-apple', raw && 'rotate-90')} aria-hidden="true" />
            {raw ? 'Hide the raw answer' : 'Show the raw answer'}
          </button>
          {raw && <RawAnswer seen={seen} />}
          {raw && picture && <div className={`mt-3 border-t pt-3 ${LINE}`} data-seen-steps="">{steps}</div>}
        </>
      )}
    </div>
  )
}
