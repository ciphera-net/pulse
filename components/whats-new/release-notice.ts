/**
 * What's new's two edition-bound parts. Cloud has no release notice: its dashboard updates itself, and
 * useUpdateReady (lib/updateNotice.ts) says when a new version is ready. In the Community Edition's build,
 * community/components/whats-new/release-notice.ts replaces this file: it reads the server's own notice for the
 * server's admins.
 */
import type { ReleaseNotice } from './ReleaseStrip'

/** A newer release of the server for the person signed in to act on: never, in Cloud. */
export function useReleaseNotice(): ReleaseNotice | null {
  return null
}

/** Where "Read the full changelog" goes until the panel's answer names the changelog itself. */
export const CHANGELOG_FALLBACK_URL = 'https://docs.ciphera.net/changelog/pulse'
