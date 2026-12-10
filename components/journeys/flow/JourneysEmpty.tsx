'use client'

import { SkeletonNote, type Note } from '@/components/ui/SkeletonNote'
import { GhostBar } from '@/components/ui/ghost'
import { FRAME_CARD_NAME, FRAME_SURFACE } from '@/lib/dashboard/frameClasses'

// The Journeys page before the site's first visit, with the setup flow's beta (look E1, components/ui/SkeletonNote):
// the Journeys block with a made-up flow drawn in neutral shapes (its steps' names kept, every count and page a bar),
// and the note on the block. The page's filter and date bar stand above it as they are. Five steps where the block
// has the room, two on a phone, as the chart draws them.

/** Each step's pages: where each stands in the column and how tall it is, in px. Made up; no figure behind them. */
const STEPS: readonly (readonly [number, number])[][] = [
  [[0, 114], [133, 72], [223, 50], [291, 32]],
  [[0, 90], [109, 56], [184, 38], [240, 26]],
  [[0, 62], [80, 40], [140, 28]],
  [[0, 48], [66, 30], [114, 22]],
  [[0, 44], [62, 26], [108, 18]],
]
const NAMES = ['Entry', 'Step 2', 'Step 3', 'Step 4', 'Step 5']
const HEIGHT = 330
const NODE = 14
/** The room the last step keeps for its pages' names, right of its nodes. */
const TAIL = 134

/** One flow of `steps` steps, drawn to a box `width` units wide and HEIGHT px tall. */
function Flow({ steps, width, className }: { steps: number; width: number; className?: string }) {
  const x = (i: number) => (i * (width - NODE - TAIL)) / (steps - 1)
  const links: string[] = []
  for (let i = 0; i < steps - 1; i++) {
    const from = STEPS[i]
    const to = STEPS[i + 1]
    from.forEach(([y0, h0], j) => {
      // Each page sends a band to the page level with it, and a thinner one to the page under that.
      const targets = [Math.min(j, to.length - 1), Math.min(j + 1, to.length - 1)]
      targets.forEach((k, n) => {
        const [y1, h1] = to[k]
        const t = Math.max(4, Math.round(Math.min(h0, h1) * (n === 0 ? 0.5 : 0.25)))
        const a = y0 + (n === 0 ? 0 : h0 - t)
        const b = y1 + (n === 0 ? h1 - t : 0)
        const x0 = x(i) + NODE
        const x1 = x(i + 1)
        const m = (x0 + x1) / 2
        links.push(`M${x0},${a} C${m},${a} ${m},${b} ${x1},${b} L${x1},${b + t} C${m},${b + t} ${m},${a + t} ${x0},${a + t} Z`)
      })
    })
  }
  return (
    <div className={className}>
      <div className="relative h-10">
        {NAMES.slice(0, steps).map((name, i) => (
          <span key={name} className="absolute top-0 flex flex-col gap-1.5" style={{ left: `${(x(i) / width) * 100}%` }}>
            <span className="text-[13px] text-neutral-500">{name}</span>
            <GhostBar className="h-1.5 w-16" />
          </span>
        ))}
      </div>
      <svg viewBox={`0 0 ${width} ${HEIGHT}`} preserveAspectRatio="none" className="mt-3 block w-full" style={{ height: HEIGHT }} aria-hidden="true" data-ghost-flow={steps}>
        {links.map((d, i) => <path key={i} d={d} className="fill-neutral-800/40" />)}
        {STEPS.slice(0, steps).map((pages, i) =>
          pages.map(([y, h], j) => (
            <g key={`${i}-${j}`}>
              <rect x={x(i)} y={y} width={NODE} height={h} className="fill-neutral-800" />
              <rect x={x(i) + NODE + 10} y={y + h / 2 - 4} width={96} height={8} className="fill-neutral-800" />
            </g>
          )),
        )}
      </svg>
    </div>
  )
}

export default function JourneysEmpty({ note }: { note: Note }) {
  return (
    <SkeletonNote note={note}>
      <section className={`${FRAME_SURFACE} relative min-w-0 p-6 [container-type:inline-size]`} data-journeys-empty="">
        <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className={FRAME_CARD_NAME}>Journeys</span>
          <GhostBar className="h-2.5 w-24" />
        </div>
        <Flow steps={5} width={1000} className="hidden cq-[640px]:block" />
        <Flow steps={2} width={420} className="cq-[640px]:hidden" />
      </section>
    </SkeletonNote>
  )
}
