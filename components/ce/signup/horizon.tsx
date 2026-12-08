/**
 * The horizon of pulse.ciphera.net's home page, behind the device on the Pulse sign-up page. A copy of pulse-website
 * components/overhaul/Horizon.tsx (ported there from ciphera.net); the drawing is unchanged. Its motion rules are
 * HORIZON_CSS below, a copy of pulse-website styles/globals.css (`hz-*`): the rim draws once and the glow rises, then
 * breathes.
 *
 * The scene is drawn in the device's units (its width is 1000), inside the device's own box, so the rim sits the same
 * distance above the device at every width. Nothing inside an SVG is animated but the rim's one-time draw: the glows
 * rise and breathe on plain wrapper elements, which a browser fades as a layer.
 *
 * 🔴 THE TWO GLOWS AND THE GRAIN ARE IMAGES (since 04-12-2026), AND MUST STAY IMAGES. They were SVGs: the back glow a
 * haze circle under a gradient mask, the front glow three arcs under Gaussian blurs and masks, the grain a noise
 * filter (feTurbulence) over the whole box. Each glow's wrapper is a layer of about 4,200 x 4,000 CSS px on a laptop,
 * and WebKit draws SVG masks and filters on the CPU. When the site step gives way to the account step the whole scene
 * slides (signup-page.tsx, `.c2-move`), Safari drew those layers again, and the page showed NO FRAME for about two
 * seconds: the slide was never seen, the page simply stood still and then jumped. Measured in WebKit on this page as
 * it was live (1.8 to 2.0 s in six runs) and on a local build with the images (the longest frame 0.04 s):
 * Pulse/docs/data/04-12-2026-signup-horizon-safari/results.md in the workspace's docs.
 *
 * An image paints into a layer for almost nothing. The three files are the website's own, drawn once by Chromium from
 * this very markup (the same box and gradients, line for line), so they fit this scene as they are; against the SVG
 * drawing 99.99% of the pixels are within 4/255 with the grain hidden, and the grain adds the same brightness. To
 * change the drawing, render it again and publish it under a NEW path (`horizon-v2/`): these never change. The disc
 * and the rim stay SVG: they cost nothing measurable.
 */

import { cdnUrl } from '@/lib/cdn'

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

/** The scene's box in device units: x from -1100 to 2100, y from -1800 to 1300, the device's top-left corner at 0,0. */
const VB = { x: -1100, y: -1800, w: 3200, h: 3100 }

/** The planet: a circle under the device whose rim tops out 70 units (7% of the device's width) above its top edge. */
const R = 1800
const APEX = -70
const CX = 500
const CY = APEX + R
/**
 * The two glows, drawn once over the whole box (3200 x 3100 units): the back glow (the haze over the planet and the
 * flare on the right) at 800 x 775 and the front glow (the blurred light along the rim) at 1600 x 1550. Both are soft,
 * so the browser scales them up without a visible step. Through this app's cdnUrl(), which points at Pulse's folder of
 * the CDN in Cloud and at the copies the Community Edition ships with.
 */
const HZ_CDN = cdnUrl('/overhaul/horizon-v1')
export const GLOW_BACK = { src: `${HZ_CDN}/horizon-back.webp`, w: 800, h: 775 }
export const GLOW_FRONT = { src: `${HZ_CDN}/horizon-front.webp`, w: 1600, h: 1550 }

/**
 * The grain: the scene's noise drawn once over a square of 100 units, which repeats without a seam. It covers the box
 * at 100/3200 of the box's width a tile, so it scales with the scene as the filter did, at the filter's opacity. The
 * opacity is the element's: baked into the tile's 8 bits, 0.045 would leave about eleven steps.
 */
export const GRAIN = { src: `${HZ_CDN}/horizon-grain.webp`, units: 100, opacity: 0.045 }

export function HorizonScene() {
  const at = (x: number) => Math.acos((x - CX) / R)
  const t0 = -at(VB.x)
  const t1 = -at(VB.x + VB.w)
  const p0 = [CX + R * Math.cos(t0), CY + R * Math.sin(t0)]
  const p1 = [CX + R * Math.cos(t1), CY + R * Math.sin(t1)]
  const arc = `M ${p0[0].toFixed(1)} ${p0[1].toFixed(1)} A ${R} ${R} 0 0 1 ${p1[0].toFixed(1)} ${p1[1].toFixed(1)}`
  const box = `${VB.x} ${VB.y} ${VB.w} ${VB.h}`
  // Every layer is the same box, stacked: the first sets the height, the rest lie over it.
  const LAYER = 'absolute inset-0 block h-full w-full'
  return (
    <div aria-hidden="true" data-hero-horizon="" className="pointer-events-none absolute left-[-110%] top-0 w-[320%]">
      <div className="relative" style={{ transform: `translateY(${(VB.y / VB.h) * 100}%)` }}>
        {/* The back glow: the haze over the planet and the flare on the right. Rises and breathes as one layer. Its
            width and height give the box its height before the image arrives. */}
        <div className="hz-glow">
          {/* eslint-disable-next-line @next/next/no-img-element -- a fixed CDN drawing scaled to the scene's box: next/image would add nothing */}
          <img src={GLOW_BACK.src} alt="" width={GLOW_BACK.w} height={GLOW_BACK.h} decoding="async" fetchPriority="low" className="block h-auto w-full" />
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
        <div className={`hz-glow ${LAYER}`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a fixed CDN drawing scaled to the scene's box: next/image would add nothing */}
          <img src={GLOW_FRONT.src} alt="" width={GLOW_FRONT.w} height={GLOW_FRONT.h} decoding="async" fetchPriority="low" className="block h-full w-full" />
        </div>
        {/* The rim: drawn once, in an SVG of its own so its draw repaints nothing else. */}
        <svg viewBox={box} className={LAYER}>
          <defs>
            <linearGradient id="hz-rim-fill" gradientUnits="userSpaceOnUse" x1={p0[0]} y1={0} x2={p1[0]} y2={0}>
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
