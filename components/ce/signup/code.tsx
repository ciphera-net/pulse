'use client'

/**
 * The six boxes of a two-step code, from the Pulse sign-up page (id-frontend components/pulse-signup/code.tsx, its
 * CodeBoxes alone): two groups of three, a caret in the active box, a shake and a red line for a wrong code, green for
 * the right one. The digits are sent the moment the sixth is in. The Community Edition's sign-in asks its second step
 * in them, as Cloud's does.
 */

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { CODE_LENGTH, type CodeStatus } from './flow'
import { EASE, rise } from './motion'

export function CodeBoxes({
  status,
  message,
  onChange,
  onComplete,
  fill = false,
  centered = false,
}: {
  status: CodeStatus
  message: string
  onChange: () => void
  onComplete: (code: string) => void
  /** Boxes that share the column's whole width (the live page's way), instead of a fixed size. */
  fill?: boolean
  /** The line under the boxes in the middle, for a look whose headings are centred. */
  centered?: boolean
}) {
  const [chars, setChars] = useState<string[]>(() => Array.from({ length: CODE_LENGTH }, () => ''))
  const [active, setActive] = useState(-1)
  const charsRef = useRef(chars)
  const refs = useRef<(HTMLInputElement | null)[]>([])
  const statusId = useId()
  const disabled = status === 'checking' || status === 'success'

  const focusAt = useCallback((index: number) => {
    const el = refs.current[Math.max(0, Math.min(CODE_LENGTH - 1, index))]
    if (!el) return
    el.focus()
    el.select()
  }, [])

  const commit = useCallback(
    (next: string[]) => {
      charsRef.current = next
      setChars(next)
      onChange()
      if (next.every((c) => c !== '')) onComplete(next.join(''))
    },
    [onChange, onComplete],
  )

  const fillFrom = useCallback(
    (index: number, text: string) => {
      const incoming = text.replace(/\D/g, '')
      if (!incoming) return
      const next = [...charsRef.current]
      let cursor = index
      for (const c of incoming) {
        if (cursor >= CODE_LENGTH) break
        next[cursor] = c
        cursor += 1
      }
      commit(next)
      focusAt(cursor)
    },
    [commit, focusAt],
  )

  useEffect(() => {
    focusAt(0)
  }, [focusAt])

  // A wrong code keeps its digits, so one slipped digit can be fixed; the cursor goes back to the first box.
  const wasError = useRef(false)
  useEffect(() => {
    if (status === 'error' && !wasError.current) focusAt(0)
    wasError.current = status === 'error'
  }, [status, focusAt])

  const tone = status === 'error' ? 'text-red-400' : status === 'success' ? 'text-emerald-400' : 'text-neutral-500'

  return (
    <div className={fill ? 'flex w-full flex-col' : 'inline-flex flex-col'}>
      <div
        role="group"
        aria-label="Verification code"
        className={fill ? 'flex w-full gap-2' : 'flex gap-2'}
        style={status === 'error' ? { animation: `sf-shake 320ms ${EASE}` } : undefined}
      >
        {chars.map((char, i) => {
          const isActive = active === i && !disabled
          const box =
            status === 'error'
              ? 'border-red-500 shadow-[0_0_0_3px_rgba(239,68,68,0.18)]'
              : status === 'success'
                ? 'border-emerald-400'
                : isActive
                  ? 'border-brand-orange shadow-[0_0_0_3px_rgba(253,94,15,0.22)]'
                  : char
                    ? 'border-neutral-600'
                    : 'border-border'
          const size = fill ? 'h-16 min-w-0 flex-1' : 'h-14 w-11 sm:w-12'
          // When the browser fills the code in (a one-time code from Mail or Messages), Facet's base stylesheet paints the
          // field's own look instead of the browser's: the fill named here, no ink, and no letters while filled, since the
          // digit shown is the span below.
          return (
            <div key={i} className={`relative ${size} ${i === 3 ? 'ml-3' : ''}`}>
              <input
                ref={(el) => {
                  refs.current[i] = el
                }}
                value={char}
                disabled={disabled}
                type="text"
                inputMode="numeric"
                autoComplete={i === 0 ? 'one-time-code' : 'off'}
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                aria-label={`Verification code, digit ${i + 1} of ${CODE_LENGTH}`}
                aria-invalid={status === 'error' || undefined}
                aria-describedby={statusId}
                onChange={(e) => {
                  const previous = charsRef.current[i] ?? ''
                  const raw = e.currentTarget.value
                  const trimmed = raw.length > 1 && previous && raw.startsWith(previous) ? raw.slice(previous.length) : raw
                  const incoming = trimmed.replace(/\D/g, '')
                  if (incoming.length === 0) {
                    if (raw.length === 0 && previous) {
                      const next = [...charsRef.current]
                      next[i] = ''
                      commit(next)
                    }
                    return
                  }
                  if (incoming.length === 1) {
                    const next = [...charsRef.current]
                    next[i] = incoming
                    commit(next)
                    if (i < CODE_LENGTH - 1) focusAt(i + 1)
                    return
                  }
                  fillFrom(i, incoming)
                }}
                onKeyDown={(e) => {
                  const current = charsRef.current
                  if (e.key === 'Backspace') {
                    e.preventDefault()
                    const next = [...current]
                    if (current[i]) {
                      next[i] = ''
                      commit(next)
                    } else if (i > 0) {
                      next[i - 1] = ''
                      commit(next)
                      focusAt(i - 1)
                    }
                  } else if (e.key === 'Delete') {
                    e.preventDefault()
                    const next = [...current]
                    next[i] = ''
                    commit(next)
                  } else if (e.key === 'ArrowLeft') {
                    e.preventDefault()
                    focusAt(i - 1)
                  } else if (e.key === 'ArrowRight') {
                    e.preventDefault()
                    focusAt(i + 1)
                  } else if (e.key === 'Home') {
                    e.preventDefault()
                    focusAt(0)
                  } else if (e.key === 'End') {
                    e.preventDefault()
                    focusAt(CODE_LENGTH - 1)
                  }
                }}
                onPaste={(e) => {
                  e.preventDefault()
                  const text = e.clipboardData.getData('text').replace(/\D/g, '')
                  fillFrom(text.length >= CODE_LENGTH ? 0 : i, text)
                }}
                onFocus={(e) => {
                  e.currentTarget.select()
                  const firstEmpty = charsRef.current.findIndex((c) => c === '')
                  if (firstEmpty !== -1 && firstEmpty < i) {
                    focusAt(firstEmpty)
                    return
                  }
                  setActive(i)
                }}
                onBlur={(e) => {
                  const to = e.relatedTarget as HTMLInputElement | null
                  if (to && refs.current.includes(to)) return
                  setActive(-1)
                }}
                className={`h-full w-full rounded-none border bg-white/[0.04] text-center text-transparent caret-transparent outline-none transition-[background-color,border-color,box-shadow] duration-150 selection:bg-transparent disabled:opacity-60 [--field-fill:rgb(var(--white)/0.04)] [--field-ink:transparent] autofill:text-[0px] ${box}`}
              />
              <span aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center">
                {char ? (
                  <span
                    key={`${i}-${char}`}
                    className={`${fill ? 'text-2xl' : 'text-xl'} font-semibold tabular-nums text-white`}
                    style={{ animation: `sf-digit 220ms ${EASE}` }}
                  >
                    {char}
                  </span>
                ) : isActive ? (
                  <span className="block h-6 w-[1.5px] bg-neutral-200" style={{ animation: 'sf-caret 1.06s linear infinite' }} />
                ) : null}
              </span>
            </div>
          )
        })}
      </div>
      <p id={statusId} role="status" className={`mt-3 min-h-5 text-sm ${tone} ${centered ? 'text-center' : ''}`}>
        <span key={`${status}-${message}`} className="inline-block" style={rise(220)}>
          {message}
        </span>
      </p>
    </div>
  )
}
