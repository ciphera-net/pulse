/**
 * Whether the person signed in is this server's admin: `is_instance_admin` on their own record, GET
 * /api/v1/auth/user/me (Community Edition plan §19). The server's admin sees the release notice
 * (community/components/whats-new/release-notice.ts) and can reset another person's password on Team
 * (community/components/settings/pages/team/edition.tsx). Both ask through this one read, so a page that shows both
 * sends one request, and nobody else's browser ever sends a request the server would refuse them.
 *
 * Imported only from community/ files, so the Cloud build never loads it.
 */
import useSWR from 'swr'
import apiRequest from '@/lib/api/client'
import { useAuth } from '@/lib/auth/context'

/** True once the person's own record says they are the server's admin; false until it answers, and for anyone else. */
export function useIsServerAdmin(): boolean {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const { data: me } = useSWR(
    userId ? ['ce-server-admin', userId] : null,
    () => apiRequest<{ is_instance_admin?: boolean }>('/auth/user/me'),
    { revalidateOnFocus: false },
  )
  return me?.is_instance_admin === true
}
