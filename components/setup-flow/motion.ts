// A copy, to the character, of id-frontend components/pulse-signup/motion.ts (branch pulse-signup, 01a0ee2).

/**
 * The Pulse sign-up page's movement: its keyframes and the three ways a part comes in. Plain rules in one <style>
 * of the page, as approved, so they hold whatever a Tailwind build keeps.
 */
export const FLOW_KEYFRAMES = `
@keyframes sf-rise { from { opacity: 0; transform: translateY(10px) } to { opacity: 1; transform: none } }
@keyframes sf-fade { from { opacity: 0 } to { opacity: 1 } }
@keyframes sf-lift { from { transform: translateY(10px) } to { transform: none } }
@keyframes sf-slide { from { transform: translateX(-100%) } to { transform: translateX(260%) } }
@keyframes sf-digit { from { opacity: 0; transform: translateY(10px) scale(0.97); filter: blur(6px) } to { opacity: 1; transform: none; filter: blur(0) } }
@keyframes sf-caret { 0%, 50% { opacity: 1 } 50.01%, 100% { opacity: 0 } }
@keyframes sf-shake { 0% { transform: translateX(0) } 25% { transform: translateX(-5px) } 50% { transform: translateX(4px) } 75% { transform: translateX(-3px) } 100% { transform: translateX(0) } }
@keyframes sf-pulse { 0%, 100% { opacity: 0.45 } 50% { opacity: 1 } }
@keyframes sf-ping { 0% { transform: scale(1); opacity: 0.7 } 80%, 100% { transform: scale(2.6); opacity: 0 } }
@media (prefers-reduced-motion: reduce) {
  .sf-anim, .sf-anim * { animation-duration: 1ms !important; animation-iteration-count: 1 !important }
}
`
export const EASE = 'cubic-bezier(0.23, 1, 0.32, 1)'
export const rise = (ms = 280, delay = 0) => ({ animation: `sf-rise ${ms}ms ${EASE} ${delay}ms both` })
export const fade = (ms = 280, delay = 0) => ({ animation: `sf-fade ${ms}ms ease-out ${delay}ms both` })
/** A rise without the fade, for a glass surface: while an element's opacity is under 1, its blur cannot reach the page. */
export const lift = (ms = 280, delay = 0) => ({ animation: `sf-lift ${ms}ms ${EASE} ${delay}ms both` })
