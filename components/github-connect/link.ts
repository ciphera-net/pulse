'use client'

// The site's pull request as Pulse holds it (5.7), read while a screen that shows it is open: every minute while it is
// open (the server asks GitHub at most once a minute per site), once otherwise. An answer that did not ask GitHub
// carries no address (the address names the repository, and the server stores no name), so the page keeps the last
// address it was given for the same pull request, in its memory only.
import useSWR, { useSWRConfig } from 'swr'
import { readGitHubLink, type GitHubLink } from '@/lib/api/github-connect'

const addresses = new Map<string, string>()
const addressKey = (siteId: string, n: number) => `${siteId}:${n}`

/** Keeps a pull request's address the server gave, for the answers that carry none. */
export function rememberPullAddress(siteId: string, n: number, url: string | null) {
  if (url) addresses.set(addressKey(siteId, n), url)
}

/** The last address given for a pull request, or null. */
export function pullAddress(siteId: string, n: number | null): string | null {
  return n ? (addresses.get(addressKey(siteId, n)) ?? null) : null
}

/** Pure: `owner/name` from a pull request's address on github.com, or null. Shown as text, never followed elsewhere. */
export function repositoryOf(url: string | null): string | null {
  if (!url) return null
  const m = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/pull\/[0-9]+$/.exec(url)
  return m ? m[1] : null
}

async function readLink(siteId: string): Promise<GitHubLink> {
  const link = await readGitHubLink(siteId)
  if (link.number === null) return link
  if (link.url) {
    rememberPullAddress(siteId, link.number, link.url)
    return link
  }
  return { ...link, url: pullAddress(siteId, link.number) }
}

export const linkKey = (siteId: string) => ['github-link', siteId] as const

/** The site's link, for a screen the person can see. `enabled` false reads nothing. */
export function useGitHubLink(siteId: string, enabled: boolean) {
  return useSWR(enabled ? linkKey(siteId) : null, () => readLink(siteId), {
    refreshInterval: (data) => (data?.state === 'open' ? 60_000 : 0),
    revalidateOnFocus: false,
    shouldRetryOnError: false,
  })
}

/** Puts an answer the page already has (an opened pull request, a disconnect) into the shared read. */
export function useSetGitHubLink() {
  const { mutate } = useSWRConfig()
  return (siteId: string, link: GitHubLink) => {
    if (link.number !== null) rememberPullAddress(siteId, link.number, link.url)
    void mutate(linkKey(siteId), link, { revalidate: false })
  }
}
