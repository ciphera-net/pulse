import apiRequest from './client'
import { isPublicSiteRef, sitePath, type SiteRef } from '@/lib/scope/site-ref'

// * The page picture: every edition serves it (the scroll-depth card's backdrop, the site card's picture), while the
// * page speed checks beside it in lib/api/performance are a paid feature (Community Edition plan, D12 and D15).

// * The newest full-page capture for a site (the scroll-depth card's
// * backdrop). 404 = no capture yet (Performance disabled, or no check since
// * the backend started keeping them) — the card falls back; callers map it
// * to null rather than treating it as a failure.
export interface PagePreview {
  screenshot: string // webp data URI
  width: number
  height: number
  strategy: string
  checked_at: string
}

/**
 * The member read is the performance page's own route; a public ref reads the dashboard family's
 * `/page-preview` instead, because that is the one route a share link is served (the performance
 * routes are the demo's alone), and it answers the same capture.
 */
export async function getPagePreview(site: SiteRef): Promise<PagePreview | null> {
  try {
    return await apiRequest<PagePreview>(sitePath(site, isPublicSiteRef(site) ? '/page-preview' : '/performance/page-preview'))
  } catch (e) {
    if ((e as { status?: number })?.status === 404) return null
    throw e
  }
}

// The anonymous twin (02-09-2026): the share surface's scroll-depth card
// carries the same backdrop as the authed one. Serves only is_public sites —
// the capture is a screenshot of the site's own public page, never visitor
// data. 404 (no capture, or site not public) is the card's fallback state.
//
// @deprecated getPagePreview(publicSiteRef(id)) reads the same route; this stays for the share page
// that still calls it.
export async function getPublicPagePreview(siteId: string): Promise<PagePreview | null> {
  try {
    return await apiRequest<PagePreview>(`/public/sites/${siteId}/page-preview`)
  } catch (e) {
    if ((e as { status?: number })?.status === 404) return null
    throw e
  }
}
