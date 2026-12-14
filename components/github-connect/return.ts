// GitHub's values as the callback passed them in the fragment (lib/github-return.ts moved them out of the address),
// read by the callback's own shapes (pulse-backend 5.2): the request id as `github`, then `code`, `installation_id`,
// `setup_action` and `error`, each optional but the first. A value outside its shape, a key given twice or a fragment
// over 2,048 bytes is no return at all: the callback never writes one, so it was not GitHub's.
import type { GitHubReturnValues } from '@/lib/api/github-connect'
import { clearGitHubReturn, gitHubReturnWaitsFor, peekGitHubReturn } from '@/lib/github-return'

export interface GitHubReturn {
  rid: string
  values: GitHubReturnValues
}

const SHAPES: Record<string, RegExp> = {
  github: /^[a-z2-7]{26}$/,
  code: /^[A-Za-z0-9_-]{1,128}$/,
  installation_id: /^[0-9]{1,12}$/,
  setup_action: /^(install|update|request)$/,
  error: /^[a-z_]{1,64}$/,
}

/** Pure: the request and its values from a fragment (without its `#`), or null. Unknown keys are ignored, as GitHub's are. */
export function parseReturnFragment(fragment: string): GitHubReturn | null {
  if (fragment.length > 2048) return null
  let params: URLSearchParams
  try {
    params = new URLSearchParams(fragment)
  } catch {
    return null
  }
  const values: Record<string, string> = {}
  for (const key of Object.keys(SHAPES)) {
    const all = params.getAll(key)
    if (all.length > 1) return null
    if (all.length === 0) continue
    if (!SHAPES[key].test(all[0])) return null
    values[key] = all[0]
  }
  if (!values.github) return null
  return {
    rid: values.github,
    values: { code: values.code, installation_id: values.installation_id, setup_action: values.setup_action, error: values.error },
  }
}

/** The return waiting for this site's page, read once: the slot is emptied whatever it held. */
export function takeGitHubReturn(siteId: string): GitHubReturn | null {
  if (!gitHubReturnWaitsFor(siteId)) return null
  const capture = peekGitHubReturn()
  clearGitHubReturn()
  // A second fence: the address carries no fragment of GitHub's, whatever the head script managed.
  if (window.location.hash.startsWith('#github=')) {
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}`)
  }
  return capture ? parseReturnFragment(capture.fragment) : null
}
