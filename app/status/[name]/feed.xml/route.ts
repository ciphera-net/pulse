import { env } from '@/lib/env'
import { statusModel } from '@/components/uptime/status/model'
import { statusFeed } from '@/components/uptime/status/feed'
import { readPublicStatusPage, statusNameOf } from '@/lib/status-page/publicRead'

// The status page's feed, /status/<name>/feed.xml (its Subscribe button): RSS 2.0 of what the page says happened. The
// same 404 as the page for a name with no published page.
export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }): Promise<Response> {
  const name = statusNameOf((await params).name)
  const page = name ? await readPublicStatusPage(name) : null
  if (!name || !page) return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } })
  const body = statusFeed(statusModel(page, Date.parse(page.generated_at)), `${env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '')}/status/${name}`)
  return new Response(body, {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8', 'Cache-Control': 'public, max-age=60', 'X-Content-Type-Options': 'nosniff' },
  })
}
