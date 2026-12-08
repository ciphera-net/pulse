// * The Community Edition's release notice (plan §18, block 6 A): this file replaces
// * components/whats-new/release-notice.ts in its build. The server answers GET /api/v1/ce/update for its admins only
// * (pulse-backend cmd/server/community.go), from the newest release its daily check-in last heard of; with the
// * check-in turned off it has heard of none, and there is no notice.
import { useMemo } from 'react'
import useSWR from 'swr'
import apiRequest from '@/lib/api/client'
import { useAuth } from '@/lib/auth/context'
import type { ReleaseNotice } from '@/components/whats-new/ReleaseStrip'

/** GET /api/v1/ce/update. */
export interface CeUpdate {
  current_version: string
  latest_version: string
  update_available: boolean
  security: boolean
  release_url: string
  checked_at: string | null
  checks_on: boolean
}

/** The server's notice as the strip shows it: a newer release, or null. Only an https link to its notes is kept. */
export function toReleaseNotice(update: CeUpdate | undefined): ReleaseNotice | null {
  if (!update?.update_available || !update.latest_version) return null
  const url = update.release_url ?? ''
  return {
    version: update.latest_version.replace(/^v/, ''),
    security: update.security === true,
    releaseUrl: url.startsWith('https://') ? url : null,
  }
}

// The notice changes at most once a day (the check-in), so an open tab reads it again hourly.
const HOUR = 60 * 60 * 1000

/**
 * A newer release of this server, for the server's admins. Asking whether the person is one comes first (their own
 * record), so nobody else's browser ever sends a request the server refuses.
 */
export function useReleaseNotice(): ReleaseNotice | null {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const { data: me } = useSWR(
    userId ? ['ce-server-admin', userId] : null,
    () => apiRequest<{ is_instance_admin?: boolean }>('/auth/user/me'),
    { revalidateOnFocus: false },
  )
  const admin = me?.is_instance_admin === true
  const { data } = useSWR(admin ? ['ce-update', userId] : null, () => apiRequest<CeUpdate>('/ce/update'), {
    revalidateOnFocus: false,
    refreshInterval: HOUR,
  })
  return useMemo(() => toReleaseNotice(data), [data])
}

/** Every release and its notes: where "Read the full changelog" goes until the panel's answer names it. */
export const CHANGELOG_FALLBACK_URL = 'https://github.com/ciphera-net/pulse-ce/releases'
