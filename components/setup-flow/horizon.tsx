// The approved sign-up page's horizon: id-frontend components/pulse-signup/horizon.tsx, with two changes. The scene's
// box is a parameter (`reach`, made on the lab on 03-12-2026): the box is sized from the device, and a screen whose
// device is not centred and page-wide (the setup screen) showed the box's edge inside the window (the lab's
// scene-edge-check.cjs holds it). And the glows are pictures drawn for the flow's own boxes (HorizonScene says why).
import { cdnUrl } from '@/lib/cdn'

/**
 * The horizon of pulse.ciphera.net's home page, behind the device on the Pulse sign-up page. A copy of pulse-website
 * components/overhaul/Horizon.tsx (ported there from ciphera.net); the drawing is unchanged. Its motion rules are
 * HORIZON_CSS below, a copy of pulse-website styles/globals.css (`hz-*`): the rim draws once and the glow rises, then
 * breathes.
 *
 * The scene is drawn in the device's units (its width is 1000), inside the device's own box, so the rim sits the same
 * distance above the device at every width. Nothing inside an SVG is animated but the rim's one-time draw: the glows
 * rise and breathe on plain wrapper elements, which a browser fades as a layer.
 */

export const HORIZON_CSS = `
.hz-rim { stroke-dasharray: 1; stroke-dashoffset: 1; animation: hz-draw 2.2s cubic-bezier(0.32, 0.72, 0, 1) 0.15s both; }
.hz-glow { opacity: 0; will-change: opacity; animation: hz-rise 2.8s cubic-bezier(0.32, 0.72, 0, 1) 0.45s both, hz-breathe 9s ease-in-out 3.3s infinite alternate; }
@keyframes hz-draw { to { stroke-dashoffset: 0; } }
@keyframes hz-rise { to { opacity: 1; } }
@keyframes hz-breathe { from { opacity: 1; } to { opacity: 0.78; } }
@media (prefers-reduced-motion: reduce) {
  .hz-rim, .hz-glow { animation: none !important; }
  .hz-rim { stroke-dashoffset: 0; }
  .hz-glow { opacity: 1; }
}
`

/**
 * How far the scene's box reaches beyond the device, in device units (the device is 1000 wide, its top-left corner at
 * 0,0): `left` and `right` from the device's two sides, `up` and `down` from its top edge.
 */
export interface HorizonReach {
  left: number
  right: number
  up: number
  down: number
}

/**
 * The sign-up page's box: x from -1100 to 2100, y from -1800 to 1300. Its device is centred and nearly as wide as the
 * page, so 110% of the device to each side ends far outside any window.
 */
export const HORIZON_REACH: HorizonReach = { left: 1100, right: 1100, up: 1800, down: 1300 }

/** Where the light on the rim and on the glows runs from and to: the sign-up page's box, whatever the reach. */
const LIGHT = { from: -1100, to: 2100 }

/** The planet: a circle under the device whose rim tops out 70 units (7% of the device's width) above its top edge. */
const R = 1800
const APEX = -70
const CX = 500
const CY = APEX + R

/** A glow as a picture: its file, its size in pixels, and the part of the scene it covers, in device units. */
interface Glow {
  src: string
  w: number
  h: number
  crop: { x: number; y: number; w: number; h: number }
}

/**
 * 🔴 THE TWO GLOWS AND THE GRAIN ARE PICTURES, AND MUST STAY PICTURES (since 04-12-2026, as on the live sign-up page
 * and the home hero). As SVG (a haze under a gradient mask, three arcs under Gaussian blurs and masks, a noise filter
 * over the whole box) WebKit repaints them on the CPU, and the lab's first move, the question giving way to the setup
 * screen, showed no frame for about 2.4 s in Safari's engine (Pulse/docs/data/04-12-2026-signup-horizon-safari/
 * results.md, D). A picture paints into a layer for almost nothing.
 *
 * The glows were drawn once by Chromium from this very markup over the setup screen's box (x -4200..4200, y
 * -6000..4200), each cut to what it paints, so one pair serves both of the flow's scenes; each is laid at its crop and
 * the scene clips to its own box, as the SVG's viewBox did. Proven against the SVG drawing for both scenes: nothing
 * painted outside the crops, the worst pixel 9 levels of 255 (Pulse/docs/data/04-12-2026-setup-flow-horizon/,
 * render-flow.mjs and check-flow.mjs). To change the drawing, render it again and publish it under a NEW path
 * (`horizon-flow-v2/`): these files never change. The grain is the sign-up page's own tile.
 */
const FLOW_HZ = cdnUrl('/overhaul/horizon-flow-v1')
export const GLOW_BACK: Glow = { src: `${FLOW_HZ}/horizon-back.webp`, w: 1550, h: 1400, crop: { x: -2600, y: -1400, w: 6200, h: 5600 } }
export const GLOW_FRONT: Glow = { src: `${FLOW_HZ}/horizon-front.webp`, w: 2000, h: 1150, crop: { x: -1500, y: -300, w: 4000, h: 2300 } }
/**
 * The grain: the scene's noise drawn once over a square of 100 units, which repeats without a seam, at the filter's
 * opacity. The opacity is the element's: baked into the tile's 8 bits, 0.045 would leave about eleven steps.
 */
export const GRAIN = { src: cdnUrl('/overhaul/horizon-v1/horizon-grain.webp'), units: 100, opacity: 0.045 }

export function HorizonScene({ reach = HORIZON_REACH }: { reach?: HorizonReach }) {
  const VB = { x: -reach.left, y: -reach.up, w: reach.left + 1000 + reach.right, h: reach.up + reach.down }
  const at = (x: number) => Math.acos((x - CX) / R)
  // The rim is the planet's upper arc. A box wider than the planet shows the planet's own limb: the arc then starts
  // and ends where the circle does (beyond it there is no angle to take).
  const t0 = -at(Math.max(VB.x, CX - R))
  const t1 = -at(Math.min(VB.x + VB.w, CX + R))
  const p0 = [CX + R * Math.cos(t0), CY + R * Math.sin(t0)]
  const p1 = [CX + R * Math.cos(t1), CY + R * Math.sin(t1)]
  const arc = `M ${p0[0].toFixed(1)} ${p0[1].toFixed(1)} A ${R} ${R} 0 0 1 ${p1[0].toFixed(1)} ${p1[1].toFixed(1)}`
  const box = `${VB.x} ${VB.y} ${VB.w} ${VB.h}`
  /** Where a glow's crop lies in this scene's box, in percent of the box. */
  const place = (g: Glow) => ({
    left: `${((g.crop.x - VB.x) / VB.w) * 100}%`,
    top: `${((g.crop.y - VB.y) / VB.h) * 100}%`,
    width: `${(g.crop.w / VB.w) * 100}%`,
    height: `${(g.crop.h / VB.h) * 100}%`,
  })
  // Every SVG layer is the scene's box, stacked over the box the aspect ratio gives.
  const LAYER = 'absolute inset-0 block h-full w-full'
  return (
    <div
      aria-hidden="true"
      data-hero-horizon=""
      className="pointer-events-none absolute top-0"
      style={{ left: `${-reach.left / 10}%`, width: `${VB.w / 10}%` }}
    >
      {/* The scene's box: its height from its aspect ratio, moved up so the device's top edge is at y 0, and clipped
          to itself, as an SVG's viewBox clips its drawing. */}
      <div className="relative overflow-clip" style={{ aspectRatio: `${VB.w} / ${VB.h}`, transform: `translateY(${(VB.y / VB.h) * 100}%)` }}>
        {/* The back glow: the haze over the planet and the flare on the right. Rises and breathes as one layer. */}
        <div className="hz-glow absolute" style={place(GLOW_BACK)} data-hz-glow="back">
          {/* eslint-disable-next-line @next/next/no-img-element -- a fixed CDN drawing scaled to the scene's box: next/image would add nothing */}
          <img src={GLOW_BACK.src} alt="" width={GLOW_BACK.w} height={GLOW_BACK.h} decoding="async" fetchPriority="low" className="block h-full w-full" />
        </div>
        {/* The planet's dark disc. Still. */}
        <svg viewBox={box} className={LAYER}>
          <defs>
            <radialGradient id="hz-disc" gradientUnits="userSpaceOnUse" cx={CX} cy={CY} r={R}>
              <stop offset="0" stopColor="#040404" />
              <stop offset="0.9" stopColor="#060606" />
              <stop offset="0.975" stopColor="#0B0806" />
              <stop offset="1" stopColor="#1C0D05" />
            </radialGradient>
          </defs>
          <circle cx={CX} cy={CY} r={R} fill="url(#hz-disc)" />
        </svg>
        {/* The front glow: the blurred light along the rim. Rises and breathes as one layer. */}
        <div className="hz-glow absolute" style={place(GLOW_FRONT)} data-hz-glow="front">
          {/* eslint-disable-next-line @next/next/no-img-element -- a fixed CDN drawing scaled to the scene's box: next/image would add nothing */}
          <img src={GLOW_FRONT.src} alt="" width={GLOW_FRONT.w} height={GLOW_FRONT.h} decoding="async" fetchPriority="low" className="block h-full w-full" />
        </div>
        {/* The rim: drawn once, in an SVG of its own so its draw repaints nothing else. */}
        <svg viewBox={box} className={LAYER}>
          <defs>
            <linearGradient id="hz-rim-fill" gradientUnits="userSpaceOnUse" x1={LIGHT.from} y1={0} x2={LIGHT.to} y2={0}>
              <stop offset="0" stopColor="#8A2A00" stopOpacity="0.25" />
              <stop offset="0.45" stopColor="#C2410C" stopOpacity="0.6" />
              <stop offset="0.7" stopColor="#FD5E0F" stopOpacity="0.95" />
              <stop offset="0.86" stopColor="#FFB36B" />
              <stop offset="1" stopColor="#FFF1E0" />
            </linearGradient>
          </defs>
          <path className="hz-rim" d={arc} pathLength={1} fill="none" stroke="url(#hz-rim-fill)" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
        {/* The grain over everything: one tile, repeated. Still. */}
        <div
          data-hz-grain=""
          className={LAYER}
          style={{ backgroundImage: `url("${GRAIN.src}")`, backgroundSize: `${(GRAIN.units / VB.w) * 100}% auto`, opacity: GRAIN.opacity }}
        />
      </div>
    </div>
  )
}

/** The light the horizon catches, high on the right as on ciphera.net, so the glow runs up behind the header. Anchored to
 *  the hero section, not the device: it belongs to the page's top-right corner at every width. */
export function HorizonLight() {
  return (
    <div
      aria-hidden="true"
      className="hz-glow pointer-events-none absolute inset-x-0 top-0 h-[560px] bg-[radial-gradient(55%_70%_at_88%_0%,rgba(253,94,15,0.16),rgba(122,35,0,0.06)_48%,transparent_78%)]"
    />
  )
}
