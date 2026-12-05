// The rise (R55): "Open the dashboard" on the setup screen raises the empty dashboard waiting at the foot into the
// person's real dashboard, at its real size, so the end of the setup slides up and becomes the dashboard.
//
// 🔑 A VIEW TRANSITION ACROSS THE NAVIGATION, never a layer. The setup route and the site route have different layouts
// (app/layout-content.tsx: the site route gets ActiveSiteProvider and DashboardChrome, /setup/* bare children), so
// nothing drawn on /setup/install outlives the move to /sites/<id>. The browser keeps the setup screen as a picture,
// the dashboard page is drawn, and the dashboard's picture rises from the peek's place to the window (the rules are in
// styles/globals.css, under `html[data-dashboard-rise]`). A browser without view transitions, or a person who asked
// for less motion, gets a plain move.
//
// The pieces: the setup screen calls riseToDashboard; the dashboard page calls dashboardArrived once it has drawn (the
// browser takes the new picture then, never on a timer); the dashboard's frame asks arrivingByRise to skip its own
// entrance once (two motions at once otherwise).

/** How long the rise takes (the lab's, `rise.tsx`: 1.1 s). styles/globals.css carries the same figure. */
export const RISE_MS = 1100
/**
 * How long the setup screen's picture may wait for the dashboard to draw. The browser shows nothing new while it
 * waits, so this is short: the dashboard's code is fetched ahead when the first visit is in, and drawing its frame
 * takes a fraction of a second. Past it, the rise goes on with whatever is drawn.
 */
export const ARRIVAL_LIMIT_MS = 1500

/** Where the peek stands on screen, its top left corner and its width. */
export type PeekRect = { top: number; left: number; width: number }

type TransitionDocument = Document & {
  startViewTransition?: (update: () => Promise<void> | void) => { finished: Promise<void> }
}

let rising = false
let arrive: (() => void) | null = null

/** Whether the page being drawn arrives by the rise: the dashboard's frame skips its entrance then. */
export function arrivingByRise(): boolean {
  return rising
}

/** The dashboard page has drawn: the browser may take its picture. A no-op when no rise waits. */
export function dashboardArrived(): void {
  const done = arrive
  arrive = null
  done?.()
}

/** Whether this browser can rise: view transitions, and no request for less motion. */
export function canRise(doc: Document = document, win: Window = window): boolean {
  if (typeof (doc as TransitionDocument).startViewTransition !== 'function') return false
  return !win.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

const PROPS = ['--rise-x', '--rise-y', '--rise-scale'] as const

/**
 * Raise the dashboard from `from` (the peek, as it stands on screen) while `navigate` moves to it. With no peek on
 * screen (a narrow window, where none is drawn), no view transitions, or less motion asked for, it is a plain move.
 * Resolves once the rise has finished, or at once after a plain move.
 */
export async function riseToDashboard(navigate: () => void, from: PeekRect | null): Promise<void> {
  if (!from || from.width <= 0 || !canRise()) {
    navigate()
    return
  }
  const root = document.documentElement
  root.style.setProperty('--rise-x', `${from.left}px`)
  root.style.setProperty('--rise-y', `${from.top}px`)
  root.style.setProperty('--rise-scale', String(from.width / window.innerWidth))
  root.dataset.dashboardRise = ''
  rising = true
  const arrived = new Promise<void>((resolve) => {
    arrive = resolve
    window.setTimeout(resolve, ARRIVAL_LIMIT_MS)
  })
  try {
    const transition = (document as TransitionDocument).startViewTransition!(async () => {
      navigate()
      await arrived
    })
    await transition.finished
  } catch {
    // A transition the browser skipped (the tab hidden, another one started) has still moved the page: the move is
    // made inside the update, which runs either way.
  } finally {
    rising = false
    arrive = null
    delete root.dataset.dashboardRise
    for (const p of PROPS) root.style.removeProperty(p)
  }
}
