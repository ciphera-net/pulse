import { env } from '@/lib/env'
import { statusModel } from '@/components/uptime/status/model'
import { statusFeed } from '@/components/uptime/status/feed'
import { statusHostOf } from '@/lib/status-page/host'
import { readStatusRequest, statusRequestOf } from '@/lib/status-page/publicRead'

// The status page's feed, /status/<name>/feed.xml (its Subscribe button): RSS 2.0 of what the page says happened. The
// same 404 as the page for a name with no published page. On the site's own domain it is /feed.xml there (R25), and it
// links to the page on that domain.
export async function GET(req: Request, { params }: { params: Promise<{ name: string }> }): Promise<Response> {
  const asked = statusRequestOf((await params).name, statusHostOf(req.headers))
  const page = asked ? await readStatusRequest(asked) : null
  if (!asked || !page) return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } })
  const link = asked.byHost ? `https://${asked.name}` : `${env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '')}/status/${asked.name}`
  const body = statusFeed(statusModel(page, Date.parse(page.generated_at)), link)
  return new Response(body, {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8', 'Cache-Control': 'public, max-age=60', 'X-Content-Type-Options': 'nosniff' },
  })
}
