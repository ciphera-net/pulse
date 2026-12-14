import apiRequest, { ApiError } from './client'

/** The install check (pulse-backend internal/installcheck, internal/api/install_check.go): four steps, codes only. */
export type InstallCheckStepKey = 'page' | 'tag' | 'script' | 'visit'

export interface InstallCheckStep {
  key: InstallCheckStepKey
  state: 'pass' | 'fail' | 'skipped'
  cause?:
    | 'unreachable'
    | 'http_status'
    | 'missing'
    | 'wrong_domain'
    | 'blocked_csp'
    | 'blocked'
    | 'failed'
    | 'not_loaded'
    | 'not_sent'
  status?: number
  ms?: number
  found?: string
  via?: 'config' | 'other'
  reason?: string
}

export interface InstallCheckState {
  status: 'none' | 'running' | 'done' | 'error'
  started_at?: string
  finished_at?: string
  passed?: boolean
  steps?: InstallCheckStep[]
  error?: 'busy' | 'failed'
}

export async function getInstallCheck(siteId: string): Promise<InstallCheckState> {
  return apiRequest<InstallCheckState>(`/sites/${siteId}/install-check`)
}

/** The code of the start's answer past the site's limit. */
export const INSTALL_CHECK_LIMIT = 'install_check_limit'

/**
 * A site starts at most 30 checks an hour, counted on the server (R294). Past that, a start answers 429
 * `{"error": "...", "code": "install_check_limit", "retry_after": N}`, and startInstallCheck throws this in its place:
 * a wait of N seconds, never a failure. Every caller keeps the latest check on screen and says when the next can start.
 */
export class InstallCheckLimitError extends Error {
  readonly retryAfterSeconds: number

  constructor(retryAfterSeconds: number) {
    super(`The site's install checks are past their limit for ${retryAfterSeconds} more seconds.`)
    this.name = 'InstallCheckLimitError'
    this.retryAfterSeconds = retryAfterSeconds
  }
}

/**
 * The seconds to wait: the body's `retry_after`, else the 429's Retry-After header (the client's `retryAfter`), which a
 * page on another origin may not be allowed to read.
 */
function secondsToWait(data: Record<string, unknown>): number | null {
  for (const v of [data.retry_after, data.retryAfter]) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v
  }
  return null
}

/**
 * Starts a check. A check already running for the site answers 409 with that check, which is returned as is. Past the
 * site's limit the start throws InstallCheckLimitError. A 429 that is not that answer (no code, or no time to wait) is
 * the API's usual error, as before.
 */
export async function startInstallCheck(siteId: string): Promise<InstallCheckState> {
  try {
    return await apiRequest<InstallCheckState>(`/sites/${siteId}/install-check`, { method: 'POST' })
  } catch (err) {
    if (err instanceof ApiError && err.status === 409 && err.data && typeof err.data.status === 'string') {
      return err.data as unknown as InstallCheckState
    }
    if (err instanceof ApiError && err.status === 429 && err.data?.code === INSTALL_CHECK_LIMIT) {
      const seconds = secondsToWait(err.data)
      if (seconds !== null) throw new InstallCheckLimitError(seconds)
    }
    throw err
  }
}
