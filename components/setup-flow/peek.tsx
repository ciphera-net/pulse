'use client'

// The empty dashboard at the foot of the setup screen (R55): out of sight under the window until the first visit, then
// it comes up at the foot, as the question screen shows it. The person's real dashboard rises from it
// (lib/dashboard-rise.ts), which starts from where this frame stands: the frame has the window's shape, so the
// dashboard's picture grows from it without stretching. Since the plan step came between the two (R130, R145) it also
// waits under the plan sheet and the payment's return, and rises from there. It is a picture, never a control: the
// sheet's button is the one way on. From `lg` up only: below, the screens stack and nothing waits at their foot, so
// the dashboard opens with a plain move.
import { useSyncExternalStore, type CSSProperties, type RefObject } from 'react'
import { RISE_MS } from '@/lib/dashboard-rise'
import { DASHBOARD_SKELETON, SETTLE } from './scene'

/** How much of the dashboard stands in the window while it waits: the question screen's device, 210 px. */
export const PEEK_SHOWN = 'min(210px, 24vh)'

const PEEK_CSS = `
.ob-peek { display: none; }
@media (min-width: 1024px) {
  .ob-peek { display: flex; position: fixed; left: 0; right: 0; bottom: 0; z-index: 5; justify-content: center; pointer-events: none; }
  .ob-peek-frame { width: min(1072px, calc(100vw - 80px)); aspect-ratio: var(--peek-ratio, 1.6); overflow: clip; background: #0a0a0a;
    border-radius: 28px 28px 0 0; box-shadow: 0 0 0 14px #161616, 0 0 0 15px rgba(255, 255, 255, 0.25), 0 -40px 90px -30px rgba(0, 0, 0, 0.8);
    transform: translateY(calc(100% - ${PEEK_SHOWN})); transition: transform ${RISE_MS}ms ${SETTLE}; }
  .ob-peek[data-peek='down'] .ob-peek-frame { transform: translateY(calc(100% + 60px)); }
  .ob-peek-frame img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: 50% 0; }
}
@media (prefers-reduced-motion: reduce) { .ob-peek-frame { transition: none; } }
`

function onResize(tell: () => void) {
  window.addEventListener('resize', tell)
  return () => window.removeEventListener('resize', tell)
}

/** The window's width over its height, so the frame has the shape of the page it becomes. */
function useWindowRatio(): number | null {
  return useSyncExternalStore(
    onResize,
    () => window.innerWidth / window.innerHeight,
    () => null,
  )
}

export function DashboardPeek({ up, frameRef }: { up: boolean; frameRef?: RefObject<HTMLDivElement | null> }) {
  const ratio = useWindowRatio()
  return (
    <div
      aria-hidden
      className="ob-peek"
      data-peek={up ? 'up' : 'down'}
      style={ratio ? ({ '--peek-ratio': String(ratio) } as CSSProperties) : undefined}
    >
      <style>{PEEK_CSS}</style>
      <div ref={frameRef} className="ob-peek-frame">
        <img src={DASHBOARD_SKELETON} alt="" />
      </div>
    </div>
  )
}
