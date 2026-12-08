'use client'

// "How did you hear about Pulse?" as the approved board drew it (H2 with icons; rulings R172 to R176; the drawing and its
// harness: Pulse/docs/data/08-12-2026-how-did-you-hear-mocks/). One short screen before the setup's first question,
// drawn as that question's own page is (QuestionScreen): the same ground, header and glass sheet at the same width, the
// foot scene with the person's site, and in the sheet the question alone. The eight answers are the phone question's
// rows with an icon at their start in the route cards' tile, two columns from `sm` and one on a phone; "Skip" is the
// phone question's quiet way on, and the one way past: the header's "Go to the dashboard" is not drawn here.
//
// On a phone the rows are a step lower than the wide sheet's (R176), so the title, every answer and "Skip" show in a
// 390 by 844 window without scrolling (with the wide sheet's rows the sheet was 816 px from the header's foot).
//
// The words are R173's. Which team is asked, and the write, live in heard-from.ts; the setup (SetupFlowPage) records the
// answer and counts it, and this screen says thanks before the setup goes on.
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Button, InputGroup, InputGroupAddon, InputGroupInput } from '@ciphera-net/facet'
import { BookOpen, DotsThree, Megaphone, Users } from '@phosphor-icons/react'
import type { HeardFromAnswer } from '@/lib/api/organization'
import { brandIcon } from '@/lib/utils/brandIcon'
import type { FlowSite } from './data'
import { HEARD_FROM_OTHER_MAX, otherWords } from './heard-from'
import { fade, lift } from './motion'
import { ICON_INK, RouteIcon } from './routes'
import { FootScene, GLASS_SURFACE, Ground, PANE, SHEET_SHADOW } from './scene'
import { PHONE_CHOICE, SceneHeader, TILE } from './screens'

/** The screen's words (R173), each exactly as ruled. */
export const HEARD_FROM_WORDS = {
  title: 'How did you hear about Pulse?',
  line: 'It helps us see what brings people to Pulse.',
  thanks: 'Thanks for telling us.',
  placeholder: 'Where was it? (optional)',
  done: 'Done',
  skip: 'Skip',
} as const

/** How long the thanks stands before the setup goes on. */
export const THANKS_MS = 1500

/** A brand's mark as the dashboard's Referrers block draws it (Sources.tsx): its own colours, in its 20 px slot. */
function Brand({ slug }: { slug: string }) {
  return <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center">{brandIcon(slug, '')}</span>
}

/** One of the app's icons in the route cards' ink, as RouteIcon stands its own. */
function Ink({ children }: { children: ReactNode }) {
  return <span className={`contents ${ICON_INK}`}>{children}</span>
}

/**
 * The eight answers in the ruled order (R167, R173), each with its icon (R172, R175): Google's, X's and LinkedIn's marks
 * from the Referrers block; the app's own icons for the rest ("Google ad" a megaphone, never the G; the assistant the
 * setup's own sparkle).
 */
export const HEARD_FROM_ANSWERS: { value: HeardFromAnswer; label: string; icon: ReactNode }[] = [
  { value: 'google_search', label: 'Google search', icon: <Brand slug="google" /> },
  { value: 'google_ad', label: 'Google ad', icon: <Ink><Megaphone weight="fill" /></Ink> },
  { value: 'x', label: 'X', icon: <Brand slug="x" /> },
  { value: 'linkedin', label: 'LinkedIn', icon: <Brand slug="linkedin" /> },
  { value: 'friend', label: 'Friend or colleague', icon: <Ink><Users weight="fill" /></Ink> },
  { value: 'directory', label: 'A directory', icon: <Ink><BookOpen weight="fill" /></Ink> },
  { value: 'ai_assistant', label: 'An AI assistant', icon: <RouteIcon route="assistant" platform={null} /> },
  { value: 'other', label: 'Other', icon: <Ink><DotsThree weight="bold" /></Ink> },
]

// The title: the question's own type, one size down on a phone as the phone's sheet sets it (R120).
const TITLE = 'text-balance font-display text-[1.5rem] font-semibold leading-[1.08] tracking-[-0.03em] text-white sm:text-[2.25rem] sm:leading-[1.06]'
// An answer: the phone question's row with the route card's tile at its start, a step lower on a phone (R176), its
// hairline lighter once it is the one chosen (the plan sheet's own picked hairline, PlanSheet box(on)).
const ROW = `${PHONE_CHOICE} ${PANE} max-sm:py-2 disabled:pointer-events-none`
const PICKED = '!border-white/[0.28]'
// "Skip": the phone question's quiet way on ("Go on here").
const SKIP = 'mt-3 block w-full py-3 text-center text-sm text-neutral-400 underline-offset-4 hover:text-white hover:underline sm:mt-5'

export function HeardFromScreen({
  site,
  onAnswer,
  onSkip,
  onDone,
}: {
  site: FlowSite
  /** The first answer chosen (Other: once its "Done" is pressed, with the words typed, if any). Called once. */
  onAnswer: (answer: HeardFromAnswer, other?: string) => void
  /** "Skip": the setup goes on at once. */
  onSkip: () => void
  /** After an answer, once the thanks has stood: the setup goes on. */
  onDone: () => void
}) {
  const titleId = useId()
  const fieldId = useId()
  const [picked, setPicked] = useState<HeardFromAnswer | null>(null)
  const [otherOpen, setOtherOpen] = useState(false)
  const [typed, setTyped] = useState('')
  // The first click is final (R166): one answer leaves this screen, whatever else is pressed after it.
  const sent = useRef(false)
  const answered = picked !== null

  useEffect(() => {
    if (!answered) return
    const timer = setTimeout(onDone, THANKS_MS)
    return () => clearTimeout(timer)
  }, [answered, onDone])

  const answer = (value: HeardFromAnswer, other?: string) => {
    if (sent.current) return
    sent.current = true
    setPicked(value)
    onAnswer(value, other)
  }
  const skip = () => {
    if (sent.current) return
    sent.current = true
    onSkip()
  }
  const submitOther = (e: FormEvent) => {
    e.preventDefault()
    answer('other', otherWords(typed))
  }

  return (
    <Ground>
      <SceneHeader />
      <main className="relative z-10 flex flex-1 flex-col px-4 pb-24 sm:px-10 lg:pb-16">
        <div className="lg:flex lg:flex-1 lg:flex-col lg:justify-center" style={lift(420)}>
          <div className={`mx-auto w-full max-w-[560px] px-5 pb-5 pt-6 sm:px-8 sm:pb-8 sm:pt-9 ${GLASS_SURFACE} ${SHEET_SHADOW}`} data-heard-from="">
            <div className="text-center">
              <h1 id={titleId} className={TITLE}>
                {HEARD_FROM_WORDS.title}
              </h1>
              {/* After an answer the line says thanks, where the eye has just read the question. */}
              <p role="status" className="mx-auto mt-3 text-pretty text-[15px] leading-relaxed text-neutral-400" data-heard-line="">
                {answered ? HEARD_FROM_WORDS.thanks : HEARD_FROM_WORDS.line}
              </p>
            </div>
            <div className="mt-7" style={fade(380, 60)}>
              <div role="group" aria-labelledby={titleId} className="grid gap-2.5 sm:grid-cols-2" data-heard-answers="">
                {HEARD_FROM_ANSWERS.map((a) => {
                  const isOther = a.value === 'other'
                  const on = picked === a.value || (isOther && otherOpen)
                  return (
                    <button
                      key={a.value}
                      type="button"
                      onClick={() => (isOther ? setOtherOpen((open) => !open) : answer(a.value))}
                      disabled={answered}
                      aria-expanded={isOther ? otherOpen : undefined}
                      aria-controls={isOther && otherOpen ? fieldId : undefined}
                      className={on ? `${ROW} ${PICKED}` : ROW}
                      data-heard-answer={a.value}
                    >
                      <span className={TILE}>{a.icon}</span>
                      <span className="min-w-0 flex-1 text-[15px] font-medium text-white">{a.label}</span>
                    </button>
                  )
                })}
              </div>
              {otherOpen && (
                // The box: the setup's own address field (AddSite.tsx) without its globe, its button saying "Done". Its
                // words keep Facet's 16 px below `md` (a smaller field makes iOS zoom the page when it takes the
                // focus, and this one takes it as it opens), and are the drawing's 15 px from `md` up.
                <form id={fieldId} onSubmit={submitOther} className="mt-3" data-heard-other="">
                  <InputGroup className="h-12 bg-white/[0.02]">
                    <InputGroupInput
                      value={typed}
                      onChange={(e) => setTyped(e.target.value)}
                      maxLength={HEARD_FROM_OTHER_MAX}
                      placeholder={HEARD_FROM_WORDS.placeholder}
                      aria-label={HEARD_FROM_WORDS.placeholder}
                      autoFocus
                      readOnly={answered}
                      className="h-full text-base md:text-[15px]"
                    />
                    <InputGroupAddon align="inline-end" className="!mr-0 pr-[5px]">
                      <Button type="submit" className="h-10 rounded-none text-sm font-semibold" data-heard-done="">
                        {HEARD_FROM_WORDS.done}
                      </Button>
                    </InputGroupAddon>
                  </InputGroup>
                </form>
              )}
              <button type="button" onClick={skip} disabled={answered} className={answered ? `${SKIP} invisible` : SKIP} data-heard-skip="">
                {HEARD_FROM_WORDS.skip}
              </button>
            </div>
          </div>
        </div>
      </main>
      <FootScene host={site.domain} name={site.name} status="Waiting for the first visitor" />
    </Ground>
  )
}
