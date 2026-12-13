'use client'

// Screen 9: the sites page after GitHub sent the browser back with no request (S18): `?github=installed` (the App was
// installed or changed from GitHub's own pages, or an organisation approved it there), or the callback's two other
// returns, `expired` and `unavailable`. One line with a dot above the sites. It links nothing, does not read as a
// failure, and "Got it" puts it away. The address loses its `github` at once, so a reload does not say it again.
import { useEffect, useState } from 'react'
import { useFeature } from '@/lib/features'
import { GITHUB_CONNECT_FLAG } from './flag'
import { Dot, TextButton } from './parts'
import { WORDS } from './words'

export type SitesReturn = 'installed' | 'expired' | 'unavailable'

/** Pure: what `?github=` says, or null for anything the callback does not send. */
export function sitesReturnOf(value: string | null): SitesReturn | null {
  return value === 'installed' || value === 'expired' || value === 'unavailable' ? value : null
}

/** Reads `?github=` once and takes it out of the address, keeping the rest of it. */
function takeSitesReturn(): SitesReturn | null {
  const params = new URLSearchParams(window.location.search)
  if (!params.has('github')) return null
  const kind = sitesReturnOf(params.get('github'))
  params.delete('github')
  const rest = params.toString()
  window.history.replaceState(window.history.state, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`)
  return kind
}

export function GitHubSitesNotice() {
  // Read in the first render on the client: the sites page is drawn only there, once the person is known.
  const [kind, setKind] = useState<SitesReturn | null>(() => (typeof window === 'undefined' ? null : sitesReturnOf(new URLSearchParams(window.location.search).get('github'))))
  useEffect(() => {
    takeSitesReturn()
  }, [])
  if (!kind) return null
  return <Notice kind={kind} onDone={() => setKind(null)} />
}

function Notice({ kind, onDone }: { kind: SitesReturn; onDone: () => void }) {
  const beta = useFeature(GITHUB_CONNECT_FLAG)
  if (beta !== true) return null
  const words = WORDS.sites[kind]
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border border-white/[0.08] px-4 py-3" role="status" data-github-notice={kind}>
      <p className="flex min-w-0 items-start gap-2.5 text-sm text-neutral-300">
        <span className="mt-1.5 flex shrink-0">
          <Dot tone={kind === 'installed' ? 'live' : 'off'} />
        </span>
        <span className="min-w-0">
          <span className="font-medium text-white">{words.title}</span>
          {words.line}
        </span>
      </p>
      <TextButton onClick={onDone}>{WORDS.sites.gotIt}</TextButton>
    </div>
  )
}
