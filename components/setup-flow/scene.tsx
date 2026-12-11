// The approved sign-up page's look, carried on into Pulse (id-frontend components/pulse-signup/signup-page.tsx,
// brand.tsx and site.tsx): the glass recipes, the brand, the live dot, the device with the horizon behind it, and the
// site's two tabs on the device's top edge. The values are that page's, to the character. What stands at the foot of
// the question is the empty dashboard (R55); the lab's other feet were options of that round and are not here.
import type { CSSProperties, ReactNode } from 'react'
import { PulseWordmark } from '@/components/PulseWordmark'
import { SiteFavicon } from '@/components/sites/SiteFavicon'
import { cdnUrl } from '@/lib/cdn'
import { HORIZON_CSS, HorizonLight, HorizonScene, type HorizonReach } from './horizon'
import { FLOW_KEYFRAMES, lift } from './motion'

export const SETTLE = 'cubic-bezier(0.32, 0.72, 0, 1)'

/** The app's own skeleton of the dashboard in its frame, as a picture (the lab's `/skeleton`, taken by foot-shots.cjs). */
export const DASHBOARD_SKELETON = cdnUrl('/overhaul/setup-flow-v1/dashboard-skeleton.webp')

// pulse.ciphera.net's own glass colour (pulse-website components/overhaul/PulseHeader.tsx, SURFACE and PANEL), solid
// and without a blur since 10-12-2026 (R54: every live blur flickered on macOS in Low Power Mode; styles/globals.css).
export const GLASS_SURFACE = 'border border-white/[0.08] bg-[#0f0f0f]'
export const GLASS_PANEL = 'border border-white/[0.08] bg-[#0f0f0f]'
// A sheet in front of the horizon: the glass surface, with a soft shadow that sets it off the scene behind it.
export const SHEET_SHADOW = 'shadow-[0_30px_80px_-24px_rgba(0,0,0,0.75)]'
// Inside a glass sheet a solid card would be a hole in the glass: there it is a lighter pane with the ink's hairline.
export const PANE = 'border border-white/[0.08] bg-white/[0.04]'

export const SCENE_STYLES = FLOW_KEYFRAMES + HORIZON_CSS

/** The icon and "Pulse", with the edition's name under it (components/PulseWordmark.tsx). */
export function PulseBrand({ iconClass = 'h-8', textClass = 'text-lg' }: { iconClass?: string; textClass?: string }) {
  return (
    <span className="flex w-fit items-center gap-2.5">
      {/* eslint-disable-next-line @next/next/no-img-element -- the brand's fixed CDN asset, as the setup layout draws it */}
      <img src={cdnUrl('/pulse_icon_no_margins.png')} alt="" className={`${iconClass} w-auto`} />
      <PulseWordmark className={`${textClass} font-bold tracking-tight text-white`} />
    </span>
  )
}

/** The dashboard's own live dot: orange, with a slow ring going out from it. `still` draws it grey and at rest. */
export function LiveDot({ still = false }: { still?: boolean }) {
  if (still) return <span className="inline-flex h-2 w-2 shrink-0 rounded-full bg-neutral-600" />
  return (
    <span className="relative flex h-2 w-2 shrink-0">
      <span
        className="absolute inline-flex h-full w-full rounded-full bg-brand-orange"
        style={{ animation: 'sf-ping 1.8s cubic-bezier(0, 0, 0.2, 1) infinite' }}
      />
      <span className="relative inline-flex h-2 w-2 rounded-full bg-brand-orange" />
    </span>
  )
}

/** A site's icon in its tile: the app's own favicon part, which draws a monogram when the site has none. */
export function SiteIcon({ host, name, size = 40, glyph = 24 }: { host: string; name?: string; size?: number; glyph?: number }) {
  return (
    <span className="flex shrink-0 items-center justify-center border border-border bg-neutral-900" style={{ width: size, height: size }}>
      <SiteFavicon domain={host} name={name} size={glyph} />
    </span>
  )
}

/**
 * The site on the device's top edge: its icon and name, and what Pulse is doing about it. From `lg` up the two sit
 * left and right; a phone joins them. `status` is the right tab's words and whether its dot is live.
 */
export function SiteTabs({ host, name, status, live = true }: { host: string; name: string; status: ReactNode; live?: boolean }) {
  const tab = `flex h-12 items-center gap-3 whitespace-nowrap ${GLASS_SURFACE}`
  return (
    <div className="absolute inset-x-0 top-0 z-10 flex -translate-y-1/2 justify-center lg:justify-between lg:px-10" data-site-tabs="">
      <div className={`${tab} pl-2 pr-4`} style={lift(520, 260)}>
        <SiteIcon host={host} name={name} size={32} glyph={20} />
        <span className="max-w-[7.5rem] truncate text-sm font-medium text-white lg:max-w-[14rem]">{name}</span>
      </div>
      <div className={`${tab} -ml-px px-4 text-sm text-neutral-300 lg:ml-0`} style={lift(520, 380)}>
        <LiveDot still={!live} />
        {status}
      </div>
    </div>
  )
}

/** The home page's device: its bezel, and inside it a picture, or nothing yet (`src` null: the screen is dark). */
export function Device({ src, alt, ratio = '1280 / 860', children }: { src: string | null; alt: string; ratio?: string; children?: ReactNode }) {
  return (
    <div className="relative rounded-[30px] bg-[#161616] p-[11px] ring-1 ring-white/25">
      <div className="overflow-hidden rounded-[21px] bg-card ring-1 ring-white/[0.06]">
        <div className="relative w-full overflow-hidden bg-[#0a0a0a]" style={{ aspectRatio: ratio }}>
          {/* `src` null: the screen is off. The device is there, and nothing is on it yet. */}
          {/* eslint-disable-next-line @next/next/no-img-element -- a data URI or a fixed CDN asset */}
          {src ? <img src={src} alt={alt} className="absolute inset-0 h-full w-full object-cover object-top" /> : <div aria-hidden className="absolute inset-0" data-device-off="" />}
          {children}
        </div>
      </div>
    </div>
  )
}

/**
 * The horizon's box behind a device at the foot of the window. The sign-up page's own box (110% of the device to each
 * side, 180% up) ends inside a window wider than about 3,700 px or taller than about 2,140 px, and on a phone 310 px
 * below the top of the page (scene-edge-check.cjs, 03-12-2026). This reach is past the page's edges at those sizes
 * too; what is drawn near the device is unchanged.
 */
export const FOOT_REACH: HorizonReach = { left: 2400, right: 2400, up: 6000, down: 1300 }

const FOOT_SCENE_CSS = `
.ob-scene { position: relative; z-index: 0; width: 100%; }
.ob-foot { position: absolute; left: 0; right: 0; bottom: 0; height: 5rem; pointer-events: none; background: linear-gradient(to bottom, transparent, #0a0a0a); }
@media (min-width: 1024px) {
  .ob-scene { position: fixed; inset: 0; overflow: clip; pointer-events: none; }
  .ob-move { transform: translateY(var(--scene-y)); transition: transform 900ms ${SETTLE}; }
  .ob-flow { margin-top: 0 !important; height: auto !important; }
}
@media (prefers-reduced-motion: reduce) { .ob-move { transition: none; } }
`

/**
 * The sign-up page's scene after its opening: the device near the foot of the window with the horizon behind it and
 * the site's tabs on its top edge, the empty dashboard on its screen (R55). From `lg` up it is fixed to the window, so
 * a tall sheet scrolls in front of it.
 */
export function FootScene({ host, name, status, live }: { host: string; name: string; status: ReactNode; live?: boolean }) {
  return (
    <div className="ob-scene" style={{ '--scene-y': 'calc(100vh - 210px)' } as CSSProperties} data-foot="skeleton">
      <style>{FOOT_SCENE_CSS}</style>
      <div className="ob-move">
        <div className="mx-auto w-full max-w-6xl px-6 sm:px-10">
          <div className="ob-flow mt-[clamp(5.5rem,12vh,8rem)] h-[clamp(72px,13vh,140px)]">
            <div className="relative">
              <HorizonScene reach={FOOT_REACH} />
              <Device src={DASHBOARD_SKELETON} alt="The dashboard before its first data" />
              <SiteTabs host={host} name={name} status={status} live={live} />
            </div>
          </div>
        </div>
      </div>
      <div aria-hidden className="ob-foot" />
    </div>
  )
}

/** The page's ground: the sign-up page's root, its keyframes and the light high on the right. */
export function Ground({ children }: { children: ReactNode }) {
  return (
    // overflow-clip, never overflow-hidden: a hidden overflow is still a scroll container (the home hero's own note).
    <div className="sf-anim relative isolate flex min-h-dvh flex-col overflow-clip bg-neutral-950">
      <style>{SCENE_STYLES}</style>
      <HorizonLight />
      {children}
    </div>
  )
}
