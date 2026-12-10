import { cdnUrl } from '@/lib/cdn'

/** Every brand mark is drawn at the dashboard lists' icon size. */
const BRAND_ICON_SIZE = 20

/**
 * A brand's mark as the dashboard's Referrers block draws it (lib/utils/icons.tsx): the CDN's file, 20 px, in its own
 * colours. Its own small module, so a screen outside the dashboard draws the same marks without taking icons.tsx's
 * tables into its bundle: the setup's "How did you hear about Pulse?" draws Google's, X's and LinkedIn's from here,
 * with an empty `alt` (its answers' words name them).
 */
export function brandIcon(slug: string, alt: string) {
  // eslint-disable-next-line @next/next/no-img-element -- a fixed 20 px SVG on the CDN: nothing for next/image to size
  return <img src={cdnUrl(`/icons/brands/${slug}.svg`)} alt={alt} width={BRAND_ICON_SIZE} height={BRAND_ICON_SIZE} className="inline-block" />
}
