// ---------------------------------------------------------------------------
// A page the browser has translated keeps moving (29-12-2026).
//
// Chrome's translator takes a text out of the page and puts <font><font>…</font></font> in its place. React still
// holds the text it made. What it writes to it then goes to a text nobody sees (a live count stands still), and when it
// removes or moves it the browser throws, because the text is no longer where React left it: the page breaks.
//
// So the text is put back, in the place of the translation, at the moment React writes to it, moves it or takes it
// away. The translator sees a new text and translates it again.
//
// The browser's own methods are left alone until a page is translated: a page nobody translates pays for one observer.
// ---------------------------------------------------------------------------

/** Starts watching for a translation. Called once, by the first browser code of the app. */
export function watchTranslations(): void {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return
  const replacements = new WeakMap<Node, Element>()
  let installed = false

  const install = () => {
    const proto = Node.prototype
    const { insertBefore, removeChild, appendChild } = proto
    const value = Object.getOwnPropertyDescriptor(proto, 'nodeValue')
    if (!value?.set || !value.configurable) return
    const write = value.set
    const restore = (node: Node | null, expectedParent?: Node) => {
      if (node?.nodeType !== Node.TEXT_NODE || node.parentNode) return
      const wrapper = replacements.get(node)
      if (!wrapper) return
      replacements.delete(node)
      const parent = wrapper.parentNode
      if (parent && (!expectedParent || expectedParent === parent)) {
        insertBefore.call(parent, node, wrapper)
        removeChild.call(parent, wrapper)
      }
    }
    Object.defineProperty(proto, 'nodeValue', {
      ...value,
      set(this: Node, next: string | null) {
        restore(this)
        write.call(this, next)
      },
    })
    proto.removeChild = function <T extends Node>(this: Node, child: T): T {
      restore(child, this)
      return removeChild.call(this, child) as T
    }
    proto.insertBefore = function <T extends Node>(this: Node, child: T, reference: Node | null): T {
      restore(child)
      restore(reference, this)
      return insertBefore.call(this, child, reference) as T
    }
    proto.appendChild = function <T extends Node>(this: Node, child: T): T {
      restore(child)
      return appendChild.call(this, child) as T
    }
    installed = true
  }

  new MutationObserver((records) => {
    // A translator replaces in one step, or puts its own beside the text and takes the text out after: a wrapper is
    // looked for among what this batch added, never further.
    let beside: Map<Node, Element> | undefined
    for (const change of records) {
      const added = change.addedNodes[0]
      const wrapper = added?.nodeName === 'FONT' && (added as Element).firstElementChild?.nodeName === 'FONT' ? (added as Element) : null
      if (wrapper && !change.removedNodes.length) {
        for (const sibling of [change.nextSibling, change.previousSibling]) {
          if (sibling?.nodeType !== Node.TEXT_NODE) continue
          beside ??= new Map()
          beside.set(sibling, wrapper)
        }
      }
      if (change.removedNodes.length !== 1) continue
      const text = change.removedNodes[0]
      if (text.nodeType !== Node.TEXT_NODE || text.parentNode) continue
      const font = wrapper ?? beside?.get(text)
      if (!font || font.parentNode !== change.target) continue
      replacements.set(text, font)
      if (!installed) install()
    }
  }).observe(document, { childList: true, subtree: true })
}
