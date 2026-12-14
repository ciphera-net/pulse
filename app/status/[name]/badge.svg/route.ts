import { isStatusBadgeLook, isStatusBadgeTheme } from '@/lib/api/statusPage'
import { statusModel } from '@/components/uptime/status/model'
import { badgeSvg } from '@/components/uptime/status/badge'
import { statusHostOf } from '@/lib/status-domain'
import { readStatusRequest, statusRequestOf } from '@/lib/status-page/publicRead'

// The status page's badge, /status/<name>/badge.svg?look=figure|words|days&theme=dark|light (rulings R26, R65, R69;
// the look and colours the site chose when none is asked). A site embeds it on its own pages, so it is cached five
// minutes (round 10: "Pulse updates it every few minutes"), and it is an image only: no script runs in it if it is
// opened by itself.
export async function GET(req: Request, { params }: { params: Promise<{ name: string }> }): Promise<Response> {
  const request = statusRequestOf((await params).name, statusHostOf(req.headers))
  const page = request ? await readStatusRequest(request) : null
  if (!request || !page) return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } })
  const query = new URL(req.url).searchParams
  const asked = query.get('look')
  const look = isStatusBadgeLook(asked) ? asked : page.badge_look
  const askedTheme = query.get('theme')
  const theme = isStatusBadgeTheme(askedTheme) ? askedTheme : isStatusBadgeTheme(page.badge_theme) ? page.badge_theme : 'dark'
  return new Response(badgeSvg(statusModel(page, Date.parse(page.generated_at)), look, theme), {
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
