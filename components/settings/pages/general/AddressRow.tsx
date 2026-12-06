'use client'

// The Address row of Settings, General, for the teams with the setup flow's beta (part 6; R10: a site's address can be
// changed until its first visit, then it is locked). The approved drawing (R57, R60) is the lab's
// Pulse/docs/data/02-12-2026-onboarding-flow-lab/lab/address.tsx: the Settings kit's row with Facet's `Input`, the
// address in it, no button in the row. A person types over it; once the typing stops Pulse looks at the address and
// says what it found under the box; the page's own save bar saves it (GeneralPage). After the first visit, and while
// something is connected to the address, the box is `disabled`, the grey every box of Settings has for a person who
// may not edit. Answers that refuse the change stand as the box's error line.
//
// Words the drawing has no state for come from the setup flow's own screens, for the copy round: a look-up that did
// not answer or did not look (components/setup-flow/AddSite.tsx), an empty box (the same page's line for text that is
// not an address), and the answers `same`, `invalid`, `pending_deletion` and a lock without its date
// (lib/setup/address-refusal.ts).
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import Link from 'next/link'
import { Input } from '@ciphera-net/facet'
import { Check } from '@phosphor-icons/react'
import { lookupSiteAddress, type SiteAddressAttachment, type SiteAddressChange, type SiteAddressLookup } from '@/lib/api/site-address'
import { LOCKED_LINE, attachedLine, refusalLine } from '@/lib/setup/address-refusal'
import { siteNameFor } from '@/lib/setup/add-site'
import { safeTimeZone } from '@/lib/utils/siteTime'
import { KitRow } from '@/components/settings/kit/Kit'
import { SiteFavicon } from '@/components/sites/SiteFavicon'

/** How long the typing has to have stopped before Pulse looks at the address (the drawing's half second). */
export const LOOK_AFTER_MS = 500

/**
 * How long the page waits for the team's betas once the site is in, before it is drawn without the beta's row. /me has
 * nearly always answered by then; one that has not is taken as off for this visit, so a failed read never holds the page.
 */
export const BETA_WAIT_MS = 1_500

/** Under an empty box at Save: the add-site page's line for text that is not an address. */
export const EMPTY_ADDRESS = 'Enter an address like example.com.'

/** Text worth a look while it is typed: no space, and a dot with something on each side. The rest is judged at Save. */
export function looksLikeAddress(text: string): boolean {
  return /^[^\s]+\.[^\s]+$/.test(text)
}

/** Where Pulse's look at the typed address stands. Each carries the text it is for. */
export type AddressLook =
  | { kind: 'looking'; typed: string }
  | { kind: 'answer'; typed: string; answer: SiteAddressLookup }
  /** The look-up call itself failed. Never a reason to stop: the change judges the address at Save. */
  | { kind: 'failed'; typed: string }

/** What keeps the address as it is for as long as the page is open, as the server answered it. */
export type AddressLock = { kind: 'locked' } | { kind: 'attached'; attached: SiteAddressAttachment[] }

/** The two answers that turn the box off (a first visit, something connected); null for every other. */
export function lockOf(answer: SiteAddressLookup | SiteAddressChange): AddressLock | null {
  if (answer.change === 'locked') return { kind: 'locked' }
  if (answer.change === 'attached') return { kind: 'attached', attached: answer.attached }
  return null
}

/** The box's error line for an answer that refuses the change, or null for one that does not refuse it here. */
export function refusalOf(answer: SiteAddressLookup | SiteAddressChange, saved: string, typed: string): string | null {
  if (answer.change === 'ok' || answer.change === 'locked' || answer.change === 'attached') return null
  return refusalLine(answer, saved, typed)
}

/**
 * Whether the page draws the beta's row: the team's answer, held for as long as the page is open, so the row never
 * comes or goes under a page that is already drawn. `null` while the answer is not known (the page waits in its
 * loading state), for BETA_WAIT_MS at most once `ready`: an answer that has not come by then is taken as off.
 */
export function useHeldBeta(flag: boolean | null, ready: boolean): boolean | null {
  const [held, setHeld] = useState<boolean | null>(flag)
  // Set while rendering (React's pattern for state that follows a value), so no frame comes between answer and hold.
  if (held === null && flag !== null) setHeld(flag)
  useEffect(() => {
    if (held !== null || !ready) return
    const wait = window.setTimeout(() => setHeld((h) => h ?? false), BETA_WAIT_MS)
    return () => window.clearTimeout(wait)
  }, [held, ready])
  return held
}

/**
 * Pulse's look at the typed address once the typing has stopped (LOOK_AFTER_MS): what a change to it would do, and
 * what is at the new address (pulse-backend `POST /sites/:id/address/lookup`; it changes nothing). Asked only while
 * the row is open, for trimmed text worth a look that is not the saved address; an answer for text the person has
 * typed over is dropped. It never holds up Save: the change judges the address again. An answer that locks the
 * address (a first visit, something connected) is also handed to `onLock`, which keeps it for the page.
 */
export function useAddressLook(siteId: string, typed: string, saved: string, open: boolean, onLock: (lock: AddressLock) => void): AddressLook | null {
  const [look, setLook] = useState<AddressLook | null>(null)
  const lockTo = useRef(onLock)
  useEffect(() => {
    lockTo.current = onLock
  })
  const wanted = open && typed !== saved && looksLikeAddress(typed)
  useEffect(() => {
    if (!wanted) return
    let current = true
    const timer = window.setTimeout(() => {
      setLook({ kind: 'looking', typed })
      lookupSiteAddress(siteId, typed).then(
        (answer) => {
          if (!current) return
          setLook({ kind: 'answer', typed, answer })
          const lock = lockOf(answer)
          if (lock) lockTo.current(lock)
        },
        () => {
          if (current) setLook({ kind: 'failed', typed })
        },
      )
    }, LOOK_AFTER_MS)
    return () => {
      current = false
      window.clearTimeout(timer)
    }
  }, [siteId, typed, wanted])
  return wanted && look?.typed === typed ? look : null
}

/**
 * Facet's Input draws its error line in a wrapper of its own, so the box is a new element each time that line comes or
 * goes, and here it changes while a person types (an answer arrives, a keystroke clears it). The new box takes the
 * focus back when the old one had it, with the caret where the typing left it.
 */
function useFocusKept(box: RefObject<HTMLInputElement | null>) {
  const focused = useRef(false)
  const caret = useRef<number | null>(null)
  const drawn = useRef<HTMLInputElement | null>(null)
  useLayoutEffect(() => {
    const el = box.current
    if (el === drawn.current) return
    const replaced = drawn.current !== null
    drawn.current = el
    if (!replaced || !el || !focused.current || el.disabled || document.activeElement === el) return
    el.focus()
    const at = caret.current ?? el.value.length
    el.setSelectionRange(at, at)
  })
  return {
    onFocus: () => {
      focused.current = true
    },
    // Read once the change is drawn: a blur that only took a replaced box away must not count as the person leaving.
    onBlur: () => {
      queueMicrotask(() => {
        focused.current = box.current !== null && document.activeElement === box.current
      })
    },
    typed: (el: HTMLInputElement) => {
      caret.current = el.selectionStart
    },
  }
}

// An inline link in a row's caption, as Settings, Privacy writes its own.
const LINK = 'text-foreground underline underline-offset-2'
// A line under the box. An address has no spaces, so a long one may break anywhere rather than run past the edge.
const LINE = 'text-xs text-muted-foreground [overflow-wrap:anywhere]'

/** The first visit's day in the site's own timezone, as the drawing writes it: 4 December 2026. */
function firstVisitDay(at: string, timezone: string | undefined): string {
  return new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: safeTimeZone(timezone) })
}

function AttachedCaption({ attached, domain }: { attached: SiteAddressAttachment[]; domain: string }) {
  const { before, after } = attachedLine(attached, domain)
  return (
    <>
      {before}
      <Link href="/settings/site/integrations" className={LINK} data-address-integrations="">
        Integrations
      </Link>
      {after}
    </>
  )
}

/** What Pulse says about the typed address, under the box: one line, and the colour only on a small mark. */
function Answer({ look }: { look: AddressLook | null }) {
  if (!look) return null
  if (look.kind === 'looking') {
    return (
      <p className={LINE} data-address-answer="looking">
        Looking at {look.typed}
      </p>
    )
  }
  if (look.kind === 'failed') {
    return (
      <p className={LINE} data-address-answer="failed">
        Pulse could not look at this address just now.
      </p>
    )
  }
  const { answer } = look
  if (answer.change !== 'ok') return null
  const seen = answer.look
  if (seen.status === 'found') {
    const name = siteNameFor(answer.host, seen.name)
    const runs = seen.platform ? `${answer.host} runs on ${seen.platform.name}` : answer.host
    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground" data-address-answer="found">
        <SiteFavicon domain={answer.host} name={name} size={14} />
        <span className="min-w-0 text-foreground [overflow-wrap:anywhere]">{name}</span>
        <span className="flex items-center gap-1">
          <Check weight="bold" className="h-3 w-3 text-primary" />
          Found
        </span>
        {runs !== name && <span className="min-w-0 [overflow-wrap:anywhere]">{runs}</span>}
      </div>
    )
  }
  if (seen.status === 'unreachable') {
    return (
      <p className={LINE} data-address-answer="unreachable">
        Pulse could not open {answer.host}. If the site is not live yet, you can still change to it.
      </p>
    )
  }
  return (
    <p className={LINE} data-address-answer="unchecked">
      Pulse could not look at this address just now.
    </p>
  )
}

export function AddressRow({
  saved,
  typed,
  onType,
  canEdit,
  firstVisitAt,
  timezone,
  lock,
  look,
  error,
}: {
  /** The address as saved. */
  saved: string
  /** The address in the page's draft, as typed. */
  typed: string
  onType: (value: string) => void
  /** The person may edit the site (sites.edit); without it the box is off like every other box of the page. */
  canEdit: boolean
  /** The site's first visit, when it is in: the address is locked from then on. */
  firstVisitAt: string | null
  /** The site's timezone, for the first visit's day. */
  timezone: string | undefined
  /** A lock the server answered (a first visit the page had not seen yet, something connected). */
  lock: AddressLock | null
  /** Pulse's look at the typed address, for the text now in the box. */
  look: AddressLook | null
  /** Why the typed address cannot be saved, for the text now in the box. */
  error: string | null
}) {
  const box = useRef<HTMLInputElement>(null)
  const keep = useFocusKept(box)
  const off = firstVisitAt !== null || lock !== null
  const line = off || look?.kind === 'looking' ? null : error
  const ok = !off && !line && look?.kind === 'answer' && look.answer.change === 'ok'
  const caption: ReactNode = firstVisitAt ? (
    `Locked since the first visit on ${firstVisitDay(firstVisitAt, timezone)}. Pulse counts visitors against this address.`
  ) : lock?.kind === 'locked' ? (
    LOCKED_LINE
  ) : lock?.kind === 'attached' ? (
    <AttachedCaption attached={lock.attached} domain={saved} />
  ) : (
    'You can change it until the first visit is counted.'
  )
  return (
    <KitRow label="Address" caption={caption} htmlFor="site-address">
      <div className="space-y-2" data-address-field="">
        <Input
          ref={box}
          id="site-address"
          value={off ? saved : typed}
          onChange={(e) => {
            keep.typed(e.target)
            onType(e.target.value)
          }}
          onFocus={keep.onFocus}
          onBlur={keep.onBlur}
          placeholder="yoursite.com"
          inputMode="url"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          disabled={!canEdit || off}
          error={line ?? undefined}
        />
        {!off && !line && <Answer look={look} />}
        {ok && <p className="text-xs text-muted-foreground">A script that carries this site&apos;s key keeps working after the change.</p>}
      </div>
    </KitRow>
  )
}
