/**
 * Finds the element that READS a text, for getByText: a sentence of ours may hold a name that is kept apart in it
 * (lib/own-words), and getByText only sees a text that is one node. The smallest element that reads it is meant.
 */
export const reads = (text: string) => (_: string, el: Element | null): boolean =>
  el?.textContent === text && ![...el.children].some((child) => child.textContent === text)
