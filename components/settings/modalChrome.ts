import { createPortal } from 'react-dom'
import type { ReactNode, ReactPortal } from 'react'
import { useIsClient } from '@/components/public/useIsClient'

/**
 * The overlay chrome shared by every settings dialog.
 *
 * One definition, every settings dialog (Account's PasskeyEnrolDialog and
 * RecoveryEnrolDialog; before them PasskeyEnrolModal and RecoveryEnrolModal,
 * removed with the old settings, and ReauthModal until it was deleted on
 * 10-09-2026),
 * because they drifted once already and the way they drifted was invisible
 * until a user hit it.
 *
 * 🔴 SCROLLING AND CENTERING MUST LIVE ON DIFFERENT ELEMENTS. `flex
 * items-center` on a scroll container overflows a too-tall child EQUALLY IN
 * BOTH DIRECTIONS, and the half above the scroll origin is unreachable —
 * `scrollTop` cannot go negative. The bottom scrolls; the top is simply gone,
 * with no scrollbar hinting that anything is missing.
 *
 * Measured 03-09-2026 on a real user's laptop: the recovery-phrase panel's
 * heading was clipped off the top of the screen while she was writing down the
 * only existing copy of her recovery phrase. On a shorter window it would have
 * cut WORDS off the grid — and there is no second chance to read them.
 *
 * ⚠️ Adding `overflow-y-auto` WITHOUT removing `items-center` does not fix it.
 * That was the state that shipped: the scroll was there, and the top was still
 * unreachable, which is why the bug looked like "the modal is too big" rather
 * than "the modal cannot be scrolled to the top".
 */

/**
 * Where a settings dialog is drawn: as a child of <body>, never inside the page. Every dialog wraps its overlay in it,
 * and so do Account's two-factor dialogs (Facet's Modal and facet-hold's HoldDialog, which draw in place).
 *
 * 🔴 A dialog drawn inside the page is laid out by the page. AccountPage renders its dialogs as the last children of
 * KitPage, a `space-y-12` stack, so each overlay took the stack's `margin-top: 48px`, and on a `fixed inset-0` box a
 * top margin moves the top edge: the backdrop started 48 px down and the top bar stayed bright behind the recovery
 * phrase (measured 10-12-2026 in Chrome: overlay top 48, margin-top 48px, parent KitPage; 0 once portaled). A
 * transform, filter or containment on any page wrapper would do the same in another way, by becoming the overlay's
 * containing block. Under <body> the overlay's only box is the window.
 */
export function ModalLayer({ children }: { children: ReactNode }): ReactPortal | null {
  // False on the server and while the page hydrates, so a layer rendered then matches the server's nothing; true on
  // every later render, so a dialog opened by a click is drawn at once.
  const client = useIsClient()
  return client ? createPortal(children, document.body) : null
}

/** The fixed backdrop. Owns SCROLLING. Must never centre its child. */
export const MODAL_SCROLL_CLASS = 'fixed inset-0 z-[100] overflow-y-auto bg-black/70'

/**
 * The inner wrapper. Owns CENTERING, and the padding.
 *
 * `min-h-full` is what keeps a short dialog centred: the wrapper fills the
 * viewport when the content is small, and grows past it when the content is
 * tall — so the scroll container above can reach every part of it.
 */
export const MODAL_CENTER_CLASS = 'flex min-h-full items-center justify-center p-4'

/** The dialog panel itself. */
export const MODAL_PANEL_CLASS = 'w-full max-w-sm glass-panel border border-white/[0.08] p-6 shadow-lg'
