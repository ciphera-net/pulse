// The one way this app sends a browser to GitHub (security review S11): an address the server answered (5.1's
// authorise address, 5.2a's install page), followed only when it begins with `https://github.com/`. Anything else is
// not followed and reads as Pulse not answering. The page never loads a picture or a script from a GitHub host
// (S20): it navigates there, in the same tab, and GitHub sends it back to Pulse's callback.

const GITHUB = 'https://github.com/'

/** Pure: whether the server's address may be followed. The prefix is the rule; the parse makes sure of what it means. */
export function isGitHubAddress(address: unknown): address is string {
  if (typeof address !== 'string' || !address.startsWith(GITHUB)) return false
  // No space, control character or backslash anywhere: a browser drops or rewrites some of them while reading an address.
  for (let i = 0; i < address.length; i++) {
    const c = address.charCodeAt(i)
    if (c <= 0x20 || (c >= 0x7f && c <= 0x9f) || c === 0x5c) return false
  }
  let url: URL
  try {
    url = new URL(address)
  } catch {
    return false
  }
  return url.protocol === 'https:' && url.host === 'github.com' && url.username === '' && url.password === ''
}

/** The browser's own navigation, behind one name a test can stand in for (jsdom has none). */
export const browser = {
  assign: (url: string) => {
    window.location.assign(url)
  },
}

/** Sends the browser to the address when it is GitHub's; false when it is not, and nothing happens. */
export function followGitHub(address: unknown): boolean {
  if (!isGitHubAddress(address)) return false
  browser.assign(address)
  return true
}
