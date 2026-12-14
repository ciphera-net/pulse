'use client'

// The site's pull request as Pulse holds it (5.7), read while a screen that shows it is open: every minute while it is
// open (the server asks GitHub at most once a minute per site), once otherwise. An answer that did not ask GitHub
// carries no address and no branch (both name the repository, and the server stores no name), so the page keeps the
// last address and branch it was given for the same pull request, in its memory only.
import useSWR, { useSWRConfig } from 'swr'
import { readGitHubLink, type GitHubLink } from '@/lib/api/github-connect'

interface PullNames {
  url: string | null
  branch: string | null
}

const names = new Map<string, PullNames>()
const namesKey = (siteId: string, n: number) => `${siteId}:${n}`

/** Keeps the address and the branch the server gave for a pull request, for the answers that carry none. */
export function rememberPull(siteId: string, n: number, given: PullNames) {
  if (!given.url && !given.branch) return
  const key = namesKey(siteId, n)
  const held = names.get(key)
  names.set(key, { url: given.url ?? held?.url ?? null, branch: given.branch ?? held?.branch ?? null })
}

/** The last address given for a pull request, or null. */
export function pullAddress(siteId: string, n: number | null): string | null {
  return n ? (names.get(namesKey(siteId, n))?.url ?? null) : null
}

/** The last branch given for a pull request, or null. */
export function pullBranch(siteId: string, n: number | null): string | null {
  return n ? (names.get(namesKey(siteId, n))?.branch ?? null) : null
}

/** Tests only: forgets every address and branch kept. */
export function forgetPullsForTest() {
  names.clear()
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
  rememberPull(siteId, link.number, link)
  return { ...link, url: link.url ?? pullAddress(siteId, link.number), branch: link.branch ?? pullBranch(siteId, link.number) }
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
    if (link.number !== null) rememberPull(siteId, link.number, link)
    void mutate(linkKey(siteId), link, { revalidate: false })
  }
}
