import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import StatusPublicPage from '@/components/uptime/status/StatusPublicPage'
import { readPublicStatusPage, statusNameOf } from '@/lib/status-page/publicRead'

// pulse.ciphera.net/status/<the site's domain> (owner ruling R41): a site's public status page (beta uptime-module,
// phase 6). Public (middleware PUBLIC_PREFIXES) and standalone for every visitor (lib/auth/appRoutes isStatusPageRoute):
// it carries only the site's own mark, and its HTML never depends on who is looking. An unknown name, an unpublished page
// and a team without the beta are the same not-found page, as the server answers them the same 404.

// Rendered for every request, from a read Next does not keep (lib/status-page/publicRead.ts): an unpublished page is
// gone within the server's own 30 seconds, never left on show from a cache.
export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ name: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const name = statusNameOf((await params).name)
  const page = name ? await readPublicStatusPage(name).catch(() => null) : null
  return {
    // A site's page on Pulse's host, like a share link: not for an index (app/share/[id]/layout.tsx). Its title is the
    // site's alone, without the app's " | Pulse Analytics".
    robots: { index: false, follow: false },
    title: { absolute: page ? `${page.site.name} status` : 'Status' },
  }
}

export default async function StatusPage({ params }: Props) {
  const name = statusNameOf((await params).name)
  if (!name) notFound()
  const page = await readPublicStatusPage(name)
  if (!page) notFound()
  return <StatusPublicPage page={page} name={name} />
}
