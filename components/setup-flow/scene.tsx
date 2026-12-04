// The approved sign-up page's look, for the pages that carry it on into Pulse (id-frontend
// components/pulse-signup/signup-page.tsx, brand.tsx and site.tsx on branch pulse-signup): the glass recipes, the
// brand, the live dot, the device with the horizon behind it, and the site's two tabs on the device's top edge.
// The values are that page's, to the character; only the composition around them is the lab's.
import type { CSSProperties, ReactNode } from 'react'
import { SiteFavicon } from '@/components/sites/SiteFavicon'
import { HORIZON_CSS, HorizonLight, HorizonScene, type HorizonReach } from './horizon'
import { FLOW_KEYFRAMES, lift } from './motion'

export const CDN = 'https://cdn.ciphera.net'
// The home page's own capture of the live demo (pulse-website components/overhaul/demo-frame.ts, HERO_POSTER).
export const DEMO_POSTER = `${CDN}/pulse/overhaul/demo-poster-v4.png`
export const SETTLE = 'cubic-bezier(0.32, 0.72, 0, 1)'

/**
 * What stands at the foot of a screen that carries the sign-up page's scene on (owner, 03-12-2026 19:49 UTC: "the
 * demo screenshotdevice in the bottom still looks distracting.... what other options do we have? also for the signup
 * flow btw. mock this."). `demo` is today's: the device with the live demo's dashboard on it. An open round: none of
 * the four others is picked.
 *   horizon   no device: the planet's rim and its light alone, the site's two tabs on the rim
 *   off       the device stays, its screen is dark until there is something of the person's own to show
 *   skeleton  the device shows the dashboard as the app itself draws it before its data is in
 *   edge      today's device and picture, lowered until only its top edge and the tabs stand in the window
 */
export const FEET = ['demo', 'horizon', 'off', 'skeleton', 'edge'] as const
export type Foot = (typeof FEET)[number]
export const FOOT_NAMES: Record<Foot, string> = {
  demo: 'Today',
  horizon: '1 Horizon only',
  off: '2 Screen off',
  skeleton: '3 Empty dashboard',
  edge: '4 Top edge only',
}
export const isFoot = (v: string | null | undefined): v is Foot => !!v && (FEET as readonly string[]).includes(v)
/** The app's own skeleton of the dashboard in its frame, as a picture (`/skeleton` on the lab, taken by foot-shots.cjs). */
export const DASHBOARD_SKELETON = '/__lab/img/dashboard-skeleton.png'

// pulse.ciphera.net's own glass, to the value (pulse-website components/overhaul/PulseHeader.tsx, SURFACE and PANEL).
export const GLASS_SURFACE = 'border border-white/[0.08] bg-[#0f0f0f]/55 backdrop-blur-xl backdrop-saturate-150'
export const GLASS_PANEL = 'border border-white/[0.08] bg-[#0f0f0f]/75 backdrop-blur-2xl backdrop-saturate-150'
// A sheet in front of the horizon: the glass surface, with a soft shadow that sets it off the scene behind it.
export const SHEET_SHADOW = 'shadow-[0_30px_80px_-24px_rgba(0,0,0,0.75)]'
// Inside a glass sheet a solid card would be a hole in the glass: there it is a lighter pane with the ink's hairline.
export const PANE = 'border border-white/[0.08] bg-white/[0.04]'

export const SCENE_STYLES = FLOW_KEYFRAMES + HORIZON_CSS

export function PulseBrand({ iconClass = 'h-8', textClass = 'text-lg' }: { iconClass?: string; textClass?: string }) {
  return (
    <span className="flex w-fit items-center gap-2.5">
      <img src={`${CDN}/pulse/pulse_icon_no_margins.png`} alt="" className={`${iconClass} w-auto`} />
      <span className={`${textClass} font-bold tracking-tight text-white`}>Pulse</span>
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
export function SiteTabs({ host, name, status, live = true, rim = false }: { host: string; name: string; status: ReactNode; live?: boolean; rim?: boolean }) {
  const tab = `flex h-12 items-center gap-3 whitespace-nowrap ${GLASS_SURFACE}`
  return (
    // `rim`: there is no device to sit on, so the tabs stand on the planet's rim itself. The rim passes 7% of the
    // box's width above its top in the middle (a phone's joined tabs) and about 3% where the two tabs stand apart.
    <div className={`absolute inset-x-0 top-0 z-10 flex -translate-y-1/2 justify-center lg:justify-between lg:px-10 ${rim ? '-mt-[7%] lg:-mt-[3%]' : ''}`} data-site-tabs={rim ? 'rim' : 'device'}>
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

/** The home page's device: its bezel, and inside it the capture of the live demo or another picture. */
export function Device({ src = DEMO_POSTER, alt, ratio = '1280 / 860', dim = false, children }: { src?: string | null; alt: string; ratio?: string; dim?: boolean; children?: ReactNode }) {
  return (
    <div className="relative rounded-[30px] bg-[#161616] p-[11px] ring-1 ring-white/25">
      <div className="overflow-hidden rounded-[21px] bg-card ring-1 ring-white/[0.06]">
        <div className="relative w-full overflow-hidden bg-[#0a0a0a]" style={{ aspectRatio: ratio }}>
          {/* `src` null: the screen is off. The device is there, and nothing is on it yet. */}
          {src ? <img src={src} alt={alt} className="absolute inset-0 h-full w-full object-cover object-top" /> : <div aria-hidden className="absolute inset-0" data-device-off="" />}
          {/* `dim`: the picture stands back behind what the screen asks, by a veil of the page's own ground. */}
          {dim && <div aria-hidden className="absolute inset-0 bg-[#0a0a0a]/[0.72]" data-device-dim="" />}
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
const FOOT_REACH: HorizonReach = { left: 2400, right: 2400, up: 6000, down: 1300 }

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
 * the site's tabs on its top edge. From `lg` up it is fixed to the window, so a tall sheet scrolls in front of it.
 * `y` is where the device's top edge stands in the window.
 */
export function FootScene({
  host,
  name,
  status,
  live,
  dim = false,
  foot = 'demo',
  y,
}: {
  host: string
  name: string
  status: ReactNode
  live?: boolean
  dim?: boolean
  foot?: Foot
  y?: string
}) {
  // `edge`: 38 px of the device stand in the window, which is its top edge with the tabs on it and nothing of its picture.
  const sceneY = y ?? (foot === 'edge' ? 'calc(100vh - 38px)' : 'calc(100vh - 210px)')
  return (
    <div className="ob-scene" style={{ '--scene-y': sceneY } as CSSProperties} data-foot={foot}>
      <style>{FOOT_SCENE_CSS}</style>
      <div className="ob-move">
        <div className="mx-auto w-full max-w-6xl px-6 sm:px-10">
          <div className={`ob-flow mt-[clamp(5.5rem,12vh,8rem)] ${foot === 'edge' ? 'h-[38px]' : 'h-[clamp(72px,13vh,140px)]'}`}>
            <div className="relative">
              <HorizonScene reach={FOOT_REACH} />
              {foot === 'horizon' ? (
                // The device's box without the device: the scene and the tabs keep their place and their size.
                <div aria-hidden className="p-[11px]" data-device-gone="">
                  <div style={{ aspectRatio: '1280 / 860' }} />
                </div>
              ) : (
                <Device
                  src={foot === 'off' ? null : foot === 'skeleton' ? DASHBOARD_SKELETON : DEMO_POSTER}
                  alt={foot === 'skeleton' ? 'The dashboard before its first data' : foot === 'off' ? '' : 'The Pulse dashboard of the live demo site'}
                  dim={dim && (foot === 'demo' || foot === 'edge')}
                />
              )}
              <SiteTabs host={host} name={name} status={status} live={live} rim={foot === 'horizon'} />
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
