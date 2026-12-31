// ---------------------------------------------------------------------------
// The page is seen again: its tab comes to the front, its window gets the
// focus, or the browser brings it back from its back-forward cache. One return
// can make all of these events within a moment, so a listener has to bear being
// called more than once.
// ---------------------------------------------------------------------------

type Listener = () => void

const listeners = new Set<Listener>()

function seen() {
  if (document.visibilityState === 'hidden') return
  for (const listener of [...listeners]) listener()
}

/** Calls `listener` each time the page is seen again. Answers the function that ends it. */
export function onReturn(listener: Listener): () => void {
  if (listeners.size === 0) {
    document.addEventListener('visibilitychange', seen)
    window.addEventListener('focus', seen)
    window.addEventListener('pageshow', seen)
  }
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size > 0) return
    document.removeEventListener('visibilitychange', seen)
    window.removeEventListener('focus', seen)
    window.removeEventListener('pageshow', seen)
  }
}
